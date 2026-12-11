import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { canOpenLapsit, homeForRole, seesAllKotamaops } from "@/lib/ops/access";
import { currentUser } from "@/lib/ops/current-user";
import { opsDb } from "@/lib/ops/db";
import { formatInZone, valuesFromLapsit } from "@/lib/ops/lapsit";
import { draftCount, lapsitScope } from "@/lib/ops/lapsit-scope";
import { OpsShell } from "@/components/ops/ops-shell";
import { LapsitFields } from "@/components/ops/lapsit-fields";
import { LapsitForm } from "@/components/ops/lapsit-form";
import { LapsitTabs } from "@/components/ops/lapsit-tabs";

export const dynamic = "force-dynamic";

const panel = "rounded-xl border border-white/10 bg-[var(--bg-primary)] p-4";

/** One draft: the same form as Buat Lapsit, prefilled, beside the message it was read from. */
export default async function LapsitPeriksaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await currentUser();
  if (!user) redirect(`/masuk?next=/lapsit/verifikasi/${encodeURIComponent(id)}`);
  if (!canOpenLapsit(user.role)) redirect(homeForRole(user.role));

  const draft = await opsDb().lapsit.findFirst({ where: { id, ...lapsitScope(user.role, user.kotamaopsId) } });
  if (!draft) notFound();
  if (draft.status !== "DRAF") redirect("/lapsit/verifikasi");

  const [units, drafts] = await Promise.all([
    opsDb().kotamaops.findMany({
      where: seesAllKotamaops(user.role) ? {} : { id: user.kotamaopsId ?? "__none__" },
      select: { id: true, code: true, name: true },
      orderBy: { code: "asc" },
    }),
    draftCount(user.role, user.kotamaopsId),
  ]);

  return (
    <OpsShell title="Lapsit" subtitle="Laporan situasi operasi" role={user.role} user={{ name: user.name, role: user.role }}>
      <LapsitTabs current="/lapsit/verifikasi" drafts={drafts} />
      <Link
        href="/lapsit/verifikasi"
        className="mb-3 inline-flex min-h-11 items-center text-sm text-[var(--text-secondary)] hover:text-[var(--text-heading)]"
      >
        ‹ Kembali ke daftar draf
      </Link>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <LapsitForm verifyId={draft.id}>
          <LapsitFields units={units} values={valuesFromLapsit(draft)} />
        </LapsitForm>
        <aside aria-labelledby="pesan-asli-judul" className={`${panel} h-fit xl:sticky xl:top-4 xl:order-last`}>
          <h2 id="pesan-asli-judul" className="text-sm font-semibold text-[var(--text-heading)]">
            Pesan asli
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            {draft.sumber === "HERMES" ? "Dibaca Hermes" : "Input manual"} · masuk {formatInZone(draft.createdAt, "WIB")}
          </p>
          <p className="mt-3 max-h-[60vh] overflow-y-auto whitespace-pre-wrap break-words text-sm text-[var(--text-heading)]">
            {draft.pesanAsli || "Tidak ada pesan asli."}
          </p>
          <p className="mt-3 text-xs text-[var(--text-secondary)]">
            Cocokkan isian formulir dengan pesan ini, perbaiki bila perlu, lalu tekan Setujui.
          </p>
          {draft.dokumenId && (
            <a
              href={`/api/ops/dokumen/${draft.dokumenId}`}
              className="mt-3 inline-flex min-h-11 items-center text-sm text-[var(--gold-primary)] underline hover:text-[var(--text-heading)]"
            >
              Unduh dokumen asli (PDF)
            </a>
          )}
        </aside>
      </div>
    </OpsShell>
  );
}
