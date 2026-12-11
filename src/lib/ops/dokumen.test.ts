import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { classify, cleanName, dokumenPath, inspectPdf, isPdf, sha256, statusText } from "./dokumen";

describe("classify", () => {
  it("reads every page with text as TERBACA", () => {
    expect(classify({ textChars: [70, 40], log: "", unavailable: false })).toEqual({ status: "TERBACA", halaman: 2, halamanTanpaTeks: [] });
  });
  it("lists the pages without text", () => {
    expect(classify({ textChars: [70, 0, 12, 0], log: "", unavailable: false })).toEqual({ status: "SEBAGIAN", halaman: 4, halamanTanpaTeks: [2, 4] });
  });
  it("calls a file with no text on any page TIDAK_TERBACA, not broken", () => {
    expect(classify({ textChars: [0], log: "", unavailable: false }).status).toBe("TIDAK_TERBACA");
  });
  it("trusts Ghostscript's password message over its exit code", () => {
    expect(classify({ textChars: [], log: "**** This file requires a password for access.", unavailable: false }).status).toBe("TERENKRIPSI");
  });
  it("calls a file that yields no pages RUSAK", () => {
    expect(classify({ textChars: [], log: "Catalog dictionary not located in file", unavailable: false }).status).toBe("RUSAK");
  });
  it("says so when the checker could not run", () => {
    expect(classify({ textChars: [], log: "", unavailable: true }).status).toBe("BELUM_DIPERIKSA");
  });
});

describe("helpers", () => {
  it("knows a PDF by its first bytes, not its name", () => {
    expect(isPdf(new TextEncoder().encode("%PDF-1.7\n"))).toBe(true);
    expect(isPdf(new TextEncoder().encode("bukan pdf"))).toBe(false);
  });
  it("hashes content", () => {
    expect(sha256(new TextEncoder().encode("abc"))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
  it("keeps only a file name", () => {
    expect(cleanName("../../etc/passwd")).toBe("passwd");
    expect(cleanName("C:\\Users\\x\\nota.pdf")).toBe("nota.pdf");
    expect(cleanName("a\u0000b.pdf")).toBe("ab.pdf");
    expect(cleanName("")).toBe("dokumen.pdf");
  });
  it("never builds a path from anything but a hash", () => {
    expect(() => dokumenPath("../x")).toThrow();
    expect(dokumenPath("a".repeat(64)).endsWith(`${"a".repeat(64)}.pdf`)).toBe(true);
  });
  it("names the pages without text", () => {
    expect(statusText({ status: "SEBAGIAN", halamanTanpaTeks: [3] })).toContain("Halaman tanpa teks: 3.");
  });
});

// Real Ghostscript on synthetic PDFs made here, so no fixture holds real content.
const hasGs = (() => {
  try {
    execFileSync("gs", ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

describe.skipIf(!hasGs)("inspectPdf with Ghostscript", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "dokumen-test-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const make = (name: string, postscript: string, extra: string[] = []) => {
    const ps = path.join(dir, `${name}.ps`);
    const pdf = path.join(dir, `${name}.pdf`);
    writeFileSync(ps, postscript);
    execFileSync("gs", ["-q", "-dNOPAUSE", "-dBATCH", "-sDEVICE=pdfwrite", ...extra, `-sOutputFile=${pdf}`, ps]);
    return pdf;
  };
  const text = `%!PS
/Helvetica findfont 14 scalefont setfont
72 720 moveto (NOTA DINAS SINTETIS 001) show showpage
72 720 moveto (Halaman dua sintetis) show showpage
showpage
`;

  it("counts pages and finds the blank one", async () => {
    expect(await inspectPdf(make("valid", text))).toEqual({ status: "SEBAGIAN", halaman: 3, halamanTanpaTeks: [3] });
  });
  it("finds a password-locked file", async () => {
    expect((await inspectPdf(make("locked", text, ["-sOwnerPassword=o", "-sUserPassword=u"]))).status).toBe("TERENKRIPSI");
  });
  it("finds a truncated file", async () => {
    const whole = make("whole", text);
    const cut = path.join(dir, "cut.pdf");
    writeFileSync(cut, execFileSync("head", ["-c", "600", whole]));
    expect((await inspectPdf(cut)).status).toBe("RUSAK");
  });
});
