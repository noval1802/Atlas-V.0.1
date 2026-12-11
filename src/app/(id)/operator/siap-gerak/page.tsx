import { redirect } from "next/navigation";
import { canWriteSituation, portalLabel, seesAllKotamaops } from "@/lib/ops/access";
import { currentUser } from "@/lib/ops/current-user";
import { OpsShell } from "@/components/ops/ops-shell";
import { KotamaopsTabs } from "@/components/ops/kotamaops-tabs";
import { cocok, satuanUntuk } from "@/lib/ops/siap-gerak";

export const dynamic = "force-dynamic";

const panel = "rounded-xl border border-white/10 bg-[var(--bg-primary)] p-4";
const control =
  "mt-1 block min-h-11 w-full rounded border border-[var(--control-border)] bg-[var(--bg-secondary)] px-3 py-2 text-sm text-[var(--text-heading)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gold-primary)]";
const button =
  "ops-btn min-h-11 rounded border border-[var(--gold-dim)] px-4 py-2 text-sm font-medium text-[var(--gold-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gold-primary)]";
const th = "px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-[var(--text-secondary)]";
const td = "px-3 py-2 align-top";

const one = (value: string | string[] | undefined) => (typeof value === "string" ? value.trim().slice(0, 100) : "");
const angka = (n: number) => n.toLocaleString("id-ID");
/** The strength the source table's heading states, e.g. "4 SSY + 1 SSK (1.562 ORG)" → 1562. */
const totalJudul = (ringkasan: string) => {
  const m = ringkasan.match(/([\d.]+)\s*ORG/i);
  return m ? Number(m[1].replace(/\./g, "")) : null;
};

