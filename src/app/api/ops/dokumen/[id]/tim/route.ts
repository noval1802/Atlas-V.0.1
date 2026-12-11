import { after, NextResponse } from "next/server";
import { requestIp, writeAudit } from "@/lib/ops/audit";
import { opsDb } from "@/lib/ops/db";
import { findDokumen } from "@/lib/ops/dokumen-agen";
import { isHaljol, ringkasDraf, runHaljolExtraction } from "@/lib/ops/haljol";

export const dynamic = "force-dynamic";
export const maxDuration = 800;

async function status(doc: { id: string; namaAsli: string; ekstraksi: string; ekstraksiInfo: string }) {
  const rows = await opsDb().lapsit.findMany({
    where: { dokumenId: doc.id, status: { in: ["DRAF", "FINAL"] } },
    select: { clientKey: true, jenisKejadian: true, kotamaopsCode: true, tempat: true, pesanAsli: true },
    orderBy: { clientKey: "asc" },
  });
  return { id: doc.id, nama: doc.namaAsli, ekstraksi: doc.ekstraksi, info: doc.ekstraksiInfo, draf: ringkasDraf(rows).sort((a, b) => a.no - b.no) };
}

/** Where the Haljol team is with this document, and the drafts it has left. `atlas tim` polls this. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const found = await findDokumen((await params).id);
  if (!found.ok) return found.error;
  return NextResponse.json(await status(found.doc));
}

/** Runs the team again (`atlas tim ID ulang`). Drafts already stored are kept; repeats are skipped by their key. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const found = await findDokumen((await params).id);
  if (!found.ok) return found.error;
  const { user, doc } = found;
  if (!isHaljol(doc.namaAsli)) return NextResponse.json({ error: "Hanya dokumen Haljol yang disusun tim agen." }, { status: 400 });
  // A finished document may be drafted again once none of its drafts still waits for the operator (owner's trial runs, 2026-12-12).
  const menunggu = await opsDb().lapsit.count({ where: { dokumenId: doc.id, status: "DRAF" } });
  if (menunggu > 0)
    return NextResponse.json(
      { error: `Masih ada ${menunggu} draf dari dokumen ini yang menunggu verifikasi. Setujui atau tolak dulu di Lapsit > Perlu Verifikasi.` },
      { status: 409 },
    );
  const info = "Tim agen bekerja: dimulai ulang.";
  await opsDb().dokumen.update({ where: { id: doc.id }, data: { ekstraksi: "MENUNGGU", ekstraksiInfo: info } });
  await writeAudit({ action: "lapsit_draft_create", result: "ulang", actorId: user.id, ip: requestIp(request), detail: doc.id });
  after(() => runHaljolExtraction(doc.id));
  return NextResponse.json(await status({ ...doc, ekstraksi: "MENUNGGU", ekstraksiInfo: info }), { status: 202 });
}
