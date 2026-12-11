import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { canOpenLapsit, seesAllKotamaops } from "@/lib/ops/access";
import { requestIp, writeAudit } from "@/lib/ops/audit";
import { currentUser } from "@/lib/ops/current-user";
import { opsDb } from "@/lib/ops/db";
import { parseLapsit } from "@/lib/ops/lapsit";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Masuk diperlukan." }, { status: 401 });
  if (!canOpenLapsit(user.role)) return NextResponse.json({ error: "Peran ini tidak dapat membuat lapsit." }, { status: 403 });

  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Formulir tidak terbaca." }, { status: 400 });
  const parsed = parseLapsit(form);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { kotamaopsId, ...fields } = parsed.value;

  // A resent form (double click, retry after a dropped connection) returns the report it already made.
  const existing = await opsDb().lapsit.findUnique({ where: { clientKey: fields.clientKey }, select: { id: true } });
  if (existing) return NextResponse.json({ id: existing.id, duplicate: true });

  // A Kodam operator reports for their own unit only, the same scope the page offers.
  if (!seesAllKotamaops(user.role) && kotamaopsId !== user.kotamaopsId) {
    return NextResponse.json({ error: "Akun ini hanya dapat melapor untuk Kotamaops sendiri." }, { status: 403 });
  }
  const unit = await opsDb().kotamaops.findUnique({ where: { id: kotamaopsId }, select: { id: true, code: true, name: true } });
  if (!unit) return NextResponse.json({ error: "Kotamaops tidak ditemukan." }, { status: 400 });

  try {
    const saved = await opsDb().lapsit.create({
      data: {
        ...fields,
        kotamaopsId: unit.id,
        kotamaopsCode: unit.code,
        kotamaopsName: unit.name,
        reporterId: user.id,
        reporterName: user.name,
      },
      select: { id: true },
    });
    await writeAudit({
      action: "lapsit_create",
      result: "ok",
      actorId: user.id,
      ip: requestIp(request),
      detail: `${saved.id} · ${unit.code} · ${fields.jenisKejadian}`,
    });
    return NextResponse.json({ id: saved.id }, { status: 201 });
  } catch (error) {
    // Two copies of the same form raced past the lookup above; the unique key let only one in.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const winner = await opsDb().lapsit.findUnique({ where: { clientKey: fields.clientKey }, select: { id: true } });
      if (winner) return NextResponse.json({ id: winner.id, duplicate: true });
    }
    throw error;
  }
}
