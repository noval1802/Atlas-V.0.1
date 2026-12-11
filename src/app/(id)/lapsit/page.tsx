import { redirect } from "next/navigation";
import { canOpenLapsit, homeForRole, seesAllKotamaops } from "@/lib/ops/access";
import { currentUser } from "@/lib/ops/current-user";
import { opsDb } from "@/lib/ops/db";
import { blankValues } from "@/lib/ops/lapsit";
import { draftCount } from "@/lib/ops/lapsit-scope";
import { OpsShell } from "@/components/ops/ops-shell";
import { LapsitFields } from "@/components/ops/lapsit-fields";
import { LapsitForm } from "@/components/ops/lapsit-form";
import { LapsitTabs } from "@/components/ops/lapsit-tabs";

export const dynamic = "force-dynamic";

/** Laporan situasi. Each saved form becomes one row in the Lapsit table. */
export default async function LapsitPage() {
  const user = await currentUser();
  if (!user) redirect("/masuk?next=/lapsit");
  // The proxy already bounces ANALYST; checked again here so the page never relies on it alone.
  if (!canOpenLapsit(user.role)) redirect(homeForRole(user.role));

  // A Kodam operator reports for their own unit only, the same scope as the situation board.
  const units = await opsDb().kotamaops.findMany({
    where: seesAllKotamaops(user.role) ? {} : { id: user.kotamaopsId ?? "__none__" },
    select: { id: true, code: true, name: true },
    orderBy: { code: "asc" },
  });
  const drafts = await draftCount(user.role, user.kotamaopsId);
  return (
    <OpsShell title="Lapsit" subtitle="Laporan situasi operasi" role={user.role} user={{ name: user.name, role: user.role }}>
      <LapsitTabs current="/lapsit" drafts={drafts} />
      <LapsitForm>
        <LapsitFields units={units} values={blankValues()} />
      </LapsitForm>
    </OpsShell>
  );
}
