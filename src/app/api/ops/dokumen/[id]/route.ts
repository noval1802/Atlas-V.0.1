import { NextResponse } from "next/server";
import { canOpenLapsit } from "@/lib/ops/access";
import { requestIp, writeAudit } from "@/lib/ops/audit";
import { currentUser } from "@/lib/ops/current-user";
import { opsDb } from "@/lib/ops/db";
import { readFile } from "node:fs/promises";
import { dokumenScope, type Jenis, MIME, pdfPathFor, readDokumen, removeDokumenFiles } from "@/lib/ops/dokumen";

export const dynamic = "force-dynamic";

/** The original file, as a download; `?format=pdf` gives the readable PDF made of it instead. Every download is recorded. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Masuk diperlukan." }, { status: 401 });
  if (!canOpenLapsit(user.role)) return NextResponse.json({ error: "Peran ini tidak dapat membuka dokumen." }, { status: 403 });

  const { id } = await params;
  // Out-of-scope rows answer 404 like missing ones.
  const row = await opsDb().dokumen.findFirst({ where: { id, ...dokumenScope(user) }, select: { id: true, sha256: true, namaAsli: true, jenis: true } });
  if (!row) return NextResponse.json({ error: "Dokumen tidak ditemukan." }, { status: 404 });
  const asPdf = new URL(request.url).searchParams.get("format") === "pdf";
  const jenis = (row.jenis in MIME ? row.jenis : "pdf") as Jenis;
  const pdf = asPdf ? await pdfPathFor(row.sha256) : null;
  const bytes = asPdf ? (pdf ? await readFile(pdf).catch(() => null) : null) : await readDokumen(row.sha256, jenis);
  if (!bytes) return NextResponse.json({ error: "Berkas dokumen tidak ada di penyimpanan." }, { status: 404 });

  await writeAudit({ action: "dokumen_unduh", result: asPdf ? "pdf" : "ok", actorId: user.id, ip: requestIp(request), detail: row.id });
  const name = asPdf ? row.namaAsli.replace(/\.[A-Za-z0-9]{1,5}$/, "") + ".pdf" : row.namaAsli;
  const ascii = name.replace(/[^A-Za-z0-9._-]/g, "_") || "dokumen.pdf";
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": asPdf ? MIME.pdf : MIME[jenis],
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}

/**
 * `aksi=arsip` moves a document out of Dokumen masuk into the archive (purged after 30 days); `aksi=pulihkan` brings it back;
 * `aksi=hapus` deletes an archived document for good, row and files (Lapsit made from it keep their data).
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Masuk diperlukan." }, { status: 401 });
  if (!canOpenLapsit(user.role)) return NextResponse.json({ error: "Peran ini tidak dapat mengelola dokumen." }, { status: 403 });

  const form = await request.formData().catch(() => null);
  const aksi = form?.get("aksi");
  if (aksi !== "arsip" && aksi !== "pulihkan" && aksi !== "hapus") return NextResponse.json({ error: "Aksi tidak dikenal." }, { status: 400 });

  const { id } = await params;
  const row = await opsDb().dokumen.findFirst({ where: { id, ...dokumenScope(user) }, select: { id: true, sha256: true, jenis: true } });
  if (!row) return NextResponse.json({ error: "Dokumen tidak ditemukan." }, { status: 404 });

  if (aksi === "hapus") {
    // Only from the archive, and conditional on still being there: a document restored meanwhile stays.
    const { count } = await opsDb().dokumen.deleteMany({ where: { id, archivedAt: { not: null } } });
    if (count === 0) return NextResponse.json({ error: "Dokumen ini tidak ada di arsip." }, { status: 409 });
    await removeDokumenFiles(row.sha256, row.jenis);
    await writeAudit({ action: "dokumen_hapus", result: "ok", actorId: user.id, ip: requestIp(request), detail: id });
    return NextResponse.json({ id });
  }

  const archive = aksi === "arsip";
  // Conditional on the current state, so two operators acting at once cannot both win.
  const { count } = await opsDb().dokumen.updateMany({
    where: { id, archivedAt: archive ? null : { not: null } },
    data: archive ? { archivedAt: new Date(), archivedByName: user.name } : { archivedAt: null, archivedByName: "" },
  });
  if (count === 0) {
    return NextResponse.json({ error: archive ? "Dokumen ini sudah dihapus." : "Dokumen ini tidak ada di arsip." }, { status: 409 });
  }
  await writeAudit({ action: archive ? "dokumen_arsip" : "dokumen_pulihkan", result: "ok", actorId: user.id, ip: requestIp(request), detail: id });
  return NextResponse.json({ id });
}
