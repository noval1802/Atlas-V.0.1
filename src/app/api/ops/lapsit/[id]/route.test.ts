import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown> & { id: string; status: string; kotamaopsId: string | null };

const state = vi.hoisted(() => ({
  actor: null as { id: string; name: string; role: string; kotamaopsId: string | null } | null,
  rows: [] as Row[],
}));

vi.mock("@/lib/ops/current-user", () => ({ currentUser: async () => state.actor }));
vi.mock("@/lib/ops/audit", () => ({ requestIp: () => "", writeAudit: async () => undefined }));
vi.mock("@/lib/ops/db", () => {
  const units: Record<string, { id: string; code: string; name: string }> = {
    u1: { id: "u1", code: "XVII/CEN", name: "Kodam XVII/Cenderawasih" },
    u2: { id: "u2", code: "JAYA", name: "Kodam Jaya" },
  };
  const matches = (row: Row, where: Record<string, unknown>) => Object.entries(where).every(([key, value]) => row[key] === value);
  const db = {
    kotamaops: { findUnique: async ({ where }: { where: { id: string } }) => units[where.id] ?? null },
    lapsit: {
      findFirst: async ({ where }: { where: Record<string, unknown> }) => state.rows.find((row) => matches(row, where)) ?? null,
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        const hit = state.rows.filter((row) => matches(row, where));
        // Like Prisma, an undefined field means "leave unchanged".
        const defined = Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined));
        hit.forEach((row) => Object.assign(row, defined));
        return { count: hit.length };
      },
      deleteMany: async ({ where }: { where: Record<string, unknown> }) => {
        const before = state.rows.length;
        state.rows = state.rows.filter((row) => !matches(row, where));
        return { count: before - state.rows.length };
      },
    },
  };
  return { opsDb: () => db };
});

import { PATCH } from "./route";

const draft = (): Row => ({ id: "d1", status: "DRAF", kotamaopsId: "u1", clientKey: "wa-msg-123", tempat: "Ilaga?", sumber: "HERMES" });

function form(values: Record<string, string>) {
  const body = new FormData();
  for (const [key, value] of Object.entries(values)) body.set(key, value);
  return body;
}
const approve = (overrides: Record<string, string> = {}) =>
  form({
    aksi: "setujui",
    client_key: "d1-from-the-form",
    kotamaops: "u1",
    waktu_pembuatan: "2026-12-01T21:00",
    zona_pembuatan: "WIB",
    waktu_kejadian: "2026-12-01T14:30",
    zona_kejadian: "WIT",
    tempat: "Distrik Ilaga",
    jenis_kejadian: "Kontak Tembak",
    motif: "Separatisme",
    ...overrides,
  });
const patch = (body: FormData, id = "d1") =>
  PATCH(new Request(`http://atlas.local/api/ops/lapsit/${id}`, { method: "PATCH", body }), { params: Promise.resolve({ id }) });

beforeEach(() => {
  state.actor = { id: "op1", name: "Operator Satu", role: "OPERATOR_PUSDALOPS", kotamaopsId: null };
  state.rows = [draft()];
});

