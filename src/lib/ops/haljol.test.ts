import { describe, expect, it } from "vitest";
import { askAgent, draftsFromExtraction, ExtractionError, isHaljol, jsonFromReply, pilihanResmi } from "./haljol";

const units = [
  { id: "u1", code: "XVII/CEN", name: "Kodam XVII/Cenderawasih" },
  { id: "u2", code: "IX/UDY", name: "Kodam IX/Udayana" },
];
const ctx = {
  units,
  received: new Date("2026-12-09T01:00:00Z"),
  dokumenId: "d1",
  sha256: "ab".repeat(32),
  reporterId: "h1",
  reporterName: "hermes",
  fullText: "--- Halaman 1 ---\nHALJOL SINTETIS",
};
const loss = { nama: "", id: "", jenis: "", kondisi: "", jumlah: null, satuan: "", keterangan: "" };
const event = (overrides: Record<string, unknown> = {}) => ({
  kotamaops: "XVII/CEN",
  waktuKejadian: "2026-12-08T19:15",
  zonaKejadian: "WIT",
  tempat: "Kampung Sintetis",
  jenisKejadian: "Kontak Tembak",
  motif: "Belum diketahui",
  ketPelaku: "",
  sasaran: "",
  kerugian: { kita: { ...loss, jenis: "Personel", kondisi: "Luka ringan", jumlah: 1, satuan: "Orang" }, musuh: loss, lain: loss },
  kutipan: "pukul 19.15 WIT terjadi kontak tembak di Kampung Sintetis",
  ...overrides,
});

describe("isHaljol", () => {
  it("matches the word in any case anywhere in the name", () => {
    expect(isHaljol("LAPORAN_HALJOL_KODAM.pdf")).toBe(true);
    expect(isHaljol("haljol-9des.pdf")).toBe(true);
    expect(isHaljol("nota-dinas.pdf")).toBe(false);
  });
});

describe("draftsFromExtraction", () => {
  it("turns each incident into one DRAF from Hermes, tied to the document", () => {
    const { drafts, nihil } = draftsFromExtraction({ waktuLaporan: "2026-12-08T18:00", zonaLaporan: "WITA", kejadian: [event(), event({ tempat: "Distrik Kedua" })] }, ctx);
    expect(nihil).toBe(false);
    expect(drafts).toHaveLength(2);
    expect(drafts[0]).toMatchObject({
      status: "DRAF",
      sumber: "HERMES",
      dokumenId: "d1",
      kotamaopsId: "u1",
      kotamaopsCode: "XVII/CEN",
      zonaPembuatan: "WITA",
      zonaKejadian: "WIT",
      jenisKejadian: "Kontak Tembak",
      clientKey: `dok-${"ab".repeat(8)}-1`,
    });
    expect((drafts[0].waktuKejadian as Date).toISOString()).toBe("2026-12-08T10:15:00.000Z");
    expect((drafts[0].waktuPembuatan as Date).toISOString()).toBe("2026-12-08T10:00:00.000Z");
    expect(drafts[1].clientKey).toBe(`dok-${"ab".repeat(8)}-2`);
    expect(drafts[0].pesanAsli).toContain("TEKS ASLI DOKUMEN:\n--- Halaman 1 ---\nHALJOL SINTETIS");
  });

  it("carries the narrative fields, blank when the model left them out", () => {
    const { drafts } = draftsFromExtraction(
      { kejadian: [event({ kronologis: "Pukul 19.15 terjadi kontak tembak.", tindakan: "Evakuasi korban.", situasiAkhir: "Aman terkendali." }), event()] },
      ctx,
    );
    expect(drafts[0]).toMatchObject({ kronologis: "Pukul 19.15 terjadi kontak tembak.", tindakan: "Evakuasi korban.", situasiAkhir: "Aman terkendali." });
    expect(drafts[1]).toMatchObject({ kronologis: "", tindakan: "", situasiAkhir: "" });
  });

  it("puts the team's notes on the draft", () => {
    const { drafts } = draftsFromExtraction({ kejadian: [event({ catatanTim: ["Pemeriksa: NRP diperbaiki.", 7] })] }, ctx);
    expect(drafts[0].pesanAsli).toContain("- Pemeriksa: NRP diperbaiki.");
  });

  it("makes no draft for a Nihil report", () => {
    expect(draftsFromExtraction({ kejadian: [] }, ctx)).toEqual({ drafts: [], nihil: true });
  });

  it("blanks values outside the official lists and says so", () => {
    const { drafts } = draftsFromExtraction({ kejadian: [event({ jenisKejadian: "Kerusuhan", motif: "Politik", kotamaops: "KODAM ENTAH" })] }, ctx);
    expect(drafts[0]).toMatchObject({ jenisKejadian: "", motif: "", kotamaopsId: null, kotamaopsCode: "" });
    expect(drafts[0].pesanAsli).toContain('Jenis kejadian "Kerusuhan" tidak ada di daftar');
    expect(drafts[0].pesanAsli).toContain('Kotamaops "KODAM ENTAH" tidak dikenali');
  });

  it("never invents a time: an unreadable one falls back to the report time with a note", () => {
    const { drafts } = draftsFromExtraction({ waktuLaporan: "2026-02-30T10:00", kejadian: [event({ waktuKejadian: "kemarin sore" })] }, ctx);
    expect(drafts[0].waktuPembuatan).toEqual(ctx.received);
    expect(drafts[0].waktuKejadian).toEqual(ctx.received);
    expect(drafts[0].pesanAsli).toContain("PERLU PEMERIKSAAN MANUAL: waktu pembuatan laporan tidak terbaca");
    expect(drafts[0].pesanAsli).toContain("PERLU PEMERIKSAAN MANUAL: waktu kejadian tidak tertulis atau meragukan; sementara diisi waktu dokumen diterima");
  });

  it("reads a date without a time as 00.00, and the report date from the heading when the AI gave none", () => {
    const heading = { ...ctx, fullText: "LAPORAN KEJADIAN MENONJOL\n   TANGGAL  1  DESEMBER 2026\nisi" };
    const { drafts } = draftsFromExtraction({ zonaLaporan: "WIB", kejadian: [event({ waktuKejadian: "2026-11-30", zonaKejadian: "WIT" }), event({ waktuKejadian: "" })] }, heading);
    expect(drafts[0].waktuPembuatan).toEqual(new Date("2026-12-01T00:00:00+07:00"));
    expect(drafts[0].waktuKejadian).toEqual(new Date("2026-11-30T00:00:00+09:00"));
    expect(drafts[0].pesanAsli).toContain("Laporan hanya menulis tanggal tanpa jam");
    expect(drafts[0].pesanAsli).toContain("Sumber hanya menulis tanggal kejadian tanpa jam; diisi pukul 00.00 WIT.");
    expect(drafts[1].waktuKejadian).toEqual(new Date("2026-12-01T00:00:00+07:00"));
    expect(drafts[1].pesanAsli).toContain("sementara diisi waktu pembuatan laporan, bukan waktu kejadian");
    expect(drafts[1].pesanAsli).not.toContain("waktu dokumen diterima");
  });

  it("keeps only whole, non-negative loss counts", () => {
    const { drafts } = draftsFromExtraction({ kejadian: [event({ kerugian: { kita: { ...loss, jumlah: -2 }, musuh: { ...loss, jumlah: 1.5 }, lain: { ...loss, jumlah: 3 } } })] }, ctx);
    const kerugian = drafts[0].kerugian as Record<string, { jumlah: number | null }>;
    expect([kerugian.kita.jumlah, kerugian.musuh.jumlah, kerugian.lain.jumlah]).toEqual([null, null, 3]);
  });

  it("rejects an answer without an incident list", () => {
    expect(() => draftsFromExtraction({ hasil: "ok" }, ctx)).toThrow(ExtractionError);
  });
});

