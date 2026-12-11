import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ doc: {} as Record<string, unknown>, runs: [] as string[], menunggu: 0 }));

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (task: () => unknown) => void task(),
}));
vi.mock("@/lib/ops/current-user", () => ({ currentUser: async () => ({ id: "h", name: "Hermes", role: "ADMIN", kotamaopsId: null }) }));
vi.mock("@/lib/ops/audit", () => ({ requestIp: () => "", writeAudit: async () => undefined }));
vi.mock("@/lib/ops/haljol", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ops/haljol")>()),
  runHaljolExtraction: async (id: string) => void state.runs.push(id),
}));
vi.mock("@/lib/ops/db", () => {
  const db = {
    dokumen: {
      findFirst: async () => state.doc,
      update: async ({ data }: { data: Record<string, unknown> }) => void Object.assign(state.doc, data),
    },
    lapsit: {
      count: async () => state.menunggu,
      findMany: async () => [
        { clientKey: "dok-ab-2", jenisKejadian: "", kotamaopsCode: "", tempat: "B", pesanAsli: "- Disusun AI\n- Pemeriksa: sesuai teks." },
        { clientKey: "dok-ab-1", jenisKejadian: "Kontak Tembak", kotamaopsCode: "XVII/CEN", tempat: "A", pesanAsli: "" },
      ],
    },
  };
  return { opsDb: () => db };
});

import { GET, POST } from "./route";

const params = { params: Promise.resolve({ id: "d1" }) };
const post = () => POST(new Request("http://x/api/ops/dokumen/d1/tim", { method: "POST" }), params);

beforeEach(() => {
  state.doc = { id: "d1", namaAsli: "HALJOL.pdf", ekstraksi: "GAGAL", ekstraksiInfo: "Pemilah gagal." };
  state.runs = [];
  state.menunggu = 0;
});

describe("/api/ops/dokumen/[id]/tim", () => {
  it("reports the team's state and drafts in order with their notes", async () => {
    const body = await (await GET(new Request("http://x"), params)).json();
    expect(body).toMatchObject({ ekstraksi: "GAGAL", info: "Pemilah gagal." });
    expect(body.draf.map((d: { no: number }) => d.no)).toEqual([1, 2]);
    expect(body.draf[1].catatan).toEqual(["Pemeriksa: sesuai teks."]);
  });

  it("runs the team again, but not while drafts still wait for the operator, nor on a non-Haljol document", async () => {
    expect((await post()).status).toBe(202);
    expect(state.doc.ekstraksi).toBe("MENUNGGU");
    expect(state.runs).toEqual(["d1"]);
    Object.assign(state, { menunggu: 3 });
    state.doc.ekstraksi = "SELESAI";
    const res = await post();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain("Masih ada 3 draf");
    state.menunggu = 0;
    Object.assign(state.doc, { ekstraksi: "GAGAL", namaAsli: "nota.pdf" });
    expect((await post()).status).toBe(400);
    expect(state.runs).toEqual(["d1"]);
  });
});
