import { NextResponse } from "next/server";
import { requestIp, writeAudit } from "@/lib/ops/audit";
import { opsDb } from "@/lib/ops/db";
import { findDokumen } from "@/lib/ops/dokumen-agen";
import { dokumenText, ExtractionError, MAX_MODEL_TEXT, pilihanResmi, ringkasDraf, saveDrafts } from "@/lib/ops/haljol";

export const dynamic = "force-dynamic";

/** For the Hermes agents: the accepted JSON shape, the official choices and the document text. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const found = await findDokumen((await params).id);
  if (!found.ok) return found.error;
  const teks = await dokumenText(found.doc.sha256);
  if (!teks) return NextResponse.json({ error: "Tidak ada teks yang dapat dibaca dari dokumen." }, { status: 422 });
  const units = await opsDb().kotamaops.findMany({ select: { id: true, code: true, name: true }, orderBy: { code: "asc" } });
  return NextResponse.json({
    id: found.doc.id,
    nama: found.doc.namaAsli,
    ekstraksi: found.doc.ekstraksi,
    halamanTanpaTeks: found.doc.halamanTanpaTeks,
    pilihan: pilihanResmi(units),
    teks: teks.slice(0, MAX_MODEL_TEXT),
    terpotong: teks.length > MAX_MODEL_TEXT,
  });
}

/** An agent's own extraction JSON (`atlas draf`, the single-agent fallback), checked like the team's. Stored as DRAF only. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const found = await findDokumen((await params).id);
  if (!found.ok) return found.error;
  const { user, doc } = found;
  if (doc.ekstraksi === "MENUNGGU" && doc.ekstraksiInfo.startsWith("Tim agen bekerja"))
    return NextResponse.json({ error: "Tim agen sedang menyusun draf dokumen ini; tunggu hasilnya dengan atlas tim." }, { status: 409 });
  const raw = await request.json().catch(() => undefined);
  if (raw === undefined) return NextResponse.json({ error: "JSON tidak terbaca." }, { status: 400 });
  let result;
  try {
    result = await saveDrafts(doc, raw, { id: user.id, name: `${user.name} (agen)` }, "agen Hermes", (await dokumenText(doc.sha256)) ?? "");
  } catch (error) {
    if (error instanceof ExtractionError) return NextResponse.json({ error: error.message }, { status: 400 });
    throw error;
  }
  const { drafts, count, info } = result;
  await writeAudit({ action: "lapsit_draft_create", result: "agen", actorId: user.id, ip: requestIp(request), detail: `${doc.id} · ${count} draf` });
  return NextResponse.json({ dibuat: count, kejadian: drafts.length, info, draf: ringkasDraf(drafts) });
}
