import { canWriteSituation, seesAllKotamaops } from "./access";
import { writeAudit } from "./audit";
import { opsDb } from "./db";

export type Lokasi = { dislokasi: string; titikJemput: string; durasi: string };
export type SatuanInput = { satuan: string; kekuatan: number | null; dpp: string; telepon: string; lokasi: Lokasi[]; keterangan: string };
export type SatuanView = Omit<SatuanInput, "telepon"> & { id: string; telepon?: string };
export type KelompokView = { kotamaopsId: string; code: string; name: string; ringkasan: string; sumber: string; diimpor: string; total: number; satuan: SatuanView[] };

const teks = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** One unit from untrusted input; a unit without a name or a location is refused, not guessed. */
export function bacaSatuan(raw: unknown): SatuanInput | string {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const satuan = teks(r.satuan, 200);
  if (!satuan) return "Nama satuan kosong.";
  const kekuatan = r.kekuatan === null || r.kekuatan === undefined ? null : Number(r.kekuatan);
  if (kekuatan !== null && (!Number.isInteger(kekuatan) || kekuatan < 0 || kekuatan > 100_000)) return `${satuan}: kekuatan tidak valid.`;
  const lokasi = (Array.isArray(r.lokasi) ? r.lokasi : []).slice(0, 20).map((l) => {
    const o = (l && typeof l === "object" ? l : {}) as Record<string, unknown>;
    return { dislokasi: teks(o.dislokasi, 300), titikJemput: teks(o.titikJemput, 200), durasi: teks(o.durasi, 60) };
  }).filter((l) => l.dislokasi || l.titikJemput);
  if (lokasi.length === 0) return `${satuan}: dislokasi/titik jemput kosong.`;
  return { satuan, kekuatan, dpp: teks(r.dpp, 200), telepon: teks(r.telepon, 40), lokasi, keterangan: teks(r.keterangan, 500) };
}

/** Replaces every unit of one Kotamaops with a new import, in one transaction, and records who did it. */
export async function gantiSatuan(kotamaopsId: string, input: { ringkasan: string; sumber: string; satuan: unknown[] }, actorId: string | null) {
  const rows: SatuanInput[] = [];
  for (const raw of input.satuan.slice(0, 200)) {
    const row = bacaSatuan(raw);
    if (typeof row === "string") throw new Error(row);
    rows.push(row);
  }
  const db = opsDb();
  const [, created] = await db.$transaction([
    db.satuanSiapGerak.deleteMany({ where: { kotamaopsId } }),
    db.satuanSiapGerak.createMany({
      data: rows.map((row, i) => ({ ...row, kotamaopsId, urutan: i + 1, ringkasan: teks(input.ringkasan, 200), sumber: teks(input.sumber, 200) })),
    }),
  ]);
  await writeAudit({ action: "siap_gerak_impor", result: "ok", actorId, detail: `${kotamaopsId} · ${created.count} satuan · ${teks(input.sumber, 120)}` });
  return created.count;
}

/**
 * Units grouped per Kotamaops for one user: a Kodam operator sees their own Kodam only, and phone numbers
 * leave the server only for roles that write situations (admin/operator).
 */
export async function satuanUntuk(user: { role: string; kotamaopsId: string | null }): Promise<KelompokView[]> {
  const where = seesAllKotamaops(user.role) ? {} : { kotamaopsId: user.kotamaopsId ?? "__none__" };
  const rows = await opsDb().satuanSiapGerak.findMany({
    where,
    include: { kotamaops: { select: { code: true, name: true } } },
    orderBy: [{ kotamaops: { code: "asc" } }, { urutan: "asc" }],
  });
  const telepon = canWriteSituation(user.role);
  const groups = new Map<string, KelompokView>();
  for (const r of rows) {
    const g = groups.get(r.kotamaopsId) ?? {
      kotamaopsId: r.kotamaopsId,
      code: r.kotamaops.code,
      name: r.kotamaops.name,
      ringkasan: r.ringkasan,
      sumber: r.sumber,
      diimpor: r.createdAt.toISOString(),
      total: 0,
      satuan: [],
    };
    g.total += r.kekuatan ?? 0;
    g.satuan.push({
      id: r.id,
      satuan: r.satuan,
      kekuatan: r.kekuatan,
      dpp: r.dpp,
      lokasi: r.lokasi as Lokasi[],
      keterangan: r.keterangan,
      ...(telepon && { telepon: r.telepon }),
    });
    groups.set(r.kotamaopsId, g);
  }
  return [...groups.values()];
}

/** Case-insensitive match on unit, DPP, location, pickup point and remarks (never the phone number). */
export function cocok(s: SatuanView, q: string): boolean {
  if (!q) return true;
  const hay = [s.satuan, s.dpp, s.keterangan, ...s.lokasi.flatMap((l) => [l.dislokasi, l.titikJemput])].join(" ").toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}
