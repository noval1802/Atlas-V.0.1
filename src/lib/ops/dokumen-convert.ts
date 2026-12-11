import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { copyFile, mkdtemp, rename, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { type Inspection, type Jenis, readablePath, readPdf } from "./dokumen";

// Both run while the sender waits: bin/atlas gives the upload 120 s and Hermes' terminal 180 s.
// shortcut: OCR runs inline within OCR_TIMEOUT_MS; move it to after() if long scans time out.
const OFFICE_TIMEOUT_MS = 40_000;
const OCR_TIMEOUT_MS = 75_000;
const OCR_LANGUAGES = "ind+eng";

type Run = { ok: boolean; missing: boolean };

/** One local tool, with an empty environment (no secrets of this process) and a private HOME. */
function run(command: string, args: string[], home: string, timeout: number): Promise<Run> {
  return new Promise((resolve) => {
    execFile(
      command,
      args,
      { env: { PATH: "/usr/local/bin:/usr/bin:/bin", HOME: home, LANG: "C.UTF-8", NODE_ENV: process.env.NODE_ENV }, timeout, maxBuffer: 4 * 1024 * 1024 },
      (error) => resolve({ ok: !error, missing: (error as NodeJS.ErrnoException | null)?.code === "ENOENT" }),
    );
  });
}

const NOT_CHECKED: Inspection = { status: "BELUM_DIPERIKSA", halaman: null, halamanTanpaTeks: [] };
const BROKEN: Inspection = { status: "RUSAK", halaman: null, halamanTanpaTeks: [] };
const NEEDS_OCR = new Set(["TIDAK_TERBACA", "SEBAGIAN"]);

/**
 * Makes `original` readable and says how readable it is. Word and Excel go through LibreOffice, photos and
 * pages without text through OCR (ocrmypdf + Tesseract), all on this machine. Any PDF made is stored at
 * readablePath(hash); the original is never changed. A missing tool leaves the file unchecked, not broken.
 */
export async function prepareReadable(
  original: string,
  jenis: Jenis,
  hash: string,
): Promise<{ inspection: Inspection; ocr: boolean }> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "atlas-baca-"));
  try {
    let pdf = original;
    let ocr = false;
    if (jenis === "jpg" || jenis === "png") {
      const out = path.join(dir, "foto.pdf");
      const done = await run(
        "ocrmypdf",
        ["-q", "-l", OCR_LANGUAGES, "--image-dpi", "300", "--output-type", "pdf", original, out],
        dir,
        OCR_TIMEOUT_MS,
      );
      if (!done.ok) return { inspection: done.missing ? NOT_CHECKED : BROKEN, ocr: false };
      pdf = out;
      ocr = true;
    } else if (jenis !== "pdf") {
      // LibreOffice names its output after the input, so the input gets a plain name in the private dir.
      const input = path.join(dir, `berkas.${jenis}`);
      await copyFile(original, input);
      const done = await run(
        "soffice",
        [`-env:UserInstallation=file://${dir}/profil`, "--headless", "--norestore", "--convert-to", "pdf", "--outdir", dir, input],
        dir,
        OFFICE_TIMEOUT_MS,
      );
      if (!done.ok) return { inspection: done.missing ? NOT_CHECKED : BROKEN, ocr: false };
      pdf = path.join(dir, "berkas.pdf");
      // LibreOffice exits 0 even when it could not open the file; it just writes nothing.
      if (!existsSync(pdf)) return { inspection: BROKEN, ocr: false };
    }

    let { inspection } = await readPdf(pdf);
    if (!ocr && NEEDS_OCR.has(inspection.status)) {
      const out = path.join(dir, "ocr.pdf");
      // --skip-text: pages that already hold text are kept as they are; only the others are read.
      const done = await run("ocrmypdf", ["-q", "-l", OCR_LANGUAGES, "--skip-text", "--output-type", "pdf", pdf, out], dir, OCR_TIMEOUT_MS);
      if (done.ok) {
        const after = (await readPdf(out)).inspection;
        if (after.halaman !== null) {
          inspection = after;
          pdf = out;
          ocr = true;
        }
      }
    }
    if (pdf !== original) await rename(pdf, readablePath(hash)).catch(() => copyFile(pdf, readablePath(hash)));
    return { inspection, ocr };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
