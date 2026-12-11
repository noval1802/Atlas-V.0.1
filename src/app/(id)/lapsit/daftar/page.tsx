import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { canOpenLapsit, homeForRole, seesAllKotamaops } from "@/lib/ops/access";
import { currentUser } from "@/lib/ops/current-user";
import { opsDb } from "@/lib/ops/db";
import { formatInZone, JENIS_KEJADIAN, LOSS_SIDES, type LossEntry, type LossSide } from "@/lib/ops/lapsit";
import { OpsShell } from "@/components/ops/ops-shell";
import { LapsitTabs } from "@/components/ops/lapsit-tabs";
import { ArchiveActions } from "@/components/ops/archive-actions";
import { ARSIP_DAYS, draftCount, purgeArchived } from "@/lib/ops/lapsit-scope";

export const dynamic = "force-dynamic";

const panel = "rounded-xl border border-white/10 bg-[var(--bg-primary)] p-4";
const label = "text-sm text-[var(--text-secondary)]";
const control =
  "mt-1 block min-h-11 w-full rounded border border-[var(--control-border)] bg-[var(--bg-secondary)] px-3 py-2 text-sm text-[var(--text-heading)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gold-primary)]";
const button =
  "ops-btn min-h-11 rounded border px-4 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gold-primary)]";

// shortcut: newest 100 only, no paging; add paging once a filtered view regularly passes 100 rows.
const LIMIT = 100;
const HASIL: Record<string, string> = {
  diubah: "Perubahan lapsit tersimpan.",
  dihapus: `Lapsit dipindah ke Arsip; dapat dipulihkan selama ${ARSIP_DAYS} hari.`,
  dipulihkan: "Lapsit dipulihkan ke Daftar.",
  dihapus_permanen: "Lapsit dihapus permanen.",
};
const SIDE_TITLE: Record<LossSide, string> = { kita: "Pihak kita", musuh: "Pihak musuh", lain: "Lain-Lain" };

const one = (value: string | string[] | undefined) => (typeof value === "string" ? value.trim() : "");
// A real calendar day only: "2026-13-01" used to reach Prisma as Invalid Date and fail the page.
const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);

