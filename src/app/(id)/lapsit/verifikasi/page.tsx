import Link from "next/link";
import { redirect } from "next/navigation";
import { canOpenLapsit, homeForRole } from "@/lib/ops/access";
import { currentUser } from "@/lib/ops/current-user";
import { opsDb } from "@/lib/ops/db";
import { formatInZone } from "@/lib/ops/lapsit";
import { lapsitScope } from "@/lib/ops/lapsit-scope";
import { OpsShell } from "@/components/ops/ops-shell";
import { LapsitTabs } from "@/components/ops/lapsit-tabs";

export const dynamic = "force-dynamic";

const panel = "rounded-xl border border-white/10 bg-[var(--bg-primary)] p-4";
const HASIL: Record<string, string> = { disetujui: "Draf disetujui dan masuk Daftar.", ditolak: "Draf ditolak dan dihapus permanen." };

/** Drafts (from Hermes) waiting for an operator, oldest first so nothing sits forgotten at the bottom. */
export default async function LapsitVerifikasiPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await currentUser();
  if (!user) redirect("/masuk?next=/lapsit/verifikasi");
  if (!canOpenLapsit(user.role)) redirect(homeForRole(user.role));

  const hasil = (await searchParams).hasil;
  const drafts = await opsDb().lapsit.findMany({
    where: { status: "DRAF", ...lapsitScope(user.role, user.kotamaopsId) },
    orderBy: { createdAt: "asc" },
    // shortcut: first 100 drafts only; add paging if the queue ever grows past that.
    take: 100,
  });

  return (
    <OpsShell title="Lapsit" subtitle="Laporan situasi operasi" role={user.role} user={{ name: user.name, role: user.role }}>
      <LapsitTabs current="/lapsit/verifikasi" drafts={drafts.length} />
      <p role="status" className="mb-3 text-sm text-[var(--text-heading)]">
        {typeof hasil === "string" ? (HASIL[hasil] ?? "") : ""}
      </p>
      {drafts.length === 0 ? (
        <p className={`${panel} text-sm text-[var(--text-secondary)]`}>Tidak ada draf yang menunggu verifikasi.</p>
      ) : (
        <ul className="grid gap-2">
          {drafts.map((draft) => (
            <li key={draft.id}>
              <Link
                href={`/lapsit/verifikasi/${draft.id}`}
                className={`${panel} grid gap-x-4 gap-y-1 hover:border-[var(--gold-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gold-primary)] sm:grid-cols-[11rem_1fr_auto]`}
              >
                <span className="text-sm tabular-nums text-[var(--text-heading)]">{formatInZone(draft.waktuKejadian, draft.zonaKejadian)}</span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-[var(--text-heading)]">{draft.jenisKejadian || "Jenis belum terisi"}</span>
                  <span className="block truncate text-xs text-[var(--text-secondary)]">
                    {draft.kotamaopsCode || "Kotamaops belum terisi"} · {draft.tempat || "-"}
                  </span>
                  {draft.pesanAsli && <span className="mt-1 block truncate text-xs italic text-[var(--text-secondary)]">“{draft.pesanAsli}”</span>}
                </span>
                <span className="text-xs text-[var(--text-secondary)] sm:text-right">
                  {draft.sumber === "HERMES" ? "Hermes" : "Manual"} · masuk {formatInZone(draft.createdAt, "WIB")}
                  <span className="mt-1 block font-medium text-[var(--gold-primary)]">Periksa ›</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </OpsShell>
  );
}
