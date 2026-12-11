import type { Prisma } from "@prisma/client";
import { seesAllKotamaops } from "@/lib/ops/access";
import { writeAudit } from "@/lib/ops/audit";
import { opsDb } from "@/lib/ops/db";

/** Rows a user may see: a Kodam operator only their own unit's reports, everyone else all of them. */
export function lapsitScope(role: string, kotamaopsId: string | null): Prisma.LapsitWhereInput {
  return seesAllKotamaops(role) ? {} : { kotamaopsId: kotamaopsId ?? "__none__" };
}

/** Drafts waiting in the Perlu Verifikasi tab, in the same scope the tab lists. */
export function draftCount(role: string, kotamaopsId: string | null) {
  return opsDb().lapsit.count({ where: { status: "DRAF", ...lapsitScope(role, kotamaopsId) } });
}

/** Days an archived (deleted) report can still be restored before it is removed for good. */
export const ARSIP_DAYS = 30;

/** Removes reports archived more than ARSIP_DAYS ago. Run when the Daftar opens: no scheduler needed. */
export async function purgeArchived(now = new Date()) {
  const cutoff = new Date(now.getTime() - ARSIP_DAYS * 86_400_000);
  const { count } = await opsDb().lapsit.deleteMany({ where: { status: "ARSIP", archivedAt: { lt: cutoff } } });
  if (count > 0) await writeAudit({ action: "lapsit_purge", result: "ok", detail: `${count} lapsit arsip > ${ARSIP_DAYS} hari` });
  return count;
}
