import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], where: undefined as unknown, created: [] as unknown[], deleted: [] as unknown[] }));
vi.mock("./db", () => ({
  opsDb: () => ({
    satuanSiapGerak: {
      findMany: async ({ where }: { where: unknown }) => {
        state.where = where;
        const w = where as { kotamaopsId?: string };
        return state.rows.filter((r) => !w.kotamaopsId || r.kotamaopsId === w.kotamaopsId);
      },
      deleteMany: (a: unknown) => (state.deleted.push(a), Promise.resolve({ count: 0 })),
      createMany: ({ data }: { data: unknown[] }) => (state.created.push(...data), Promise.resolve({ count: data.length })),
    },
    $transaction: (ops: Promise<unknown>[]) => Promise.all(ops),
  }),
}));
vi.mock("./audit", () => ({ writeAudit: async () => undefined }));

import { bacaSatuan, cocok, gantiSatuan, satuanUntuk } from "./siap-gerak";

const row = (kotamaopsId: string, code: string, satuan: string) => ({
  id: satuan,
  kotamaopsId,
  kotamaops: { code, name: `Kodam ${code}` },
  urutan: 1,
  satuan,
  kekuatan: 100,
  dpp: "Letkol Inf Contoh",
  telepon: "0812-0000-0000",
  lokasi: [{ dislokasi: "Kota Sintetis", titikJemput: "Bandara Uji", durasi: "± 1 jam" }],
  keterangan: "",
  ringkasan: "1 SSY (100 ORG)",
  sumber: "uji.pdf",
  createdAt: new Date("2026-12-12T00:00:00Z"),
});

beforeEach(() => {
  Object.assign(state, { rows: [row("k1", "A/1", "Yonif 1"), row("k2", "B/2", "Yonif 2")], where: undefined, created: [], deleted: [] });
});

describe("satuanUntuk", () => {
  it("gives phone numbers to admin and operator roles only", async () => {
    for (const role of ["SUPER_ADMIN", "ADMIN", "OPERATOR_PUSDALOPS"]) {
      const [g] = await satuanUntuk({ role, kotamaopsId: null });
      expect(g.satuan[0].telepon).toBe("0812-0000-0000");
    }
    for (const role of ["ANALYST", "PIMPINAN"]) {
      const groups = await satuanUntuk({ role, kotamaopsId: null });
      expect(groups).toHaveLength(2);
      expect(JSON.stringify(groups)).not.toContain("0812");
    }
  });

  it("limits a Kodam operator to their own Kotamaops, and one without a unit to nothing", async () => {
    const own = await satuanUntuk({ role: "OPERATOR_KODAM", kotamaopsId: "k2" });
    expect(own.map((g) => g.code)).toEqual(["B/2"]);
    expect(own[0].satuan[0].telepon).toBe("0812-0000-0000");
    expect(await satuanUntuk({ role: "OPERATOR_KODAM", kotamaopsId: null })).toEqual([]);
  });
});

describe("impor", () => {
  it("replaces a Kotamaops' units in order and refuses a unit without a location", async () => {
    await gantiSatuan("k1", { ringkasan: "2 SSY", sumber: "x.pdf", satuan: [{ satuan: " Yonif  9 ", kekuatan: 5, dpp: "D", lokasi: [{ dislokasi: "A", titikJemput: "B", durasi: "1 jam" }] }] }, null);
    expect(state.deleted).toEqual([{ where: { kotamaopsId: "k1" } }]);
    expect(state.created).toEqual([expect.objectContaining({ kotamaopsId: "k1", urutan: 1, satuan: "Yonif 9", kekuatan: 5, telepon: "" })]);
    expect(bacaSatuan({ satuan: "Yonif X", lokasi: [] })).toBe("Yonif X: dislokasi/titik jemput kosong.");
    expect(bacaSatuan({ satuan: "Yonif X", kekuatan: -1, lokasi: [{ dislokasi: "A" }] })).toBe("Yonif X: kekuatan tidak valid.");
    await expect(gantiSatuan("k1", { ringkasan: "", sumber: "", satuan: [{ satuan: "" }] }, null)).rejects.toThrow("Nama satuan kosong.");
  });

  it("searches every word across unit, location and pickup point but never the phone number", () => {
    const s = { id: "1", satuan: "Yonif 712/Wt", kekuatan: 1, dpp: "Letkol", keterangan: "", lokasi: [{ dislokasi: "Wilayah Sulut", titikJemput: "Bandara Samratulangi Manado", durasi: "" }], telepon: "0813" };
    expect(cocok(s, "manado 712")).toBe(true);
    expect(cocok(s, "gorontalo")).toBe(false);
    expect(cocok(s, "0813")).toBe(false);
  });
});
