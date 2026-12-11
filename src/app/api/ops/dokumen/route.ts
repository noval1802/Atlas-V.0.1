import { unlink } from "node:fs/promises";
import { after, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { canOpenLapsit } from "@/lib/ops/access";
import { requestIp, writeAudit } from "@/lib/ops/audit";
import { currentUser } from "@/lib/ops/current-user";
import { opsDb } from "@/lib/ops/db";
import { cleanName, detectJenis, DOKUMEN_MAX_BYTES, readablePath, sha256, statusText, storeDokumen } from "@/lib/ops/dokumen";
import { prepareReadable } from "@/lib/ops/dokumen-convert";
import { isHaljol, runHaljolExtraction } from "@/lib/ops/haljol";

export const dynamic = "force-dynamic";
// The Haljol drafting runs in after() within this budget: the Hermes agent reads the text and saves the drafts.
export const maxDuration = 800;

const SUMMARY = { id: true, status: true, halaman: true, halamanTanpaTeks: true, ukuran: true, ekstraksi: true, ekstraksiInfo: true, jenis: true, ocr: true } as const;
const READABLE = new Set(["TERBACA", "SEBAGIAN"]);
type Summary = Prisma.DokumenGetPayload<{ select: typeof SUMMARY }>;
const present = (row: Summary, nama: string) => ({ ...row, nama, keterangan: statusText(row) });

/**
 * Receives one PDF, Word, Excel or photo for operator review: checks the format, makes a readable PDF of it
 * when needed (LibreOffice, OCR; all local), counts readable pages, stores it privately once per checksum.
 * Nothing here keeps the document's text.
 */
export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Masuk diperlukan." }, { status: 401 });
  if (!canOpenLapsit(user.role)) return NextResponse.json({ error: "Peran ini tidak dapat menyerahkan dokumen." }, { status: 403 });
  const tooLarge = NextResponse.json({ error: "Berkas melebihi 9 MB." }, { status: 413 });
  if (Number(request.headers.get("content-length") ?? 0) > DOKUMEN_MAX_BYTES + 64 * 1024) return tooLarge;

  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Formulir tidak terbaca." }, { status: 400 });
  const file = form.get("berkas");
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "Berkas tidak ditemukan dalam kiriman." }, { status: 400 });
  if (file.size > DOKUMEN_MAX_BYTES) return tooLarge;

  const bytes = new Uint8Array(await file.arrayBuffer());
  const ip = requestIp(request);
  const nama = cleanName(file.name);
  const jenis = detectJenis(bytes, nama);
  if (!jenis) {
    await writeAudit({ action: "dokumen_tolak", result: "format", actorId: user.id, ip });
    return NextResponse.json(
      { error: "Format tidak didukung: ATLAS menerima PDF, Word (.doc/.docx), Excel (.xls/.xlsx), dan foto (.jpg/.png)." },
      { status: 415 },
    );
  }
  const kanal = form.get("kanal") === "WHATSAPP" ? "WHATSAPP" : "WEB";
  const waiting = "Menunggu tim agen Hermes menyusun draf.";
  const hash = sha256(bytes);

  const existing = await opsDb().dokumen.findUnique({ where: { sha256: hash }, select: SUMMARY });
  // Sending a Haljol again is how its drafting is retried: after a failure, or when it first came in under a name without "Haljol".
  if (existing && isHaljol(nama) && READABLE.has(existing.status) && (existing.ekstraksi === "GAGAL" || existing.ekstraksi === "TIDAK")) {
    const { count } = await opsDb().dokumen.updateMany({
      where: { id: existing.id, ekstraksi: existing.ekstraksi },
      data: { ekstraksi: "MENUNGGU", ekstraksiInfo: waiting },
    });
    if (count === 1) {
      Object.assign(existing, { ekstraksi: "MENUNGGU", ekstraksiInfo: waiting });
      after(() => runHaljolExtraction(existing.id));
    }
  }
  if (existing) {
    // Sending a deleted document again means it is wanted: bring it back from the archive.
    const restored = await opsDb().dokumen.updateMany({ where: { id: existing.id, archivedAt: { not: null } }, data: { archivedAt: null, archivedByName: "" } });
    if (restored.count > 0) await writeAudit({ action: "dokumen_pulihkan", result: "dikirim_ulang", actorId: user.id, ip, detail: existing.id });
    await writeAudit({ action: "dokumen_duplikat", result: "ok", actorId: user.id, ip, detail: `${existing.id} · ${kanal}` });
    // The caller's own file name: the name someone else gave the same bytes is not theirs to see.
    return NextResponse.json({ ...present(existing, nama), duplicate: true });
  }

  let stored: string;
  try {
    stored = await storeDokumen(hash, bytes, jenis);
  } catch (error) {
    console.error("[dokumen] store failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Dokumen gagal disimpan di server." }, { status: 500 });
  }
  const { inspection, ocr } = await prepareReadable(stored, jenis, hash);
  const haljol = isHaljol(nama);
  const ekstraksi = !haljol ? "TIDAK" : READABLE.has(inspection.status) ? "MENUNGGU" : "GAGAL";
  const ekstraksiInfo = ekstraksi === "GAGAL" ? "Tidak ada teks yang dapat dibaca dari dokumen; draf tidak disusun." : ekstraksi === "MENUNGGU" ? waiting : "";

  try {
    const saved = await opsDb().dokumen.create({
      data: {
        sha256: hash,
        namaAsli: nama,
        jenis,
        ocr,
        ukuran: bytes.length,
        ...inspection,
        kanal,
        pengunggahId: user.id,
        pengunggahName: user.name,
        ekstraksi,
        ekstraksiInfo,
      },
      select: SUMMARY,
    });
    await writeAudit({
      action: "dokumen_terima",
      result: "ok",
      actorId: user.id,
      ip,
      detail: `${saved.id} · ${hash.slice(0, 12)} · ${saved.status} · ${kanal}`,
    });
    // Both channels hand a Haljol to the team of Hermes agents; on WhatsApp the bot then waits with `atlas tim`.
    if (saved.ekstraksi === "MENUNGGU") after(() => runHaljolExtraction(saved.id));
    return NextResponse.json(present(saved, nama), { status: 201 });
  } catch (error) {
    // Two copies of the same file raced past the lookup; the unique checksum let one in and the file is shared.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const winner = await opsDb().dokumen.findUnique({ where: { sha256: hash }, select: SUMMARY });
      if (winner) return NextResponse.json({ ...present(winner, nama), duplicate: true });
    }
    await unlink(stored).catch(() => undefined);
    await unlink(readablePath(hash)).catch(() => undefined);
    console.error("[dokumen] save failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Dokumen gagal dicatat di database." }, { status: 500 });
  }
}
