import Link from "next/link";
import { redirect } from "next/navigation";
import { canOpenLapsit, homeForRole } from "@/lib/ops/access";
import { currentUser } from "@/lib/ops/current-user";
import { opsDb } from "@/lib/ops/db";
import {
  dokumenScope,
  purgeArchivedDokumen,
  statusText,
} from "@/lib/ops/dokumen";
import { formatInZone } from "@/lib/ops/lapsit";
import { ARSIP_DAYS, draftCount } from "@/lib/ops/lapsit-scope";
import { ArchiveActions } from "@/components/ops/archive-actions";
import { OpsShell } from "@/components/ops/ops-shell";
import { LapsitTabs } from "@/components/ops/lapsit-tabs";

export const dynamic = "force-dynamic";

const panel = "rounded-xl border border-white/10 bg-[var(--bg-primary)] p-4";
// shortcut: newest 100 only, no paging or filters; add them once the inbox regularly passes 100 rows.
const LIMIT = 100;
const NEEDS_LOOK = new Set([
  "TIDAK_TERBACA",
  "TERENKRIPSI",
  "RUSAK",
  "BELUM_DIPERIKSA",
]);

const HASIL: Record<string, string> = {
  dihapus: `Dokumen dipindah ke Arsip; dapat dipulihkan selama ${ARSIP_DAYS} hari.`,
  dipulihkan: "Dokumen dipulihkan ke Dokumen masuk.",
  dihapus_permanen: "Dokumen dihapus permanen, beserta berkasnya. Lapsit yang dibuat dari dokumen tetap ada.",
};
const button =
  "ops-btn inline-flex min-h-11 items-center rounded border px-4 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gold-primary)]";