describe("askAgent", () => {
  const reply = (content: string, status = 200) => {
    const calls: { url: string; body: string }[] = [];
    const impl = (async (url: string, init: RequestInit) => {
      calls.push({ url, body: String(init.body) });
      return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status });
    }) as unknown as typeof fetch;
    return { impl, calls };
  };
  const env = { url: process.env.HERMES_URL, key: process.env.HERMES_API_KEY };

  it("needs Hermes configured", async () => {
    delete process.env.HERMES_URL;
    await expect(askAgent("pemilah", "tugas", reply("ok").impl)).rejects.toThrow("belum dikonfigurasi");
    Object.assign(process.env, { HERMES_URL: env.url ?? "", HERMES_API_KEY: env.key ?? "" });
  });

  it("asks Hermes under the role's model alias and returns its reply", async () => {
    Object.assign(process.env, { HERMES_URL: "http://hermes.test/", HERMES_API_KEY: "test-key" });
    const { impl, calls } = reply('{"kejadian":[]}');
    expect(await askAgent("pengisi", "isi kejadian", impl)).toBe('{"kejadian":[]}');
    expect(calls[0].url).toBe("http://hermes.test/v1/chat/completions");
    expect(JSON.parse(calls[0].body)).toMatchObject({ model: "atlas-pengisi", messages: [{ role: "user", content: "isi kejadian" }] });
    await expect(askAgent("pemeriksa", "x", reply("", 502).impl)).rejects.toThrow("pemeriksa ditolak Hermes (HTTP 502)");
    Object.assign(process.env, { HERMES_URL: env.url ?? "", HERMES_API_KEY: env.key ?? "" });
  });

  it("reads the JSON out of a fenced or chatty reply", () => {
    expect(jsonFromReply('Berikut hasilnya:\n```json\n{"a":[1]}\n```')).toEqual({ a: [1] });
    expect(() => jsonFromReply("tidak ada kejadian")).toThrow("jawaban tanpa JSON");
    expect(() => jsonFromReply("{rusak")).toThrow();
  });

  it("lists the JSON shape and only official choices", () => {
    const text = pilihanResmi(units);
    expect(text).toContain('"kronologis":""');
    expect(text).toContain("XVII/CEN = Kodam XVII/Cenderawasih");
    expect(text).toContain('"Karhutla"');
  });
});