describe("PATCH /api/ops/lapsit/[id]", () => {
  it("approves with the operator's corrections and keeps the draft's own key", async () => {
    const response = await patch(approve());
    expect(response.status).toBe(200);
    expect(state.rows[0]).toMatchObject({
      status: "FINAL",
      tempat: "Distrik Ilaga",
      clientKey: "wa-msg-123",
      kotamaopsCode: "XVII/CEN",
      verifierId: "op1",
      verifierName: "Operator Satu",
      sumber: "HERMES",
    });
  });

  it("rejecting deletes the draft for good, without needing a valid form", async () => {
    const before = state.rows.length;
    const response = await patch(form({ aksi: "tolak" }));
    expect(response.status).toBe(200);
    expect(state.rows).toHaveLength(before - 1);
    expect(state.rows.some((row) => row.status === "DITOLAK")).toBe(false);
  });

  it("refuses a draft that was already handled", async () => {
    state.rows[0].status = "FINAL";
    expect((await patch(approve())).status).toBe(409);
    expect((await patch(form({ aksi: "tolak" }))).status).toBe(409);
  });

  it("leaves the draft as it was when the corrected form is invalid", async () => {
    const response = await patch(approve({ jenis_kejadian: "" }));
    expect(response.status).toBe(400);
    expect(state.rows[0]).toEqual(draft());
  });

  it("hides other units' drafts from a Kodam operator and keeps them to their own unit", async () => {
    state.actor = { id: "op2", name: "Op Jaya", role: "OPERATOR_KODAM", kotamaopsId: "u2" };
    expect((await patch(form({ aksi: "tolak" }))).status).toBe(404);
    state.rows = [{ ...draft(), kotamaopsId: "u2" }];
    expect((await patch(approve({ kotamaops: "u1" }))).status).toBe(403);
    expect((await patch(approve({ kotamaops: "u2" }))).status).toBe(200);
  });

  it("refuses unknown actions and roles without Lapsit access", async () => {
    expect((await patch(form({ aksi: "musnahkan" }))).status).toBe(400);
    state.actor = { id: "a1", name: "Analis", role: "ANALYST", kotamaopsId: null };
    expect((await patch(form({ aksi: "tolak" }))).status).toBe(403);
    expect(state.rows[0].status).toBe("DRAF");
  });

  describe("on a FINAL report in the Daftar", () => {
    const final = (): Row => ({ ...draft(), status: "FINAL", verifierId: "v0", verifierName: "Verifikator Awal" });
    beforeEach(() => {
      state.rows = [final()];
    });

    it("saves an edit, keeping its status, key and original verifier", async () => {
      expect((await patch(approve({ aksi: "ubah", tempat: "Distrik Sinak" }))).status).toBe(200);
      expect(state.rows[0]).toMatchObject({ status: "FINAL", tempat: "Distrik Sinak", clientKey: "wa-msg-123", verifierId: "v0", verifierName: "Verifikator Awal" });
    });

    it("leaves the report unchanged when the edited form is invalid", async () => {
      expect((await patch(approve({ aksi: "ubah", tempat: "" }))).status).toBe(400);
      expect(state.rows[0]).toEqual(final());
    });

    it("archives, then restores, a report", async () => {
      expect((await patch(form({ aksi: "arsip" }))).status).toBe(200);
      expect(state.rows[0]).toMatchObject({ status: "ARSIP", archivedByName: "Operator Satu" });
      expect(state.rows[0].archivedAt).toBeInstanceOf(Date);
      // An archived report cannot be edited or archived again.
      expect((await patch(approve({ aksi: "ubah" }))).status).toBe(409);
      expect((await patch(form({ aksi: "arsip" }))).status).toBe(409);
      expect((await patch(form({ aksi: "pulihkan" }))).status).toBe(200);
      expect(state.rows[0]).toMatchObject({ status: "FINAL", archivedAt: null, archivedByName: "" });
    });

    it("deletes a report for good only from the archive", async () => {
      expect((await patch(form({ aksi: "hapus" }))).status).toBe(409);
      expect(state.rows).toHaveLength(1);
      expect((await patch(form({ aksi: "arsip" }))).status).toBe(200);
      expect((await patch(form({ aksi: "hapus" }))).status).toBe(200);
      expect(state.rows).toHaveLength(0);
      expect((await patch(form({ aksi: "hapus" }))).status).toBe(404);
    });

    it("does not let edit, archive, restore or delete act on drafts or move them into the Daftar", async () => {
      state.rows = [draft()];
      for (const aksi of ["ubah", "arsip", "pulihkan", "hapus"]) {
        expect((await patch(approve({ aksi }))).status).toBe(409);
      }
      expect(state.rows[0]).toEqual(draft());
    });

    it("keeps a Kodam operator to their own unit's reports", async () => {
      state.actor = { id: "op2", name: "Op Jaya", role: "OPERATOR_KODAM", kotamaopsId: "u2" };
      expect((await patch(form({ aksi: "arsip" }))).status).toBe(404);
      expect(state.rows[0].status).toBe("FINAL");
    });
  });
});
