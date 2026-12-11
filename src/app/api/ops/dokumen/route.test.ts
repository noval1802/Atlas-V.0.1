import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  actor: null as { id: string; name: string; role: string; kotamaopsId: string | null } | null,
  rows: [] as Record<string, unknown>[],
  stored: [] as string[],
  audits: [] as string[],
  inspection: { status: "TERBACA", halaman: 2, halamanTanpaTeks: [] as number[] },
  ocr: false,
  prepared: [] as string[],
  extractions: [] as string[],
}));

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (task: () => unknown) => void task(),
}));
vi.mock("@/lib/ops/haljol", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ops/haljol")>()),
  runHaljolExtraction: async (id: string) => void state.extractions.push(id),
}));

vi.mock("@/lib/ops/current-user", () => ({ currentUser: async () => state.actor }));
vi.mock("@/lib/ops/audit", () => ({ requestIp: () => "", writeAudit: async (entry: { action: string }) => void state.audits.push(entry.action) }));
vi.mock("@/lib/ops/dokumen", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ops/dokumen")>()),
  storeDokumen: async (hash: string, _bytes: Uint8Array, jenis = "pdf") => {
    state.stored.push(hash);
    return `/tmp/${hash}.${jenis}`;
  },
}));
vi.mock("@/lib/ops/dokumen-convert", () => ({
  prepareReadable: async (_file: string, jenis: string) => {
    state.prepared.push(jenis);
    return { inspection: state.inspection, ocr: state.ocr };
  },
}));
vi.mock("@/lib/ops/db", () => {
  const pick = (row: Record<string, unknown>) => ({
    id: row.id,
    status: row.status,
    halaman: row.halaman,
    halamanTanpaTeks: row.halamanTanpaTeks,
    ukuran: row.ukuran,
    ekstraksi: row.ekstraksi,
    ekstraksiInfo: row.ekstraksiInfo,
    jenis: row.jenis,
    ocr: row.ocr,
  });
  const db = {
    dokumen: {
      findUnique: async ({ where }: { where: { sha256: string } }) => {
        const row = state.rows.find((r) => r.sha256 === where.sha256);
        return row ? pick(row) : null;
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: `d${state.rows.length + 1}`, ...data };
        state.rows.push(row);
        return pick(row);
      },
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        // archivedAt is only ever asked as null / { not: null }.
        const row = state.rows.find((r) =>
          Object.entries(where).every(([key, value]) => (key === "archivedAt" ? (value === null) === (r.archivedAt == null) : r[key] === value)),
        );
        if (row) Object.assign(row, data);
        return { count: row ? 1 : 0 };
      },
    },
  };
  return { opsDb: () => db };
});

import { POST } from "./route";

const pdf = (text = "%PDF-1.4 sintetis", name = "nota-sintetis.pdf") => new File([text], name, { type: "application/pdf" });
function post(file: File | null, kanal = "WHATSAPP") {
  const body = new FormData();
  if (file) body.set("berkas", file);
  body.set("kanal", kanal);
  return POST(new Request("http://atlas.local/api/ops/dokumen", { method: "POST", body }));
}

beforeEach(() => {
  state.actor = { id: "h1", name: "Hermes", role: "OPERATOR_PUSDALOPS", kotamaopsId: null };
  state.rows = [];
  state.stored = [];
  state.audits = [];
  state.inspection = { status: "TERBACA", halaman: 2, halamanTanpaTeks: [] };
  state.ocr = false;
  state.prepared = [];
  state.extractions = [];
});

