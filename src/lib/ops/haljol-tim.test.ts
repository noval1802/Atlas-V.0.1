import { beforeEach, describe, expect, it, vi } from "vitest";

const A = "Kodam XVII. Pukul 19.15 WIT kontak tembak di Kampung Sintetis A.";
const B = "Kodam XVII. Pukul 08.00 WIT seorang prajurit meninggal di Kampung Sintetis B.";
const C = "Kodam IX. Pukul 09.00 WITA banjir di Desa Sintetis C, 30 rumah terdampak.";

const state = vi.hoisted(() => ({
  doc: {} as Record<string, unknown>,
  created: [] as Record<string, unknown>[],
  infos: [] as string[],
  tanpaTeks: [] as number[],
  situasi: {} as Record<string, Record<string, unknown>>,
  revisi: [] as Record<string, unknown>[],
}));

vi.mock("./audit", () => ({ writeAudit: async () => undefined }));
vi.mock("./dokumen", () => ({
  pdfPathFor: async () => "/x.pdf",
  readPdf: async () => ({ pages: [`LAPORAN HALJOL SINTETIS\nSituasi wilayah Kodam XVII dinyatakan WASPADA karena kontak tembak.\n${A}\n${B}`, `${C}\nSituasi Kodam IX kondusif.`] }),
}));
vi.mock("./db", () => {
  const db = {
    dokumen: {
      findUnique: async () => ({
        id: "d1",
        sha256: "ab".repeat(32),
        createdAt: new Date("2026-12-08T10:00:00Z"),
        pengunggahId: "u",
        pengunggahName: "Opr",
        namaAsli: "HALJOL.pdf",
        halamanTanpaTeks: state.tanpaTeks,
      }),
      update: async ({ data }: { data: Record<string, unknown> }) => {
        Object.assign(state.doc, data);
        if (typeof data.ekstraksiInfo === "string") state.infos.push(data.ekstraksiInfo);
      },
    },
    kotamaops: {
      findMany: async () => [
        { id: "k1", code: "XVII/CEN", name: "Kodam XVII/Cenderawasih" },
        { id: "k2", code: "IX/UDY", name: "Kodam IX/Udayana" },
      ],
    },
    situation: {
      findUnique: async ({ where }: { where: { kotamaopsId: string } }) => state.situasi[where.kotamaopsId] ?? null,
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = Object.values(state.situasi).find((r) => r.id === where.id)!;
        return Object.assign(row, data);
      },
    },
    situationRevision: { create: async ({ data }: { data: Record<string, unknown> }) => void state.revisi.push(data) },
    $transaction: (ops: Promise<unknown>[]) => Promise.all(ops),
    lapsit: {
      createMany: async ({ data }: { data: Record<string, unknown>[] }) => {
        state.created.push(...data);
        return { count: data.length };
      },
    },
  };
  return { opsDb: () => db };
});

import { adaDiSumber, bedaDariSumber, runHaljolExtraction } from "./haljol";

/** A fake Hermes that answers by the role named in the model alias. */
const hermes = (answers: Record<string, (task: string) => string>) => {
  const roles: string[] = [];
  const impl = (async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as { model: string; messages: { content: string }[] };
    const role = body.model.replace("atlas-", "");
    roles.push(role);
    return new Response(JSON.stringify({ choices: [{ message: { content: answers[role](body.messages[0].content) } }] }));
  }) as unknown as typeof fetch;
  return { impl, roles };
};

const pilah = (kejadian: unknown[], status = "ADA_KEJADIAN") => () => JSON.stringify({ status, waktuLaporan: "2026-12-08T20:00", zonaLaporan: "WIT", kejadian });
const isi = (task: string) => {
  const tempat = ["Kampung Sintetis A", "Kampung Sintetis B", "Desa Sintetis C"].find((t) => task.includes(t)) ?? "";
  return JSON.stringify({ kotamaops: tempat.startsWith("Desa") ? "IX/UDY" : "XVII/CEN", waktuKejadian: "2026-12-08T19:15", zonaKejadian: "WIT", tempat, jenisKejadian: "Kontak Tembak", motif: "Separatisme" });
};
const tanpaTemuan = () => JSON.stringify({ terlewat: [], temuan: [] });
const sesuai = (task: string) => JSON.stringify({ kejadian: JSON.parse(isi(task)), koreksi: [], perluManual: [] });

