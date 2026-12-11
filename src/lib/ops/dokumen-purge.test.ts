import { describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ deleted: [] as string[], audits: [] as unknown[] }));
vi.mock("@/lib/ops/audit", () => ({ writeAudit: async (entry: unknown) => void calls.audits.push(entry) }));
vi.mock("@/lib/ops/db", () => ({
  opsDb: () => ({
    dokumen: {
      findMany: async () => [
        { id: "old", sha256: "a".repeat(64) },
        { id: "restored-meanwhile", sha256: "b".repeat(64) },
      ],
      deleteMany: async ({ where }: { where: { id: string } }) => {
        if (where.id === "restored-meanwhile") return { count: 0 };
        calls.deleted.push(where.id);
        return { count: 1 };
      },
    },
  }),
}));

import { purgeArchivedDokumen } from "./dokumen";

describe("purgeArchivedDokumen", () => {
  it("removes only rows still archived past 30 days, and audits the count", async () => {
    expect(await purgeArchivedDokumen(new Date("2026-12-31T00:00:00Z"))).toBe(1);
    expect(calls.deleted).toEqual(["old"]);
    expect(calls.audits).toHaveLength(1);
  });
});