/** Satuan siap gerak per Kotamaops. Phone numbers reach the browser only for admin/operator roles. */
export default async function SiapGerakPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await currentUser();
  if (!user) redirect("/masuk?next=/operator/siap-gerak");
  const params = await searchParams;
  const q = one(params.q);
  const kode = one(params.kotamaops);
  const telepon = canWriteSituation(user.role);

  const semua = await satuanUntuk(user);
  const kelompok = semua
    .filter((g) => !kode || g.code === kode)
    .map((g) => ({ ...g, satuan: g.satuan.filter((s) => cocok(s, q)) }))
    .filter((g) => g.satuan.length > 0);
  const jumlahSatuan = kelompok.reduce((n, g) => n + g.satuan.length, 0);
  const jumlahOrang = kelompok.reduce((n, g) => n + g.satuan.reduce((m, s) => m + (s.kekuatan ?? 0), 0), 0);

  return (
    <OpsShell
      title="Kotamaops"
      subtitle={`${portalLabel(user.role)} · ${user.kotamaops ? `${user.kotamaops.code} · ${user.kotamaops.name}` : "seluruh Kotamaops"}`}
      role={user.role}
      user={{ name: user.name, role: user.role }}
    >
      <KotamaopsTabs current="/operator/siap-gerak" />

      <form method="get" className={`${panel} mb-4 grid gap-3 md:grid-cols-[1fr_16rem_auto] md:items-end`}>
        <label className="text-sm text-[var(--text-secondary)]">
          Cari satuan, DPP, dislokasi, atau titik jemput
          <input name="q" defaultValue={q} placeholder="mis. Sentani, Yonif 712, Manado" className={control} />
        </label>
        {seesAllKotamaops(user.role) && (
          <label className="text-sm text-[var(--text-secondary)]">
            Kotamaops
            <select name="kotamaops" defaultValue={kode} className={control}>
              <option value="">Semua</option>
              {semua.map((g) => (
                <option key={g.code} value={g.code}>
                  {g.code}
                </option>
              ))}
            </select>
          </label>
        )}
        <button type="submit" className={button}>
          Tampilkan
        </button>
      </form>

      <p role="status" className="mb-4 text-sm text-[var(--text-secondary)]">
        {kelompok.length === 0
          ? semua.length === 0
            ? "Belum ada data satuan siap gerak."
            : "Tidak ada satuan yang cocok."
          : `${kelompok.length} Kotamaops · ${jumlahSatuan} satuan · ${angka(jumlahOrang)} org (jumlah rincian satuan).`}
      </p>

      <div className="grid gap-4">
        {kelompok.map((g) => {
          const rincian = g.satuan.reduce((n, s) => n + (s.kekuatan ?? 0), 0);
          const judul = totalJudul(g.ringkasan);
          const utuh = g.satuan.length === semua.find((x) => x.kotamaopsId === g.kotamaopsId)?.satuan.length;
          return (
            <section key={g.kotamaopsId} className={panel} aria-labelledby={`ssg-${g.kotamaopsId}`}>
              <header className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <h2 id={`ssg-${g.kotamaopsId}`} className="text-base font-semibold text-[var(--text-heading)]">
                  {g.name} <span className="text-[var(--text-secondary)]">({g.code})</span>
                </h2>
                <p className="text-sm text-[var(--text-secondary)]">
                  {g.ringkasan && <>Sumber: {g.ringkasan} · </>}
                  {g.satuan.length} satuan · {angka(rincian)} org
                </p>
              </header>
              {utuh && judul !== null && judul !== rincian && (
                <p className="mb-3 rounded border border-[var(--alert-orange)] px-3 py-2 text-sm text-[var(--alert-orange)]">
                  Judul tabel sumber menulis {angka(judul)} org, sedangkan jumlah rincian satuan {angka(rincian)} org. Periksa dokumen aslinya.
                </p>
              )}
              <div className="overflow-x-auto">
                <table className="w-full min-w-[56rem] text-sm">
                  <thead className="border-b border-white/10">
                    <tr>
                      <th className={th}>No</th>
                      <th className={th}>Satuan</th>
                      <th className={th}>DPP{telepon && " / kontak"}</th>
                      <th className={th}>Dislokasi</th>
                      <th className={th}>Titik jemput Hercules</th>
                      <th className={th}>Durasi</th>
                      <th className={th}>Ket</th>
                    </tr>
                  </thead>
                  <tbody>
                    {g.satuan.map((s, i) => (
                      <tr key={s.id} className="border-b border-white/5 last:border-0">
                        <td className={`${td} tabular-nums text-[var(--text-secondary)]`}>{i + 1}</td>
                        <td className={`${td} font-medium text-[var(--text-heading)]`}>
                          {s.satuan}
                          <span className="block text-xs font-normal tabular-nums text-[var(--text-secondary)]">
                            {s.kekuatan === null ? "kekuatan tidak tertulis" : `${angka(s.kekuatan)} org`}
                          </span>
                        </td>
                        <td className={td}>
                          {s.dpp || "—"}
                          {telepon && s.telepon && (
                            <a href={`tel:${s.telepon.replace(/[^\d+]/g, "")}`} className="block tabular-nums text-[var(--gold-primary)] underline-offset-2 hover:underline">
                              {s.telepon}
                            </a>
                          )}
                        </td>
                        <td className={td}>
                          {s.lokasi.map((l, j) => (
                            <span key={j} className="block">{l.dislokasi}</span>
                          ))}
                        </td>
                        <td className={td}>
                          {s.lokasi.map((l, j) => (
                            <span key={j} className="block">{l.titikJemput}</span>
                          ))}
                        </td>
                        <td className={`${td} whitespace-nowrap`}>
                          {s.lokasi.map((l, j) => (
                            <span key={j} className="block">{l.durasi}</span>
                          ))}
                        </td>
                        <td className={td}>{s.keterangan || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {g.sumber && <p className="mt-2 text-xs text-[var(--text-secondary)]">Dokumen: {g.sumber}</p>}
            </section>
          );
        })}
      </div>
    </OpsShell>
  );
}
