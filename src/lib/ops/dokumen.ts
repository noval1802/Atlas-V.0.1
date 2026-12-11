import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { Prisma } from "@prisma/client";
import { seesAllKotamaops } from "./access";
import { writeAudit } from "./audit";
import { opsDb } from "./db";
import { ARSIP_DAYS } from "./lapsit-scope";

// .cache is the app's writable, persisted dir (Docker: atlas-app-cache volume), outside public/.
export const DOKUMEN_DIR = path.join(process.cwd(), ".cache", "dokumen");
// The proxy buffers at most 10 MB of a request body and silently cuts the rest
// (next.config proxyClientMaxBodySize), so a larger PDF would arrive truncated.
export const DOKUMEN_MAX_BYTES = 9 * 1024 * 1024;
const GS_TIMEOUT_MS = 60_000;

export type DokumenStatusName = "TERBACA" | "SEBAGIAN" | "TIDAK_TERBACA" | "TERENKRIPSI" | "RUSAK" | "BELUM_DIPERIKSA";
export type Inspection = { status: DokumenStatusName; halaman: number | null; halamanTanpaTeks: number[] };

export function isPdf(bytes: Uint8Array): boolean {
  return bytes.length >= 5 && Buffer.from(bytes.subarray(0, 5)).toString("latin1") === "%PDF-";
}

/** Accepted file kinds. Everything but PDF is turned into a PDF for the check (dokumen-convert.ts). */
export type Jenis = "pdf" | "docx" | "doc" | "xlsx" | "xls" | "jpg" | "png";
export const MIME: Record<Jenis, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  doc: "application/msword",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
  jpg: "image/jpeg",
  png: "image/png",
};

const startsWith = (bytes: Uint8Array, magic: number[]) => magic.every((byte, index) => bytes[index] === byte);

/**
 * The kind from the bytes, with the name's extension choosing only between formats that share a container
 * (Word and Excel are both ZIP, or both OLE). Null for anything else, whatever it is called.
 */
export function detectJenis(bytes: Uint8Array, name: string): Jenis | null {
  if (isPdf(bytes)) return "pdf";
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "jpg";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  const ext = path.extname(name).slice(1).toLowerCase();
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]) && (ext === "docx" || ext === "xlsx")) return ext;
  if (startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]) && (ext === "doc" || ext === "xls")) return ext;
  return null;
}

export function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** A display name only: no directories, no control characters. The stored file is named by its hash. */
export function cleanName(name: string): string {
  const base = path.basename(name.replace(/\\/g, "/")).replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 200);
  return base || "dokumen.pdf";
}

/**
 * Status from one Ghostscript run. Ghostscript exits 0 even when it cannot open the file,
 * so its messages and the pages it wrote decide, not the exit code.
 */
export function classify(run: { textChars: number[]; log: string; unavailable: boolean }): Inspection {
  if (run.unavailable) return { status: "BELUM_DIPERIKSA", halaman: null, halamanTanpaTeks: [] };
  if (/requires a password/i.test(run.log)) return { status: "TERENKRIPSI", halaman: null, halamanTanpaTeks: [] };
  if (run.textChars.length === 0) return { status: "RUSAK", halaman: null, halamanTanpaTeks: [] };
  const empty = run.textChars.flatMap((chars, index) => (chars === 0 ? [index + 1] : []));
  const status = empty.length === 0 ? "TERBACA" : empty.length === run.textChars.length ? "TIDAK_TERBACA" : "SEBAGIAN";
  return { status, halaman: run.textChars.length, halamanTanpaTeks: empty };
}

/** Pages and how many text characters each holds. The text itself is counted and thrown away. */
export async function inspectPdf(file: string): Promise<Inspection> {
  return (await readPdf(file)).inspection;
}

