import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  actor: { id: "hermes", name: "Hermes", role: "ADMIN", kotamaopsId: null } as { id: string; name: string; role: string; kotamaopsId: string | null } | null,
  text: "--- Halaman 1 ---\nHALJOL SINTETIS" as string | null,
  created: [] as Record<string, unknown>[],
  doc: {} as Record<string, unknown>,
  info: "",
}));

vi.mock("@/lib/ops/current-user", () => ({ currentUser: async () => state.actor }));
vi.mock("@/lib/ops/audit", () => ({ requestIp: () => "", writeAudit: async () => undefined }));
vi.mock("@/lib/ops/haljol", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ops/haljol")>()),
  dokumenText: async () => state.text,
}));
vi.mock("@/lib/ops/db", () => {
  const db = {
    dokumen: {
      findFirst: async ({ where }: { where: { id: string } }) =>
        where.id === "d1" ? { id: "d1", sha256: "ab".repeat(32), namaAsli: "haljol.pdf", ekstraksi: "MENUNGGU", ekstraksiInfo: state.info, createdAt: new Date("2026-12-08T10:00:00Z") } : null,
      update: async ({ data }: { data: Record<string, unknown> }) => void Object.assign(state.doc, data),
    },
    kotamaops: { findMany: async () => [{ id: "u1", code: "XVII/CEN", name: "Kodam XVII/Cenderawasih" }] },
    lapsit: {
      createMany: async ({ data }: { data: Record<string, unknown>[] }) => {
        state.created.push(...data);
        return { count: data.length };
      },
    },
  };
  return { opsDb: () => db };
});

import { GET, POST } from "./route";

const params = (id = "d1") => ({ params: Promise.resolve({ id }) });
const post = (body: string) => POST(new Request("http://x/api/ops/dokumen/d1/draf", { method: "POST", body }), params());

beforeEach(() => {
  state.info = "";
  state.created = [];
  state.doc = {};
  state.text = "--- Halaman 1 ---\nHALJOL SINTETIS";
});

describe("GET /api/ops/dokumen/[id]/draf", () => {
  it("gives the agent the official choices and the text", async () => {
    const body = await (await GET(new Request("http://x"), params())).json();
    expect(body.teks).toContain("HALJOL SINTETIS");
    expect(body.pilihan).toContain("XVII/CEN = Kodam XVII/Cenderawasih");
  });

  it("answers 404 for an unknown document and 422 when there is no text", async () => {
    expect((await GET(new Request("http://x"), params("nope"))).status).toBe(404);
    state.text = null;
    expect((await GET(new Request("http://x"), params())).status).toBe(422);
  });
});

describe("POST /api/ops/dokumen/[id]/draf", () => {
  it("stores the agent's incidents as checked DRAF rows and closes the document", async () => {
    const res = await post(
      JSON.stringify({
        waktuLaporan: "2026-12-08T18:00",
        zonaLaporan: "WIT",
        kejadian: [{ kotamaops: "XVII/CEN", waktuKejadian: "2026-12-08T19:15", zonaKejadian: "WIT", tempat: "Kampung Sintetis", jenisKejadian: "Bukan Jenis", motif: "Belum diketahui", kronologis: "Pukul 19.15 kontak." }],
      }),
    );
    const body = await res.json();
    expect(body.dibuat).toBe(1);
    expect(state.created[0]).toMatchObject({ status: "DRAF", kotamaopsId: "u1", jenisKejadian: "", kronologis: "Pukul 19.15 kontak.", reporterName: "Hermes (agen)" });
    expect(body.draf[0].catatan.join(" ")).toContain("Bukan Jenis");
    expect(state.doc).toMatchObject({ ekstraksi: "SELESAI" });
  });

  it("refuses text that is not JSON or has no incident list", async () => {
    expect((await post("bukan json")).status).toBe(400);
    expect((await post("{}")).status).toBe(400);
    expect(state.created).toHaveLength(0);
  });

  it("refuses while the agent team is drafting the same document", async () => {
    state.info = "Tim agen bekerja: 1/3 kejadian diisi dan diperiksa.";
    const res = await post(JSON.stringify({ kejadian: [] }));
    expect(res.status).toBe(409);
    expect(state.created).toHaveLength(0);
  });
});
