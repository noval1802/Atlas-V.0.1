import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  actor: null as { id: string; name: string; role: string; kotamaopsId: string | null } | null,
  audits: [] as string[],
  file: Buffer.from("%PDF-1.4 sintetis") as Buffer | null,
  archived: {} as Record<string, Date | null>,
  readable: null as string | null,
  removed: [] as string[],
  read: [] as string[],
}));

vi.mock("@/lib/ops/current-user", () => ({ currentUser: async () => state.actor }));
vi.mock("@/lib/ops/audit", () => ({ requestIp: () => "", writeAudit: async (entry: { action: string }) => void state.audits.push(entry.action) }));
vi.mock("@/lib/ops/dokumen", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ops/dokumen")>()),
  readDokumen: async (_hash: string, jenis: string) => {
    state.read.push(jenis);
    return state.file;
  },
  pdfPathFor: async () => state.readable,
  removeDokumenFiles: async (hash: string, jenis: string) => void state.removed.push(`${hash}:${jenis}`),
}));
vi.mock("@/lib/ops/db", () => {
  const rows = [
    { id: "d1", sha256: "a".repeat(64), namaAsli: "nota sintetis.pdf", pengunggahId: "kodam1", draftUnits: [] as string[] },
    { id: "d2", sha256: "b".repeat(64), namaAsli: "lain.pdf", pengunggahId: "hermes", draftUnits: ["u2"] },
    { id: "d3", sha256: "c".repeat(64), namaAsli: "haljol.pdf", pengunggahId: "hermes", draftUnits: ["u1"] },
    { id: "d4", sha256: "d".repeat(64), namaAsli: "rekap minggu.xlsx", jenis: "xlsx", pengunggahId: "kodam1", draftUnits: [] as string[] },
  ];
  type Where = { id: string; OR?: [{ pengunggahId: string }, { lapsits: { some: { kotamaopsId: string } } }] };
  const db = {
    dokumen: {
      findFirst: async ({ where }: { where: Where }) =>
        rows.find(
          (row) =>
            row.id === where.id &&
            (!where.OR || row.pengunggahId === where.OR[0].pengunggahId || row.draftUnits.includes(where.OR[1].lapsits.some.kotamaopsId)),
        ) ?? null,
      updateMany: async ({ where, data }: { where: { id: string; archivedAt: null | { not: null } }; data: { archivedAt: Date | null } }) => {
        const isArchived = state.archived[where.id] != null;
        if (isArchived !== (where.archivedAt !== null)) return { count: 0 };
        state.archived[where.id] = data.archivedAt;
        return { count: 1 };
      },
      deleteMany: async ({ where }: { where: { id: string; archivedAt: { not: null } } }) => {
        if (state.archived[where.id] == null) return { count: 0 };
        delete state.archived[where.id];
        return { count: 1 };
      },
    },
  };
  return { opsDb: () => db };
});

import { GET, PATCH } from "./route";

const get = (id: string) => GET(new Request(`http://atlas.local/api/ops/dokumen/${id}`), { params: Promise.resolve({ id }) });

function patch(id: string, aksi: string) {
  const body = new FormData();
  body.set("aksi", aksi);
  return PATCH(new Request(`http://atlas.local/api/ops/dokumen/${id}`, { method: "PATCH", body }), { params: Promise.resolve({ id }) });
}

beforeEach(() => {
  state.archived = {};
  state.actor = { id: "op1", name: "Operator", role: "OPERATOR_PUSDALOPS", kotamaopsId: null };
  state.audits = [];
  state.file = Buffer.from("%PDF-1.4 sintetis");
  state.readable = null;
  state.removed = [];
  state.read = [];
});