/** The same check, keeping each page's text. Only the Haljol drafting reads it. */
export async function readPdf(file: string): Promise<{ inspection: Inspection; pages: string[] }> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "atlas-dokumen-"));
  try {
    const log = await new Promise<string | null>((resolve) => {
      execFile(
        "gs",
        ["-q", "-dSAFER", "-dBATCH", "-dNOPAUSE", "-sDEVICE=txtwrite", `-sOutputFile=${path.join(dir, "p%d.txt")}`, file],
        // An empty environment: the child sees no secrets of this process.
        { env: { PATH: "/usr/local/bin:/usr/bin:/bin", NODE_ENV: process.env.NODE_ENV }, timeout: GS_TIMEOUT_MS, maxBuffer: 1024 * 1024, encoding: "utf8" },
        (error, stdout, stderr) => {
          const code = (error as NodeJS.ErrnoException | null)?.code;
          // Not installed, or killed at the timeout: the file was not checked, which is not the same as broken.
          if (code === "ENOENT" || (error && (error as { killed?: boolean }).killed)) resolve(null);
          else resolve(`${stdout}\n${stderr}`);
        },
      );
    });
    if (log === null) return { inspection: classify({ textChars: [], log: "", unavailable: true }), pages: [] };
    const files = (await readdir(dir))
      .map((name) => /^p(\d+)\.txt$/.exec(name))
      .filter((match): match is RegExpExecArray => match !== null)
      .sort((a, b) => Number(a[1]) - Number(b[1]));
    const pages = await Promise.all(files.map((match) => readFile(path.join(dir, match[0]), "utf8")));
    const textChars = pages.map((page) => page.replace(/\s/g, "").length);
    return { inspection: classify({ textChars, log, unavailable: false }), pages };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** The file as received. A PDF keeps the name it always had, <hash>.pdf. */
export function dokumenPath(hash: string, jenis: Jenis = "pdf"): string {
  if (!/^[0-9a-f]{64}$/.test(hash)) throw new Error("invalid document hash");
  if (!(jenis in MIME)) throw new Error("invalid document kind");
  return path.join(DOKUMEN_DIR, `${hash}.${jenis}`);
}

/** The PDF made for reading: a Word, Excel or photo converted, or a scan with an OCR text layer. */
export function readablePath(hash: string): string {
  return dokumenPath(hash).replace(/\.pdf$/, ".baca.pdf");
}

/** The PDF to read or show: the readable copy when there is one, else the original PDF. */
export async function pdfPathFor(hash: string): Promise<string | null> {
  for (const file of [readablePath(hash), dokumenPath(hash)]) {
    if (await stat(file).then((info) => info.isFile(), () => false)) return file;
  }
  return null;
}

/** Owner-only file named by content. An existing file with this name already holds these bytes. */
export async function storeDokumen(hash: string, bytes: Uint8Array, jenis: Jenis = "pdf"): Promise<string> {
  await mkdir(DOKUMEN_DIR, { recursive: true, mode: 0o700 });
  const file = dokumenPath(hash, jenis);
  await writeFile(file, bytes, { mode: 0o600, flag: "wx" }).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "EEXIST") throw error;
  });
  return file;
}

export function readDokumen(hash: string, jenis: Jenis = "pdf"): Promise<Buffer | null> {
  return readFile(dokumenPath(hash, jenis)).catch(() => null);
}

const STATUS_TEXT: Record<DokumenStatusName, string> = {
  TERBACA: "Terbaca: semua halaman berisi teks.",
  SEBAGIAN: "Sebagian terbaca.",
  TIDAK_TERBACA: "Tidak ada teks yang terbaca (kemungkinan hasil pindaian atau kosong).",
  TERENKRIPSI: "Terkunci kata sandi; isi tidak dapat diperiksa.",
  RUSAK: "Rusak atau tidak lengkap; tidak dapat dibuka.",
  BELUM_DIPERIKSA: "Belum diperiksa: pemeriksa PDF tidak tersedia di server.",
};

/** One sentence for the operator page and for Hermes' reply, from the same facts. */
export function statusText(inspection: Pick<Inspection, "status" | "halamanTanpaTeks"> & { ocr?: boolean }): string {
  let text = STATUS_TEXT[inspection.status];
  if (inspection.status === "SEBAGIAN") text = `${text} Halaman tanpa teks: ${inspection.halamanTanpaTeks.join(", ")}.`;
  return inspection.ocr ? `${text} Teks dibaca dengan OCR; periksa ketepatannya terhadap berkas asli.` : text;
}

/** Documents a user may open: everyone else all of them; a Kodam operator their own uploads and those with drafts for their unit. */
export function dokumenScope(user: { id: string; role: string; kotamaopsId: string | null }): Prisma.DokumenWhereInput {
  if (seesAllKotamaops(user.role)) return {};
  return { OR: [{ pengunggahId: user.id }, { lapsits: { some: { kotamaopsId: user.kotamaopsId ?? "__none__" } } }] };
}

/** The stored original and its readable PDF. A file left behind by a failed unlink is only disk space: the row, the only way to reach it, is gone. */
export async function removeDokumenFiles(hash: string, jenis: string) {
  const kind = (jenis in MIME ? jenis : "pdf") as Jenis;
  for (const file of [dokumenPath(hash, kind), readablePath(hash)]) await rm(file, { force: true }).catch(() => undefined);
}

/**
 * Removes documents archived more than ARSIP_DAYS ago: the row (Lapsit made from it keep their data,
 * only losing the link) and then the stored file. Run when Dokumen masuk opens: no scheduler needed.
 */
export async function purgeArchivedDokumen(now = new Date()) {
  const cutoff = new Date(now.getTime() - ARSIP_DAYS * 86_400_000);
  const old = await opsDb().dokumen.findMany({ where: { archivedAt: { lt: cutoff } }, select: { id: true, sha256: true, jenis: true } });
  if (old.length === 0) return 0;
  let count = 0;
  for (const row of old) {
    // Conditional, so a document restored meanwhile keeps both its row and its file.
    const deleted = await opsDb().dokumen.deleteMany({ where: { id: row.id, archivedAt: { lt: cutoff } } });
    if (deleted.count === 0) continue;
    count += 1;
    await removeDokumenFiles(row.sha256, row.jenis);
  }
  if (count === 0) return 0;
  await writeAudit({ action: "dokumen_purge", result: "ok", detail: `${count} dokumen arsip > ${ARSIP_DAYS} hari` });
  return count;
}
