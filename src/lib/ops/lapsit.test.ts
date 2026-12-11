import { describe, expect, it } from "vitest";
import { blankValues, formatInZone, parseLapsit, toLocalInput, valuesFromLapsit } from "./lapsit";

function form(overrides: Record<string, string> = {}) {
  const data = new FormData();
  const fields: Record<string, string> = {
    client_key: "0b6f3c1e-1111-4222-8333-944455556666",
    kotamaops: "unit-1",
    waktu_pembuatan: "2026-12-01T21:00",
    zona_pembuatan: "WIB",
    waktu_kejadian: "2026-12-01T14:30",
    zona_kejadian: "WIT",
    tempat: "Distrik Ilaga, Puncak, Papua Tengah",
    jenis_kejadian: "Kontak Tembak",
    motif: "Separatisme",
    kerugian_kita: "Pratu A",
    kerugian_id_kita: "TNI",
    kerugian_jenis_kita: "Personel",
    kerugian_kondisi_kita: "Luka ringan",
    kerugian_jumlah_kita: "1",
    kerugian_satuan_kita: "Orang",
    ...overrides,
  };
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

describe("parseLapsit", () => {
  it("turns local times into UTC using each field's own zone", () => {
    const result = parseLapsit(form());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.waktuPembuatan.toISOString()).toBe("2026-12-01T14:00:00.000Z");
    expect(result.value.waktuKejadian.toISOString()).toBe("2026-12-01T05:30:00.000Z");
    expect(result.value.kerugian.kita).toEqual({
      nama: "Pratu A",
      id: "TNI",
      jenis: "Personel",
      kondisi: "Luka ringan",
      jumlah: 1,
      satuan: "Orang",
      keterangan: "",
    });
    // Sides left blank are kept as empty entries, not dropped.
    expect(result.value.kerugian.lain).toEqual({ nama: "", id: "", jenis: "", kondisi: "", jumlah: null, satuan: "", keterangan: "" });
  });

  it("rejects a missing required field", () => {
    expect(parseLapsit(form({ tempat: "  " }))).toEqual({ ok: false, error: "Tempat wajib diisi." });
  });

  it("rejects values outside the choice lists", () => {
    expect(parseLapsit(form({ jenis_kejadian: "Lainnya sekali" }))).toEqual({ ok: false, error: "Jenis kejadian tidak dikenal." });
    expect(parseLapsit(form({ zona_kejadian: "UTC" }))).toEqual({ ok: false, error: "Zona waktu tidak dikenal." });
  });

  it("rejects a negative or fractional jumlah", () => {
    expect(parseLapsit(form({ kerugian_jumlah_musuh: "-1" })).ok).toBe(false);
    expect(parseLapsit(form({ kerugian_jumlah_musuh: "1.5" })).ok).toBe(false);
  });

  it("rejects a calendar day or hour that does not exist", () => {
    expect(parseLapsit(form({ waktu_kejadian: "2026-02-30T10:00" }))).toEqual({ ok: false, error: "Waktu kejadian tidak valid." });
    expect(parseLapsit(form({ waktu_kejadian: "2026-12-01T24:00" }))).toEqual({ ok: false, error: "Waktu kejadian tidak valid." });
    expect(parseLapsit(form({ waktu_pembuatan: "2026-13-01T10:00" }))).toEqual({ ok: false, error: "Waktu pembuatan tidak valid." });
    expect(parseLapsit(form({ waktu_kejadian: "2028-02-29T23:59", zona_kejadian: "WITA" })).ok).toBe(true);
  });

  it("keeps the optional narrative and caps its length", () => {
    const result = parseLapsit(form({ kronologis: " Pukul 01.30 terjadi laka. ", situasi_akhir: "Aman." }));
    expect(result.ok && result.value).toMatchObject({ kronologis: "Pukul 01.30 terjadi laka.", tindakan: "", situasiAkhir: "Aman." });
    expect(parseLapsit(form({ kronologis: "x".repeat(8001) }))).toEqual({ ok: false, error: "Kronologis terlalu panjang (maks 8000 karakter)." });
  });

  it("rejects a malformed form key", () => {
    expect(parseLapsit(form({ client_key: "x" }))).toEqual({ ok: false, error: "Kunci formulir tidak valid." });
  });
});

describe("formatInZone", () => {
  it("shows a stored UTC instant in the zone it was entered in", () => {
    const instant = new Date("2026-12-01T05:30:00Z");
    expect(formatInZone(instant, "WIT")).toBe("01/12/26, 14.30 WIT");
    expect(formatInZone(instant, "WIB")).toBe("01/12/26, 12.30 WIB");
  });
});

describe("prefill values", () => {
  it("puts a stored instant back into the input the operator typed", () => {
    expect(toLocalInput(new Date("2026-12-01T05:30:00Z"), "WIT")).toBe("2026-12-01T14:30");
    expect(toLocalInput(new Date("2026-12-01T17:30:00Z"), "WIB")).toBe("2026-12-02T00:30");
  });

  it("round-trips a parsed form through storage back to the same inputs", () => {
    const parsed = parseLapsit(form());
    if (!parsed.ok) throw new Error(parsed.error);
    const { kotamaopsId, ...rest } = parsed.value;
    const values = valuesFromLapsit({ ...rest, kotamaopsId });
    expect(values).toMatchObject({
      waktuPembuatan: "2026-12-01T21:00",
      waktuKejadian: "2026-12-01T14:30",
      zonaKejadian: "WIT",
      kotamaopsId: "unit-1",
    });
    expect(values.kerugian.kita).toEqual({
      nama: "Pratu A",
      id: "TNI",
      jenis: "Personel",
      kondisi: "Luka ringan",
      jumlah: "1",
      satuan: "Orang",
      keterangan: "",
    });
    expect(values.kerugian.lain.jumlah).toBe("");
  });

  it("starts a blank form at the current WIB minute", () => {
    expect(blankValues(new Date("2026-12-01T15:52:40Z")).waktuPembuatan).toBe("2026-12-01T22:52");
  });
});
