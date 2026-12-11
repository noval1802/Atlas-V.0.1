import { beforeEach, describe, expect, it, vi } from "vitest";
import { PUBLIC_RESET_MESSAGE } from "@/lib/ops/reset-token";
import { resetRateLimits } from "@/lib/ops/rate-limit";

const state = vi.hoisted(() => ({
  users: [] as Array<Record<string, unknown>>,
  created: 0,
  later: [] as Array<() => unknown>,
  sent: 0,
}));

// after() needs a live Next request; here it just queues the work so a case can run it.
vi.mock("next/server", async (real) => ({
  ...(await real<typeof import("next/server")>()),
  after: (task: () => unknown) => state.later.push(task),
}));
vi.mock("@/lib/ops/mail", async (real) => ({
  ...(await real<typeof import("@/lib/ops/mail")>()),
  resetOrigin: () => "https://atlas.local",
  smtpConfigured: () => true,
  sendAuthMail: async () => {
    state.sent += 1;
    return { ok: true };
  },
}));

vi.mock("@/lib/ops/db", () => ({
  opsDb: () => ({
    user: {
      findUnique: async ({ where }: { where: { email?: string } }) => state.users.find((user) => user.email === where.email) ?? null,
    },
    passwordReset: {
      create: async () => {
        state.created += 1;
        return {};
      },
      deleteMany: async () => ({ count: 0 }),
    },
  }),
}));

vi.mock("@/lib/ops/audit", () => ({
  requestIp: () => "203.0.113.11",
  writeAudit: async () => {},
}));

import { POST } from "./route";

describe("POST /api/ops/password/forgot", () => {
  beforeEach(() => {
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_FROM;
    state.users = [{ id: "u1", email: "ada@example.com", accountStatus: "ACTIVE" }];
    state.created = 0;
    state.later = [];
    state.sent = 0;
    resetRateLimits();
  });

  it("returns the same public message for a known and an unknown email", async () => {
    const known = await POST(new Request("http://atlas.local/api/ops/password/forgot", {
      method: "POST",
      body: JSON.stringify({ email: "ada@example.com" }),
    }));
    const unknown = await POST(new Request("http://atlas.local/api/ops/password/forgot", {
      method: "POST",
      body: JSON.stringify({ email: "tidak@example.com" }),
    }));
    expect(known.status).toBe(200);
    expect(unknown.status).toBe(200);
    expect(await known.json()).toEqual({ ok: true, message: PUBLIC_RESET_MESSAGE });
    expect(await unknown.json()).toEqual({ ok: true, message: PUBLIC_RESET_MESSAGE });
    expect(state.created).toBe(0);
  });

  it("answers a known address before sending mail, so timing reveals nothing", async () => {
    const forgot = (email: string) =>
      POST(new Request("http://atlas.local/api/ops/password/forgot", { method: "POST", body: JSON.stringify({ email }) }));
    await forgot("ada@example.com");
    await forgot("tidak@example.com");
    expect(state.sent).toBe(0);
    expect(state.later).toHaveLength(2);

    for (const task of state.later) await task();
    expect(state.sent).toBe(1);
    expect(state.created).toBe(1);
  });
});