beforeEach(() => {
  Object.assign(process.env, { HERMES_URL: "http://hermes.test", HERMES_API_KEY: "k" });
  Object.assign(state, {
    doc: {},
    created: [],
    infos: [],
    tanpaTeks: [],
    revisi: [],
    situasi: {
      k1: { id: "s1", kotamaopsId: "k1", status: "KONDUSIF", personnel: 100, deployed: 10, incidentCount: 2, note: "lama" },
      k2: { id: "s2", kotamaopsId: "k2", status: "WASPADA", personnel: 50, deployed: 5, incidentCount: 0, note: "" },
    },
  });
});

describe("runHaljolExtraction (tim agen)", () => {
  it("pemilah, auditor, pengisi and pemeriksa each do their part; a missed incident is drafted too", async () => {
    const { impl, roles } = hermes({
      pemilah: pilah([
        { judul: "1", bagian: "A. KODAM XVII", halaman: [1], teks: A },
        { judul: "2", bagian: "A. KODAM XVII", halaman: [1], teks: B, ambigu: ["jam kejadian tertulis dua kali"] },
      ]),
      auditor: () => JSON.stringify({ terlewat: [{ judul: "C", halaman: [2], teks: C, alasan: "di halaman 2" }], temuan: [{ no: 1, masalah: "judul bagian tidak tercantum" }] }),
      // Agents sometimes answer with the whole wrapper; ATLAS takes the incident out of it.
      pengisi: (task) => JSON.stringify({ waktuLaporan: "", kejadian: [{ ...JSON.parse(isi(task)), statusKolom: task.includes("Sintetis A") ? [{ kolom: "waktuKejadian", status: "ambigu", alasan: "dua waktu" }] : [{ kolom: "ketPelaku", status: "tidak berlaku", alasan: "tanpa pelaku" }, ...(task.includes("Sintetis B") ? [{ kolom: "motif", status: "ambigu", alasan: "x" }] : [])] }] }),
      pemeriksa: (task) =>
        task.includes("Sintetis B")
          ? JSON.stringify({
              kejadian: { ...JSON.parse(isi(task)), jenisKejadian: "Meninggal Dalam Tugas" },
              koreksi: [{ kolom: "jenisKejadian", sebelum: "Kontak Tembak", sesudah: "Meninggal Dalam Tugas", alasan: "tidak ada kontak", sumber: "seorang prajurit meninggal" }],
              perluManual: [{ kolom: "motif", alasan: "sumber tidak menyebut penyebab" }],
            })
          : sesuai(task),
    });
    await runHaljolExtraction("d1", impl);
    expect(roles.filter((r) => r === "pemilah")).toHaveLength(1);
    expect(roles.filter((r) => r === "auditor")).toHaveLength(1);
    expect(roles.filter((r) => r === "pengisi")).toHaveLength(3);
    expect(roles.filter((r) => r === "pemeriksa")).toHaveLength(3);
    expect(state.created.map((d) => [d.tempat, d.jenisKejadian, d.motif])).toEqual([
      ["Kampung Sintetis A", "Kontak Tembak", "Separatisme"],
      ["Kampung Sintetis B", "Meninggal Dalam Tugas", ""],
      ["Desa Sintetis C", "Kontak Tembak", "Separatisme"],
    ]);
    const [a, b, c] = state.created.map((d) => String(d.pesanAsli));
    expect(a).toContain("- Auditor: judul bagian tidak tercantum");
    expect(a).toContain("- Sumber: hal. 1, A. KODAM XVII.");
    expect(a).not.toContain("tidak ditemukan persis");
    expect(b).toMatch(/OTOMATIS[^\n]*\n[^\n]*\n- PERLU PEMERIKSAAN MANUAL: motif dikosongkan, sumber tidak menyebut penyebab/);
    expect(b).toContain("- Pemeriksa: jenisKejadian “Kontak Tembak” → “Meninggal Dalam Tugas” (tidak ada kontak; sumber: “seorang prajurit meninggal”)");
    expect(b).toContain("- Pemilah, ambigu: jam kejadian tertulis dua kali");
    expect(b).toContain("- Pengisi: ketPelaku tidak berlaku, tanpa pelaku");
    expect(b.match(/PERLU PEMERIKSAAN MANUAL: motif/g)).toHaveLength(1);
    expect(a).toContain("- PERLU PEMERIKSAAN MANUAL: waktuKejadian dikosongkan, pengisi menilai ambigu: dua waktu");
    expect(a).toContain("PERLU PEMERIKSAAN MANUAL: waktu kejadian tidak tertulis atau meragukan; sementara diisi waktu pembuatan laporan");
    expect(String(state.created[0].clientKey)).toMatch(/^dok-abababababababab-[a-z0-9]+-1$/);
    expect(c).toContain("- Auditor: kejadian ini terlewat oleh pemilah dan ditambahkan auditor (di halaman 2).");
    expect(state.doc).toMatchObject({ ekstraksi: "SELESAI", ekstraksiInfo: expect.stringContaining("3 draf Lapsit dibuat oleh tim agen Hermes") });
    expect(state.doc.ekstraksiInfo).toContain("Auditor: 1 kejadian terlewat ditambahkan, 1 temuan.");
  });

  it("notes a copy that differs from the source, and keeps a failed incident as a flagged blank draft", async () => {
    const { impl, roles } = hermes({
      pemilah: pilah([{ teks: "Pukul 19.15 WIT kontak tembak di Kampung Karangan Pemilah." }, { teks: B }]),
      auditor: tanpaTemuan,
      pengisi: (task) => (task.includes("Karangan") ? "maaf, tidak bisa" : isi(task)),
      pemeriksa: () => "bukan json",
    });
    await runHaljolExtraction("d1", impl);
    expect(roles.filter((r) => r === "pengisi")).toHaveLength(3);
    const [a, b] = state.created.map((d) => String(d.pesanAsli));
    expect(a).toContain("PERLU PEMERIKSAAN MANUAL: pengisi gagal (jawaban tanpa JSON)");
    expect(a).toContain("Pemilah: 1 baris salinan tidak ditemukan persis di sumber");
    expect(b).toContain("Pemeriksa gagal (jawaban tanpa JSON)");
    expect(state.created[1].tempat).toBe("Kampung Sintetis B");
  });

  it("accepts Nihil only from a fully read document that the auditor checked", async () => {
    await runHaljolExtraction("d1", hermes({ pemilah: pilah([], "NIHIL"), auditor: tanpaTemuan }).impl);
    expect(state.doc).toMatchObject({ ekstraksi: "SELESAI", ekstraksiInfo: expect.stringContaining("Nihil") });

    state.tanpaTeks = [3];
    await runHaljolExtraction("d1", hermes({ pemilah: pilah([], "NIHIL"), auditor: tanpaTemuan }).impl);
    expect(state.doc).toMatchObject({ ekstraksi: "GAGAL", ekstraksiInfo: expect.stringContaining("Belum dapat dinyatakan nihil: Halaman tanpa teks (tidak terbaca): 3.") });

    state.tanpaTeks = [];
    await runHaljolExtraction("d1", hermes({ pemilah: pilah([], "NIHIL"), auditor: () => "error" }).impl);
    expect(state.doc).toMatchObject({ ekstraksi: "GAGAL", ekstraksiInfo: expect.stringContaining("auditor tidak dapat memeriksa ulang") });
    expect(state.created).toHaveLength(0);
  });

  it("flags every draft when pages could not be read", async () => {
    state.tanpaTeks = [2];
    await runHaljolExtraction("d1", hermes({ pemilah: pilah([{ teks: A }]), auditor: tanpaTemuan, pengisi: isi, pemeriksa: sesuai }).impl);
    expect(state.created[0].pesanAsli).toContain("PERLU PEMERIKSAAN MANUAL: dokumen tidak terbaca utuh. Halaman tanpa teks (tidak terbaca): 2.");
  });

  it("treats GAGAL_BACA as a failure, never as Nihil, and stops when pemilah gives no list", async () => {
    await runHaljolExtraction("d1", hermes({ pemilah: () => JSON.stringify({ status: "GAGAL_BACA", alasanStatus: "teks acak", kejadian: [] }) }).impl);
    expect(state.doc).toMatchObject({ ekstraksi: "GAGAL", ekstraksiInfo: "Pemilah: dokumen gagal dibaca, bukan laporan nihil. teks acak" });
    await runHaljolExtraction("d1", hermes({ pemilah: () => "tidak ada" }).impl);
    expect(state.doc).toMatchObject({ ekstraksi: "GAGAL", ekstraksiInfo: "Pemilah gagal: jawaban tanpa JSON." });
    expect(state.created).toHaveLength(0);
  });
});

