import { describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ deleteMany: [] as unknown[], audits: [] as unknown[] }));
vi.mock("@/lib/ops/audit", () => ({ writeAudit: async (entry: unknown) => void calls.audits.push(entry) }));
vi.mock("@/lib/ops/db", () => ({
  opsDb: () => ({ lapsit: { deleteMany: async (args: unknown) => (calls.deleteMany.push(args), { count: 2 }) } }),
}));

import { purgeArchived } from "./lapsit-scope";

describe("purgeArchived", () => {
  it("deletes only reports archived more than 30 days ago, and audits it", async () => {
    expect(await purgeArchived(new Date("2026-12-31T00:00:00Z"))).toBe(2);
    expect(calls.deleteMany).toEqual([{ where: { status: "ARSIP", archivedAt: { lt: new Date("2026-12-01T00:00:00Z") } } }]);
    expect(calls.audits).toHaveLength(1);
  });
});