/** Saved Lapsit, newest incident first. Filter days are WIB calendar days. */
export default async function LapsitDaftarPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await currentUser();
  if (!user) redirect("/masuk?next=/lapsit/daftar");
  if (!canOpenLapsit(user.role)) redirect(homeForRole(user.role));

  const params = await searchParams;
  const dari = one(params.dari);
  const sampai = one(params.sampai);
  const jenis = one(params.jenis);
  const arsip = one(params.arsip) === "1";
  const hasil = HASIL[one(params.hasil)] ?? "";
  const allUnits = seesAllKotamaops(user.role);
  // A Kodam operator sees their own unit's reports only, whatever the URL asks for.
  const kotamaops = allUnits ? one(params.kotamaops) : (user.kotamaopsId ?? "__none__");

  // Drafts live in Perlu Verifikasi and rejected reports are kept only for the record.
  const where: Prisma.LapsitWhereInput = { status: arsip ? "ARSIP" : "FINAL" };
  if (kotamaops) where.kotamaopsId = kotamaops;
  if (jenis && (JENIS_KEJADIAN as readonly string[]).includes(jenis)) where.jenisKejadian = jenis;
  if (isDay(dari) || isDay(sampai)) {
    where.waktuKejadian = {
      ...(isDay(dari) && { gte: new Date(`${dari}T00:00:00+07:00`) }),
      ...(isDay(sampai) && { lt: new Date(new Date(`${sampai}T00:00:00+07:00`).getTime() + 86_400_000) }),
    };
  }

  await purgeArchived();
  const [rows, units, drafts, archivedCount] = await Promise.all([
    opsDb().lapsit.findMany({ where, orderBy: { waktuKejadian: "desc" }, take: LIMIT + 1 }),
    allUnits ? opsDb().kotamaops.findMany({ select: { id: true, code: true, name: true }, orderBy: { code: "asc" } }) : Promise.resolve([]),
    draftCount(user.role, user.kotamaopsId),
    opsDb().lapsit.count({ where: { status: "ARSIP", ...(allUnits ? {} : { kotamaopsId: kotamaops }) } }),
  ]);
  const more = rows.length > LIMIT;
  const shown = rows.slice(0, LIMIT);
  const filtered = Boolean(dari || sampai || jenis || (allUnits && kotamaops));

  return (
    <OpsShell title="Lapsit" subtitle="Laporan situasi operasi" role={user.role} user={{ name: user.name, role: user.role }}>
      <LapsitTabs current="/lapsit/daftar" drafts={drafts} />

      <div className="mb-3 flex flex-wrap items-center gap-3">
        <a
          href={arsip ? "/lapsit/daftar" : "/lapsit/daftar?arsip=1"}
          className={`${button} inline-flex items-center border-[var(--control-border)] text-[var(--text-secondary)]`}
        >
          {arsip ? "‹ Kembali ke Daftar" : `Arsip (${archivedCount})`}
        </a>
        {arsip && (
          <p className="text-sm text-[var(--text-secondary)]">
            Lapsit yang dihapus disimpan di sini {ARSIP_DAYS} hari, lalu terhapus permanen.
          </p>
        )}
      </div>

      <form method="get" className={`${panel} grid gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(4,minmax(0,1fr))_auto]`} aria-label="Saring lapsit">
        {arsip && <input type="hidden" name="arsip" value="1" />}
        <label className={label}>
          Dari tanggal
          <input type="date" name="dari" defaultValue={dari} className={control} />
        </label>
        <label className={label}>
          Sampai tanggal
          <input type="date" name="sampai" defaultValue={sampai} className={control} />
        </label>
        {allUnits && (
          <label className={label}>
            Kotamaops
            <select name="kotamaops" defaultValue={kotamaops} className={control}>
              <option value="">Semua</option>
              {units.map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {unit.code} · {unit.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className={label}>
          Jenis kejadian
          <select name="jenis" defaultValue={jenis} className={control}>
            <option value="">Semua</option>
            {JENIS_KEJADIAN.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-end gap-2">
          <button
            type="submit"
            className={`${button} border-[var(--gold-primary)] font-medium text-[var(--gold-primary)] hover:bg-[var(--hover-accent)]`}
          >
            Saring
          </button>
          {filtered && (
            <a href={arsip ? "/lapsit/daftar?arsip=1" : "/lapsit/daftar"} className={`${button} inline-flex items-center border-[var(--control-border)] text-[var(--text-secondary)]`}>
              Hapus saringan
            </a>
          )}
        </div>
      </form>

      <p className="mt-4 text-sm text-[var(--text-heading)]" role="status">
        {hasil}
      </p>
      <p className="mt-1 text-sm text-[var(--text-secondary)]">
        {shown.length === 0
          ? filtered
            ? "Tidak ada lapsit yang cocok dengan saringan."
            : arsip
              ? "Arsip kosong."
              : "Belum ada lapsit tersimpan."
          : more
            ? `Menampilkan ${LIMIT} lapsit terbaru. Persempit saringan untuk melihat yang lebih lama.`
            : `${shown.length} lapsit.`}
      </p>

      <ul className="mt-2 grid gap-2">
        {shown.map((row) => {
          const kerugian = row.kerugian as Record<LossSide, LossEntry>;
          const sides = LOSS_SIDES.filter((side) => Object.values(kerugian?.[side] ?? {}).some((value) => value !== "" && value !== null));
          return (
            <li key={row.id}>
              <details className={`${panel} group p-0`}>
                <summary className="grid cursor-pointer list-none gap-x-4 gap-y-1 p-4 sm:grid-cols-[11rem_1fr_auto] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gold-primary)]">
                  <span className="text-sm tabular-nums text-[var(--text-heading)]">{formatInZone(row.waktuKejadian, row.zonaKejadian)}</span>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-[var(--text-heading)]">{row.jenisKejadian}</span>
                    <span className="block truncate text-xs text-[var(--text-secondary)]">
                      {row.kotamaopsCode} · {row.tempat}
                    </span>
                  </span>
                  <span className="text-xs text-[var(--text-secondary)] sm:text-right">
                    {row.reporterName}
                    <span aria-hidden className="ml-2 inline-block transition-transform group-open:rotate-90">
                      ›
                    </span>
                  </span>
                </summary>
                <div className="grid gap-4 border-t border-white/10 p-4 text-sm">
                  <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
                    <Field term="Waktu pembuatan" value={formatInZone(row.waktuPembuatan, row.zonaPembuatan)} />
                    <Field term="Waktu kejadian" value={formatInZone(row.waktuKejadian, row.zonaKejadian)} />
                    <Field term="Kotamaops" value={`${row.kotamaopsCode} · ${row.kotamaopsName}`} />
                    <Field term="Tempat" value={row.tempat} />
                    <Field term="Jenis kejadian" value={row.jenisKejadian} />
                    <Field term="Motif" value={row.motif} />
                    <Field term="Ket. pelaku" value={row.ketPelaku} />
                    <Field term="Sasaran" value={row.sasaran} />
                    <Field term="Tindakan yang diambil" value={row.tindakan} />
                    <Field term="Situasi akhir" value={row.situasiAkhir} />
                    <Field term="Pelapor" value={row.reporterName} />
                    <Field term="Sumber" value={row.sumber === "HERMES" ? `Hermes, disetujui ${row.verifierName}` : "Manual"} />
                    <Field term="Disimpan" value={formatInZone(row.createdAt, "WIB")} />
                    {arsip && row.archivedAt && (
                      <Field term="Dihapus" value={`${formatInZone(row.archivedAt, "WIB")} oleh ${row.archivedByName || "-"}`} />
                    )}
                  </dl>
                  <dl>
                    <Field term="Kronologis" value={row.kronologis} />
                  </dl>
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--text-heading)]">Kerugian Personel / Material</h3>
                    {sides.length === 0 ? (
                      <p className="mt-1 text-[var(--text-secondary)]">Tidak ada.</p>
                    ) : (
                      <div className="mt-2 grid gap-3 lg:grid-cols-3">
                        {sides.map((side) => {
                          const loss = kerugian[side];
                          return (
                            <div key={side} className="rounded-lg border border-[var(--border-secondary)] p-3">
                              <h4 className="font-medium text-[var(--text-heading)]">{SIDE_TITLE[side]}</h4>
                              <dl className="mt-1 grid gap-1">
                                <Field term="Nama Pers / Mat" value={loss.nama} />
                                <Field term="ID" value={loss.id} />
                                <Field term="Jenis" value={loss.jenis} />
                                <Field term="Kondisi" value={loss.kondisi} />
                                <Field term="Jumlah" value={loss.jumlah === null ? "" : `${loss.jumlah} ${loss.satuan}`.trim()} />
                                <Field term="Keterangan" value={loss.keterangan} />
                              </dl>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                  <ArchiveActions
                    endpoint={`/api/ops/lapsit/${row.id}`}
                    back="/lapsit/daftar"
                    noun="lapsit"
                    editHref={`/lapsit/daftar/${row.id}`}
                    archived={arsip}
                    purgeDate={row.archivedAt ? formatInZone(new Date(row.archivedAt.getTime() + ARSIP_DAYS * 86_400_000), "WIB") : undefined}
                  />
                </div>
              </details>
            </li>
          );
        })}
      </ul>
    </OpsShell>
  );
}

function Field({ term, value }: { term: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-[var(--text-secondary)]">{term}</dt>
      <dd className="whitespace-pre-wrap break-words text-[var(--text-heading)]">{value || "-"}</dd>
    </div>
  );
}