describe("status Kotamaops dari laporan", () => {
  const tim = (statusKotamaops: unknown[]) =>
    hermes({
      pemilah: () => JSON.stringify({ status: "ADA_KEJADIAN", waktuLaporan: "2026-12-08T20:00", zonaLaporan: "WIT", kejadian: [{ teks: A }], statusKotamaops }),
      auditor: tanpaTemuan,
      pengisi: isi,
      pemeriksa: sesuai,
    }).impl;

  it("applies a status the report writes, with its reason and quote in the note, keeping personnel and counts", async () => {
    await runHaljolExtraction(
      "d1",
      tim([
        { kotamaops: "XVII/CEN", status: "WASPADA", alasan: "kontak tembak", kutipan: "Situasi wilayah Kodam XVII dinyatakan WASPADA karena kontak tembak." },
        { kotamaops: "IX/UDY", status: "KONDUSIF", alasan: "", kutipan: "Situasi Kodam IX kondusif." },
      ]),
    );
    expect(state.situasi.k1).toMatchObject({ status: "WASPADA", personnel: 100, deployed: 10, incidentCount: 2, updatedByName: "Tim agen Hermes (HALJOL.pdf)" });
    expect(state.situasi.k1.note).toBe(
      "[Laporan Haljol 2026-12-08T20:00 WIT] WASPADA: kontak tembak. Sumber: “Situasi wilayah Kodam XVII dinyatakan WASPADA karena kontak tembak.”",
    );
    expect(state.situasi.k2.status).toBe("KONDUSIF");
    expect(state.revisi).toHaveLength(2);
    expect(state.doc.ekstraksiInfo).toContain("Kotamaops diperbarui: XVII/CEN WASPADA, IX/UDY KONDUSIF.");
  });

  it("never applies a status the text does not state, nor an unknown Kotamaops", async () => {
    await runHaljolExtraction(
      "d1",
      tim([
        { kotamaops: "XVII/CEN", status: "SIAGA", alasan: "dikarang", kutipan: "Situasi wilayah Kodam XVII dinyatakan SIAGA." },
        { kotamaops: "XVII/CEN", status: "SIAGA", alasan: "kata status tidak ada", kutipan: "kontak tembak di Kampung Sintetis A" },
        { kotamaops: "X/TIDAKADA", status: "WASPADA", alasan: "", kutipan: "Situasi wilayah Kodam XVII dinyatakan WASPADA karena kontak tembak." },
      ]),
    );
    expect(state.situasi.k1).toMatchObject({ status: "KONDUSIF", note: "lama" });
    expect(state.revisi).toHaveLength(0);
    expect(state.doc.ekstraksiInfo).toContain("Status tidak diterapkan (tidak cocok dengan teks): XVII/CEN SIAGA, XVII/CEN SIAGA, X/TIDAKADA WASPADA.");
  });

  it("takes the most serious status a Kotamaops is given", async () => {
    await runHaljolExtraction(
      "d1",
      tim([
        { kotamaops: "XVII/CEN", status: "KONDUSIF", alasan: "", kutipan: "Situasi Kodam IX kondusif." },
        { kotamaops: "XVII/CEN", status: "WASPADA", alasan: "kontak", kutipan: "Kodam XVII dinyatakan WASPADA karena kontak tembak" },
      ]),
    );
    expect(state.situasi.k1.status).toBe("WASPADA");
    expect(adaDiSumber("x", "x")).toBe(false);
  });
});

describe("bedaDariSumber", () => {
  it("ignores whitespace, case and page markers, and reports lines not in the source", () => {
    const src = "--- Halaman 1 ---\nPukul 19.15  WIT kontak\ntembak di Kampung A";
    expect(bedaDariSumber("pukul 19.15 wit kontak tembak di kampung a", src)).toEqual([]);
    expect(bedaDariSumber("Pukul 20.00 WIT kontak tembak di Kampung A", src)).toHaveLength(1);
  });
});