const size = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${(bytes / 1024).toLocaleString("id-ID", { maximumFractionDigits: 1 })} KB`
    : `${(bytes / 1024 / 1024).toLocaleString("id-ID", { maximumFractionDigits: 1 })} MB`;

/** Documents handed in (by Hermes from WhatsApp, or the web) for an operator to open and check. */
export default async function LapsitDokumenPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const arsip = params.arsip === "1";
  const hasil =
    typeof params.hasil === "string" ? (HASIL[params.hasil] ?? "") : "";
  const user = await currentUser();
  if (!user) redirect("/masuk?next=/lapsit/dokumen");
  if (!canOpenLapsit(user.role)) redirect(homeForRole(user.role));

  await purgeArchivedDokumen();
  const scope = dokumenScope(user);
  const [rows, drafts, archivedCount] = await Promise.all([
    opsDb().dokumen.findMany({
      where: { ...scope, archivedAt: arsip ? { not: null } : null },
      orderBy: { createdAt: "desc" },
      take: LIMIT + 1,
      include: { _count: { select: { lapsits: true } } },
    }),
    draftCount(user.role, user.kotamaopsId),
    opsDb().dokumen.count({ where: { ...scope, archivedAt: { not: null } } }),
  ]);
  const shown = rows.slice(0, LIMIT);

  return (
    <OpsShell
      title="Lapsit"
      subtitle="Laporan situasi operasi"
      role={user.role}
      user={{ name: user.name, role: user.role }}
    >
      <LapsitTabs current="/lapsit/dokumen" drafts={drafts} />
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <a
          href={arsip ? "/lapsit/dokumen" : "/lapsit/dokumen?arsip=1"}
          className={`${button} border-[var(--control-border)] text-[var(--text-secondary)]`}
        >
          {arsip ? "‹ Kembali ke Dokumen masuk" : `Arsip (${archivedCount})`}
        </a>
        {arsip && (
          <p className="text-sm text-[var(--text-secondary)]">
            Dokumen yang dihapus disimpan di sini {ARSIP_DAYS} hari, lalu berkas
            dan catatannya terhapus permanen. Lapsit yang dibuat dari dokumen
            tetap ada.
          </p>
        )}
      </div>
      <p className="text-sm text-[var(--text-heading)]" role="status">
        {hasil}
      </p>
      <p className="text-sm text-[var(--text-secondary)]">
        {shown.length === 0
          ? arsip
            ? "Arsip kosong."
            : "Belum ada dokumen masuk."
          : rows.length > LIMIT
            ? `Menampilkan ${LIMIT} dokumen terbaru.`
            : `${shown.length} dokumen diterima.`}
      </p>
      <p className="mt-1 text-xs text-[var(--text-secondary)]">
        Setiap dokumen di sini sudah diterima dan tersimpan. Keterangan di bawah
        nama adalah hasil pemeriksaan berkas, bukan isi dokumen. Kiriman yang
        ditolak (bukan PDF, Word, Excel, atau foto JPG/PNG; lebih dari 9 MB) atau gagal diserahkan Hermes tidak
        disimpan dan tidak tampil di sini; pengirimnya menerima pemberitahuan
        gagal.
      </p>
      <ul className="mt-2 grid gap-2">
        {shown.map((row) => (
          <li
            key={row.id}
            className={`${panel} grid gap-x-4 gap-y-1 sm:grid-cols-[11rem_1fr_auto] sm:items-center`}
          >
            <span className="text-sm tabular-nums text-[var(--text-heading)]">
              <span className="block text-xs text-[var(--text-secondary)]">
                Diterima
              </span>
              {formatInZone(row.createdAt, "WIB")}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-[var(--text-heading)]">
                {row.namaAsli}
              </span>
              <span
                className={`block text-xs ${NEEDS_LOOK.has(row.status) ? "text-[var(--alert-red)]" : "text-[var(--text-secondary)]"}`}
              >
                {statusText(row)}
              </span>
              {row.ekstraksi !== "TIDAK" && (
                <span
                  className={`block text-xs ${row.ekstraksi === "GAGAL" ? "text-[var(--alert-red)]" : "text-[var(--text-heading)]"}`}
                >
                  Draf Lapsit otomatis:{" "}
                  {row.ekstraksi === "MENUNGGU"
                    ? "sedang disusun (muat ulang halaman dalam 1–2 menit)."
                    : row.ekstraksi === "GAGAL"
                      ? `gagal. ${row.ekstraksiInfo} Kirim ulang dokumen untuk mencoba lagi.`
                      : row.ekstraksiInfo}{" "}
                  {row.ekstraksi === "SELESAI" && row._count.lapsits > 0 && (
                    <Link
                      href="/lapsit/verifikasi"
                      className="underline hover:text-[var(--gold-primary)]"
                    >
                      Buka Perlu Verifikasi
                    </Link>
                  )}
                </span>
              )}
              <span className="block text-xs text-[var(--text-secondary)]">
                {row.halaman === null
                  ? "Halaman tidak diketahui"
                  : `${row.halaman} halaman`}{" "}
                · {size(row.ukuran)} ·{" "}
                {row.kanal === "WHATSAPP" ? "WhatsApp lewat Hermes" : "Web"} ·{" "}
                {row.pengunggahName}
              </span>
              {row.archivedAt && (
                <span className="block text-xs text-[var(--text-secondary)]">
                  Dihapus {formatInZone(row.archivedAt, "WIB")} oleh{" "}
                  {row.archivedByName || "-"} · terhapus permanen{" "}
                  {formatInZone(
                    new Date(
                      row.archivedAt.getTime() + ARSIP_DAYS * 86_400_000,
                    ),
                    "WIB",
                  )}
                </span>
              )}
            </span>
            <span className="flex flex-wrap items-center gap-3 sm:justify-end">
              <a
                href={`/api/ops/dokumen/${row.id}`}
                className="ops-btn inline-flex min-h-11 items-center justify-center rounded border border-[var(--gold-primary)] px-4 text-sm text-[var(--gold-primary)] hover:bg-[var(--hover-accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gold-primary)]"
              >
                Unduh<span className="sr-only"> {row.namaAsli}</span>
              </a>
              {(row.jenis !== "pdf" || row.ocr) && (
                <a
                  href={`/api/ops/dokumen/${row.id}?format=pdf`}
                  className="ops-btn inline-flex min-h-11 items-center justify-center rounded border border-[var(--control-border)] px-4 text-sm text-[var(--text-secondary)] hover:bg-[var(--hover-accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gold-primary)]"
                >
                  PDF{row.ocr ? " + OCR" : ""}
                  <span className="sr-only"> hasil konversi {row.namaAsli}</span>
                </a>
              )}
              <ArchiveActions
                endpoint={`/api/ops/dokumen/${row.id}`}
                back="/lapsit/dokumen"
                noun="dokumen"
                archived={arsip}
              />
            </span>
          </li>
        ))}
      </ul>
    </OpsShell>
  );
}