describe("GET /api/ops/dokumen/[id]", () => {
  it("sends the file as a download and records it", async () => {
    const res = await get("d1");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toContain("attachment");
    expect(res.headers.get("content-disposition")).toContain("filename*=UTF-8''nota%20sintetis.pdf");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(Buffer.from(await res.arrayBuffer()).toString()).toBe("%PDF-1.4 sintetis");
    expect(state.audits).toEqual(["dokumen_unduh"]);
  });

  it("sends a Word/Excel/photo as received, and the PDF made of it on ?format=pdf", async () => {
    const original = await get("d4");
    expect(original.headers.get("content-type")).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(original.headers.get("content-disposition")).toContain("filename*=UTF-8''rekap%20minggu.xlsx");
    expect(state.read).toEqual(["xlsx"]);

    const dir = await mkdtemp(path.join(os.tmpdir(), "atlas-test-"));
    state.readable = path.join(dir, "baca.pdf");
    await writeFile(state.readable, "%PDF-1.4 hasil konversi");
    const res = await GET(new Request("http://atlas.local/api/ops/dokumen/d4?format=pdf"), { params: Promise.resolve({ id: "d4" }) });
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toContain("filename*=UTF-8''rekap%20minggu.pdf");
    expect(Buffer.from(await res.arrayBuffer()).toString()).toBe("%PDF-1.4 hasil konversi");
    await rm(dir, { recursive: true, force: true });

    state.readable = null;
    const missing = await GET(new Request("http://atlas.local/api/ops/dokumen/d4?format=pdf"), { params: Promise.resolve({ id: "d4" }) });
    expect(missing.status).toBe(404);
  });

  it("keeps a Kodam operator to their own uploads and documents drafted for their unit", async () => {
    state.actor = { id: "kodam1", name: "Op Kodam", role: "OPERATOR_KODAM", kotamaopsId: "u1" };
    expect((await get("d1")).status).toBe(200);
    expect((await get("d2")).status).toBe(404);
    // A Haljol another account handed in, with a draft for this operator's unit, opens.
    expect((await get("d3")).status).toBe(200);
  });

  it("answers 404 when the stored file is gone, without an audit row", async () => {
    state.file = null;
    expect((await get("d1")).status).toBe(404);
    expect(state.audits).toEqual([]);
  });

  it("refuses anonymous callers and roles without Lapsit access", async () => {
    state.actor = null;
    expect((await get("d1")).status).toBe(401);
    state.actor = { id: "a1", name: "Analis", role: "ANALYST", kotamaopsId: null };
    expect((await get("d1")).status).toBe(403);
  });

  describe("PATCH (hapus / pulihkan)", () => {
    it("archives a document once, then restores it, recording both", async () => {
      expect((await patch("d1", "arsip")).status).toBe(200);
      expect(state.archived.d1).toBeInstanceOf(Date);
      expect((await patch("d1", "arsip")).status).toBe(409);
      expect((await patch("d1", "pulihkan")).status).toBe(200);
      expect(state.archived.d1).toBeNull();
      expect((await patch("d1", "pulihkan")).status).toBe(409);
      expect(state.audits).toEqual(["dokumen_arsip", "dokumen_pulihkan"]);
    });

    it("deletes a document and its files for good only from the archive", async () => {
      expect((await patch("d4", "hapus")).status).toBe(409);
      expect(state.removed).toEqual([]);
      expect((await patch("d4", "arsip")).status).toBe(200);
      expect((await patch("d4", "hapus")).status).toBe(200);
      expect(state.removed).toEqual(["d".repeat(64) + ":xlsx"]);
      expect(state.audits).toEqual(["dokumen_arsip", "dokumen_hapus"]);
    });

    it("keeps a Kodam operator to documents in their scope, and refuses unknown actions and roles", async () => {
      state.actor = { id: "kodam1", name: "Op", role: "OPERATOR_KODAM", kotamaopsId: "u1" };
      expect((await patch("d2", "arsip")).status).toBe(404);
      expect((await patch("d1", "musnahkan")).status).toBe(400);
      state.actor = { id: "a1", name: "Analis", role: "ANALYST", kotamaopsId: null };
      expect((await patch("d1", "arsip")).status).toBe(403);
      expect(state.archived).toEqual({});
    });
  });
});
