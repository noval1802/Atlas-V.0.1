import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { canOpenLapsit, homeForRole, seesAllKotamaops } from "@/lib/ops/access";
import { currentUser } from "@/lib/ops/current-user";
import { opsDb } from "@/lib/ops/db";
import { valuesFromLapsit } from "@/lib/ops/lapsit";
import { draftCount, lapsitScope } from "@/lib/ops/lapsit-scope";
import { OpsShell } from "@/components/ops/ops-shell";
import { LapsitFields } from "@/components/ops/lapsit-fields";
import { LapsitForm } from "@/components/ops/lapsit-form";
import { LapsitTabs } from "@/components/ops/lapsit-tabs";

export const dynamic = "force-dynamic";

/** Ubah: the Buat Lapsit form, prefilled with a report already in the Daftar. */
export default async function LapsitUbahPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await currentUser();
  if (!user) redirect(`/masuk?next=/lapsit/daftar/${encodeURIComponent(id)}`);
  if (!canOpenLapsit(user.role)) redirect(homeForRole(user.role));

  const row = await opsDb().lapsit.findFirst({ where: { id, ...lapsitScope(user.role, user.kotamaopsId) } });
  if (!row) notFound();
  if (row.status !== "FINAL") redirect("/lapsit/daftar");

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
      <LapsitTabs current="/lapsit/daftar" drafts={drafts} />
      <Link
        href="/lapsit/daftar"
        className="mb-3 inline-flex min-h-11 items-center text-sm text-[var(--text-secondary)] hover:text-[var(--text-heading)]"
      >
        ‹ Kembali ke Daftar
      </Link>
      <h2 className="mb-3 text-base font-semibold text-[var(--text-heading)]">Ubah lapsit</h2>
      <LapsitForm editId={row.id}>
        <LapsitFields units={units} values={valuesFromLapsit(row)} />
      </LapsitForm>
    </OpsShell>
  );
}
