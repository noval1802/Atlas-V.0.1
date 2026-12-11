import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const dir = vi.hoisted(() => ({ out: "" }));
vi.mock("./dokumen", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./dokumen")>()),
  readablePath: (hash: string) => path.join(dir.out, `${hash}.baca.pdf`),
}));

import { readPdf } from "./dokumen";
import { prepareReadable } from "./dokumen-convert";

const has = (tool: string) => {
  try {
    execFileSync("which", [tool], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
};
const tools = ["gs", "convert", "img2pdf", "ocrmypdf", "tesseract", "soffice"].every(has);
const HASH = "e".repeat(64);
// Synthetic content only: never a real operational report.
const TEXT = "LAPORAN SINTETIS UJI OCR";

describe.skipIf(!tools)("prepareReadable with LibreOffice and OCR", () => {
  let work = "";
  beforeAll(async () => {
    work = await mkdtemp(path.join(os.tmpdir(), "atlas-convert-test-"));
    dir.out = work;
    const png = path.join(work, "foto.png");
    execFileSync("convert", ["-size", "1400x260", "xc:white", "-fill", "black", "-pointsize", "72", "-annotate", "+40+160", TEXT, png]);
    execFileSync("img2pdf", [png, "-o", path.join(work, "pindaian.pdf")]);
    await writeFile(path.join(work, "nota.txt"), `${TEXT}\nBaris kedua.\n`);
    execFileSync("soffice", [`-env:UserInstallation=file://${work}/profil`, "--headless", "--convert-to", "docx", "--outdir", work, path.join(work, "nota.txt")], {
      env: { ...process.env, HOME: work },
    });
  }, 120_000);
  afterAll(() => rm(work, { recursive: true, force: true }));

  const textOf = async () => (await readPdf(path.join(work, `${HASH}.baca.pdf`))).pages.join(" ").toUpperCase();

  it("reads a photo with OCR into a readable PDF", async () => {
    const { inspection, ocr } = await prepareReadable(path.join(work, "foto.png"), "png", HASH);
    expect(ocr).toBe(true);
    expect(inspection.status).toBe("TERBACA");
    expect(await textOf()).toContain("SINTETIS");
  }, 120_000);

  it("adds an OCR text layer to a scanned PDF and leaves the original alone", async () => {
    const scan = path.join(work, "pindaian.pdf");
    expect((await readPdf(scan)).inspection.status).toBe("TIDAK_TERBACA");
    const { inspection, ocr } = await prepareReadable(scan, "pdf", HASH);
    expect(ocr).toBe(true);
    expect(inspection.status).toBe("TERBACA");
    expect(await textOf()).toContain("SINTETIS");
    expect((await readPdf(scan)).inspection.status).toBe("TIDAK_TERBACA");
  }, 120_000);

  it("converts Word to PDF without OCR when it already holds text", async () => {
    const { inspection, ocr } = await prepareReadable(path.join(work, "nota.docx"), "docx", HASH);
    expect(ocr).toBe(false);
    expect(inspection.status).toBe("TERBACA");
    expect(await textOf()).toContain("SINTETIS");
  }, 120_000);

  it("calls a file LibreOffice cannot open broken, and makes no readable copy", async () => {
    const fake = path.join(work, "rusak.docx");
    await writeFile(fake, "PK\u0003\u0004 bukan dokumen");
    await rm(path.join(work, `${HASH}.baca.pdf`), { force: true });
    const { inspection } = await prepareReadable(fake, "docx", HASH);
    expect(inspection.halaman).toBeNull();
    expect(existsSync(path.join(work, `${HASH}.baca.pdf`))).toBe(false);
  }, 120_000);
});
