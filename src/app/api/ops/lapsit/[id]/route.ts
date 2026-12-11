import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { canOpenLapsit, seesAllKotamaops } from "@/lib/ops/access";
import { requestIp, writeAudit } from "@/lib/ops/audit";
import { currentUser } from "@/lib/ops/current-user";
import { opsDb } from "@/lib/ops/db";
import { parseLapsit } from "@/lib/ops/lapsit";
import { lapsitScope } from "@/lib/ops/lapsit-scope";

export const dynamic = "force-dynamic";

/** The status each action starts from. */
const FROM = { setujui: "DRAF", tolak: "DRAF", ubah: "FINAL", arsip: "FINAL", pulihkan: "ARSIP", hapus: "ARSIP" } as const;
type Aksi = keyof typeof FROM;
const HANDLED: Record<Aksi, string> = {
  setujui: "Draf ini sudah diproses operator lain.",
  tolak: "Draf ini sudah diproses operator lain.",
  ubah: "Lapsit ini sudah dihapus atau diubah statusnya.",
  arsip: "Lapsit ini sudah dihapus atau diubah statusnya.",
  pulihkan: "Lapsit ini tidak ada di arsip.",
  hapus: "Lapsit ini tidak ada di arsip.",
};

/**
 * Verifikasi: `setujui` saves the operator's corrections and makes the draft FINAL; `tolak` deletes the draft for good
 * (owner's decision, 2026-12-12: a rejected report must not stay stored).
 * Daftar: `ubah` saves corrections to a FINAL report; `arsip` moves it to the archive (purged after 30 days);
 * `pulihkan` brings an archived report back to FINAL; `hapus` deletes an archived report for good.
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Masuk diperlukan." }, { status: 401 });
  if (!canOpenLapsit(user.role)) return NextResponse.json({ error: "Peran ini tidak dapat memverifikasi lapsit." }, { status: 403 });

  const { id } = await params;
  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Formulir tidak terbaca." }, { status: 400 });
  const raw = form.get("aksi");
  if (typeof raw !== "string" || !Object.hasOwn(FROM, raw)) return NextResponse.json({ error: "Aksi tidak dikenal." }, { status: 400 });
  const aksi = raw as Aksi;
  const from = FROM[aksi];

  // Out-of-scope rows answer 404 like missing ones, so a Kodam operator cannot probe other units' ids.
  const row = await opsDb().lapsit.findFirst({ where: { id, ...lapsitScope(user.role, user.kotamaopsId) }, select: { id: true, status: true } });
  if (!row) return NextResponse.json({ error: "Lapsit tidak ditemukan." }, { status: 404 });
  if (row.status !== from) return NextResponse.json({ error: HANDLED[aksi] }, { status: 409 });
  const verified = { verifierId: user.id, verifierName: user.name, verifiedAt: new Date() };

  // Every write is conditional on the starting status, so two operators acting at once cannot both win.
  const move = async (data: Prisma.LapsitUpdateManyMutationInput, action: string) => {
    const { count } = await opsDb().lapsit.updateMany({ where: { id, status: from }, data });
    if (count === 0) return NextResponse.json({ error: HANDLED[aksi] }, { status: 409 });
    await writeAudit({ action, result: "ok", actorId: user.id, ip: requestIp(request), detail: id });
    return NextResponse.json({ id });
  };
  if (aksi === "arsip") return move({ status: "ARSIP", archivedAt: new Date(), archivedByName: user.name }, "lapsit_archive");
  if (aksi === "pulihkan") return move({ status: "FINAL", archivedAt: null, archivedByName: "" }, "lapsit_restore");
  if (aksi === "tolak" || aksi === "hapus") {
    // Conditional on the starting status: a draft approved, or a report restored, meanwhile stays.
    const { count } = await opsDb().lapsit.deleteMany({ where: { id, status: from } });
    if (count === 0) return NextResponse.json({ error: HANDLED[aksi] }, { status: 409 });
    await writeAudit({ action: aksi === "tolak" ? "lapsit_reject" : "lapsit_delete", result: "ok", actorId: user.id, ip: requestIp(request), detail: id });
    return NextResponse.json({ id });
  }

  const parsed = parseLapsit(form);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { kotamaopsId, ...fields } = parsed.value;
  if (!seesAllKotamaops(user.role) && kotamaopsId !== user.kotamaopsId) {
    return NextResponse.json({ error: "Akun ini hanya dapat melapor untuk Kotamaops sendiri." }, { status: 403 });
  }
  const unit = await opsDb().kotamaops.findUnique({ where: { id: kotamaopsId }, select: { id: true, code: true, name: true } });
  if (!unit) return NextResponse.json({ error: "Kotamaops tidak ditemukan." }, { status: 400 });

  const { count } = await opsDb().lapsit.updateMany({
    where: { id, status: from },
    // clientKey stays the row's own; the one in this form only satisfies the parser. An edit keeps the
    // original verifier: who changed it later is in the audit log.
    data: {
      ...fields,
      clientKey: undefined,
      kotamaopsId: unit.id,
      kotamaopsCode: unit.code,
      kotamaopsName: unit.name,
      ...(aksi === "setujui" && { status: "FINAL" as const, ...verified }),
    },
  });
  if (count === 0) return NextResponse.json({ error: HANDLED[aksi] }, { status: 409 });
  await writeAudit({
    action: aksi === "setujui" ? "lapsit_approve" : "lapsit_edit",
    result: "ok",
    actorId: user.id,
    ip: requestIp(request),
    detail: `${id} · ${unit.code} · ${fields.jenisKejadian}`,
  });
  return NextResponse.json({ id });
}