describe("POST /api/ops/dokumen", () => {
  it("stores a PDF once and reports what the check found", async () => {
    const res = await post(pdf());
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body).toMatchObject({ id: "d1", status: "TERBACA", halaman: 2, nama: "nota-sintetis.pdf" });
    expect(body.keterangan).toContain("Terbaca");
    expect(state.rows[0]).toMatchObject({ kanal: "WHATSAPP", pengunggahId: "h1", namaAsli: "nota-sintetis.pdf" });
    expect(state.audits).toEqual(["dokumen_terima"]);
  });

  it("answers a second copy with the first, without storing it again", async () => {
    await post(pdf());
    const res = await post(pdf("%PDF-1.4 sintetis", "salinan-lain.pdf"));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id: "d1", duplicate: true, nama: "salinan-lain.pdf" });
    expect(state.rows).toHaveLength(1);
    expect(state.stored).toHaveLength(1);
    expect(state.audits).toEqual(["dokumen_terima", "dokumen_duplikat"]);
  });

  it("refuses a file that is not a PDF, whatever its name says", async () => {
    const res = await post(pdf("bukan pdf", "palsu.pdf"));
    expect(res.status).toBe(415);
    expect(state.rows).toHaveLength(0);
    expect(state.stored).toHaveLength(0);
  });

  it("keeps a broken or locked PDF so the operator sees it", async () => {
    state.inspection = { status: "TERENKRIPSI", halaman: null as unknown as number, halamanTanpaTeks: [] };
    const res = await post(pdf());
    expect(res.status).toBe(201);
    expect((await res.json()).keterangan).toContain("kata sandi");
  });

  it("answers 400 when no file was sent", async () => {
    expect((await post(null)).status).toBe(400);
  });

  it("refuses anonymous callers and roles without Lapsit access", async () => {
    state.actor = null;
    expect((await post(pdf())).status).toBe(401);
    state.actor = { id: "a1", name: "Analis", role: "ANALYST", kotamaopsId: null };
    expect((await post(pdf())).status).toBe(403);
    expect(state.rows).toHaveLength(0);
  });

  it("starts drafting a readable Haljol after answering, and leaves other documents alone", async () => {
    const res = await post(pdf("%PDF-1.4 haljol sintetis", "LAPORAN_HALJOL_SINTETIS.pdf"), "WEB");
    expect(await res.json()).toMatchObject({ ekstraksi: "MENUNGGU" });
    expect(state.extractions).toEqual(["d1"]);
    await post(pdf("%PDF-1.4 lain", "nota.pdf"), "WEB");
    expect(state.rows[1].ekstraksi).toBe("TIDAK");
    expect(state.extractions).toEqual(["d1"]);
  });

  it("does not draft a Haljol without readable text, and says why", async () => {
    state.inspection = { status: "TIDAK_TERBACA", halaman: 1, halamanTanpaTeks: [1] };
    const body = await (await post(pdf("%PDF-1.4 pindaian", "HALJOL_PINDAIAN.pdf"))).json();
    expect(body).toMatchObject({ ekstraksi: "GAGAL" });
    expect(body.ekstraksiInfo).toContain("Tidak ada teks");
    expect(state.extractions).toEqual([]);
  });

  it("retries drafting when a failed Haljol is sent again, but not one already done", async () => {
    await post(pdf("%PDF-1.4 haljol", "HALJOL.pdf"), "WEB");
    state.rows[0].ekstraksi = "GAGAL";
    expect(await (await post(pdf("%PDF-1.4 haljol", "HALJOL.pdf"), "WEB")).json()).toMatchObject({ duplicate: true, ekstraksi: "MENUNGGU" });
    state.rows[0].ekstraksi = "SELESAI";
    await post(pdf("%PDF-1.4 haljol", "HALJOL.pdf"), "WEB");
    expect(state.extractions).toEqual(["d1", "d1"]);
  });

  it("hands a WhatsApp Haljol to the agent team too", async () => {
    const body = await (await post(pdf("%PDF-1.4 haljol wa", "HALJOL_WA.pdf"))).json();
    expect(body).toMatchObject({ ekstraksi: "MENUNGGU", ekstraksiInfo: "Menunggu tim agen Hermes menyusun draf." });
    expect(state.extractions).toEqual(["d1"]);
  });

  it("brings a deleted document back from the archive when it is sent again", async () => {
    await post(pdf());
    Object.assign(state.rows[0], { archivedAt: new Date(), archivedByName: "Operator" });
    const body = await (await post(pdf())).json();
    expect(body.duplicate).toBe(true);
    expect(state.rows[0]).toMatchObject({ archivedAt: null, archivedByName: "" });
  });

  it("records web uploads as WEB", async () => {
    await post(pdf(), "apa saja");
    expect(state.rows[0].kanal).toBe("WEB");
  });
  it("accepts Word, Excel and photos by their bytes, and has each made readable", async () => {
    const zip = "PK\u0003\u0004 sintetis";
    const ole = "\u00d0\u00cf\u0011\u00e0\u00a1\u00b1\u001a\u00e1 sintetis";
    const bytes = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));
    const files = [
      new File([bytes(zip)], "nota.docx"),
      new File([bytes(zip + "x")], "tabel.XLSX"),
      new File([bytes(ole)], "lama.doc"),
      new File([bytes("\u00ff\u00d8\u00ff foto")], "img_0123456789ab.jpg"),
      new File([bytes("\u0089PNG\r\n\u001a\n foto")], "layar.png"),
    ];
    for (const file of files) expect((await post(file)).status).toBe(201);
    expect(state.rows.map((row) => row.jenis)).toEqual(["docx", "xlsx", "doc", "jpg", "png"]);
    expect(state.prepared).toEqual(["docx", "xlsx", "doc", "jpg", "png"]);
  });

  it("refuses a ZIP or OLE file whose name is not Word or Excel", async () => {
    const zip = Uint8Array.from("PK\u0003\u0004 sintetis", (c) => c.charCodeAt(0));
    expect((await post(new File([zip], "arsip.zip"))).status).toBe(415);
    expect((await post(new File([zip], "nota.pdf"))).status).toBe(415);
    expect(state.rows).toHaveLength(0);
  });

  it("says when the text came from OCR", async () => {
    state.inspection = { status: "TERBACA", halaman: 1, halamanTanpaTeks: [] };
    state.ocr = true;
    const body = await (await post(pdf("%PDF-1.4 pindaian", "scan.pdf"))).json();
    expect(state.rows[0].ocr).toBe(true);
    expect(body.keterangan).toMatch(/OCR/);
  });
});
