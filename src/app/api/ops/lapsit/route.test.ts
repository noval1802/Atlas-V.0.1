import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  actor: null as { id: string; name: string; role: string; kotamaopsId: string | null } | null,
  rows: [] as Record<string, unknown>[],
}));

vi.mock("@/lib/ops/current-user", () => ({ currentUser: async () => state.actor }));
vi.mock("@/lib/ops/audit", () => ({ requestIp: () => "", writeAudit: async () => undefined }));
vi.mock("@/lib/ops/db", () => {
  const units: Record<string, { id: string; code: string; name: string }> = {
    u1: { id: "u1", code: "XVII/CEN", name: "Kodam XVII/Cenderawasih" },
    u2: { id: "u2", code: "JAYA", name: "Kodam Jaya" },
  };
  const db = {
    kotamaops: { findUnique: async ({ where }: { where: { id: string } }) => units[where.id] ?? null },
    lapsit: {
      findUnique: async ({ where }: { where: { clientKey: string } }) => state.rows.find((row) => row.clientKey === where.clientKey) ?? null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: `l${state.rows.length + 1}`, ...data };
        state.rows.push(row);
        return row;
      },
    },
  };
  return { opsDb: () => db };
});

import { POST } from "./route";

function form(overrides: Record<string, string> = {}) {
  const body = new FormData();
  const fields = {
    client_key: "0b6f3c1e-1111-4222-8333-944455556666",
    kotamaops: "u1",
    waktu_pembuatan: "2026-12-01T21:00",
    zona_pembuatan: "WIB",
    waktu_kejadian: "2026-12-01T14:30",
    zona_kejadian: "WIT",
    tempat: "Ilaga",
    jenis_kejadian: "Kontak Tembak",
    motif: "Separatisme",
    ...overrides,
  };
  for (const [key, value] of Object.entries(fields)) body.set(key, value);
  return body;
}
const post = (body: FormData) => POST(new Request("http://atlas.local/api/ops/lapsit", { method: "POST", body }));

beforeEach(() => {
  state.actor = { id: "op1", name: "Operator Satu", role: "OPERATOR_PUSDALOPS", kotamaopsId: null };
  state.rows = [];
});

describe("POST /api/ops/lapsit", () => {
  it("saves one row with the unit and reporter copied in", async () => {
    const response = await post(form());
    expect(response.status).toBe(201);
    expect(state.rows).toHaveLength(1);
    expect(state.rows[0]).toMatchObject({ kotamaopsId: "u1", kotamaopsCode: "XVII/CEN", reporterId: "op1", reporterName: "Operator Satu" });
  });

  it("does not save the same form twice", async () => {
    const first = await (await post(form())).json();
    const second = await post(form());
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual({ id: first.id, duplicate: true });
    expect(state.rows).toHaveLength(1);
  });

  it("keeps a Kodam operator to their own unit", async () => {
    state.actor = { id: "op2", name: "Op Kodam", role: "OPERATOR_KODAM", kotamaopsId: "u2" };
    expect((await post(form({ kotamaops: "u1" }))).status).toBe(403);
    expect((await post(form({ kotamaops: "u2" }))).status).toBe(201);
  });

  it("refuses roles that cannot open Lapsit, and anonymous requests", async () => {
    state.actor = { id: "a1", name: "Analis", role: "ANALYST", kotamaopsId: null };
    expect((await post(form())).status).toBe(403);
    state.actor = null;
    expect((await post(form())).status).toBe(401);
    expect(state.rows).toHaveLength(0);
  });

  it("answers 400 for an invalid form", async () => {
    const response = await post(form({ tempat: "" }));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Tempat wajib diisi." });
  });
});
