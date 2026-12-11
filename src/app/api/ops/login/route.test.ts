import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimits } from "@/lib/ops/rate-limit";

const state = vi.hoisted(() => ({
  users: [] as Array<Record<string, unknown>>,
  audits: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/lib/ops/db", () => ({
  opsDb: () => ({
    user: {
      findUnique: async ({ where }: { where: { username?: string } }) =>
        state.users.find((user) => user.username === where.username) ?? null,
      update: async () => ({}),
    },
    authAudit: {
      findFirst: async ({ where }: { where: { action: string; actorId: string; ip: string } }) =>
        state.audits.find((a) => a.action === where.action && a.actorId === where.actorId && a.ip === where.ip) ?? null,
    },
  }),
}));

vi.mock("@/lib/ops/audit", () => ({
  requestIp: (request: Request) => request.headers.get("x-real-ip") ?? "203.0.113.10",
  writeAudit: async (entry: Record<string, unknown>) => {
    state.audits.push(entry);
  },
}));

vi.mock("@/lib/ops/password", () => ({
  DUMMY_PASSWORD_HASH: "scrypt$dummy$hash",
  verifyPassword: async (password: string, stored: string) => stored !== "scrypt$dummy$hash" && password === "kata-sandi-benar",
}));

import { POST } from "./route";

function login(body: Record<string, unknown>, headers: Record<string, string> = {}) {
  return POST(new Request("http://atlas.local/api/ops/login", { method: "POST", body: JSON.stringify(body), headers }));
}

describe("POST /api/ops/login", () => {
  beforeEach(() => {
    process.env.OPS_SESSION_SECRET = "rahasia-uji-sesi-yang-cukup-panjang-32";
    state.users = [];
    state.audits = [];
    resetRateLimits();
  });

  it("sets an httpOnly cookie and a role home for the right password", async () => {
    state.users.push({ id: "admin-1", username: "admin", passwordHash: "scrypt$asli$hash", role: "ADMIN", active: true, accountStatus: "ACTIVE", sessionVersion: 2 });
    const response = await login({ username: "Admin", password: "kata-sandi-benar", remember: true });
    expect(response.status).toBe(200);
    const cookie = response.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Max-Age=1209600");
    expect(cookie).not.toContain("kata-sandi");
    const payload = await response.json();
    expect(payload).toMatchObject({ ok: true, role: "ADMIN", home: "/pengguna" });
    expect(JSON.stringify(state.audits)).not.toContain("kata-sandi-benar");
  });

  it("uses the same public error for an unknown user and a wrong password", async () => {
    state.users.push({ id: "op-1", username: "operator", passwordHash: "scrypt$asli$hash", role: "OPERATOR_PUSDALOPS", active: true, accountStatus: "ACTIVE", sessionVersion: 0 });
    const unknown = await login({ username: "tidak-ada", password: "kata-sandi-benar" });
    const wrong = await login({ username: "operator", password: "salah-sekali" });
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(await unknown.json()).toEqual(await wrong.json());
    expect(unknown.headers.get("set-cookie")).toBeNull();
  });

  it("sends each portal role to its own home", async () => {
    state.users.push({ id: "op-2", username: "operator.pusat", passwordHash: "scrypt$asli$hash", role: "OPERATOR_PUSDALOPS", active: true, accountStatus: "ACTIVE", sessionVersion: 0 });
    state.users.push({ id: "view-1", username: "peninjau", passwordHash: "scrypt$asli$hash", role: "ANALYST", active: true, accountStatus: "ACTIVE", sessionVersion: 0 });
    state.users.push({ id: "mon-1", username: "pantau", passwordHash: "scrypt$asli$hash", role: "PIMPINAN", active: true, accountStatus: "ACTIVE", sessionVersion: 0 });
    const operator = await login({ username: "operator.pusat", password: "kata-sandi-benar" });
    const viewer = await login({ username: "peninjau", password: "kata-sandi-benar" });
    const monitoring = await login({ username: "pantau", password: "kata-sandi-benar" });
    expect((await operator.json()).home).toBe("/operator");
    expect((await viewer.json()).home).toBe("/peta");
    expect((await monitoring.json()).home).toBe("/peta");
    state.users.push({ id: "root-1", username: "penjaga", passwordHash: "scrypt$asli$hash", role: "SUPER_ADMIN", active: true, accountStatus: "ACTIVE", sessionVersion: 0 });
    state.users.push({ id: "kodam-1", username: "operator.kodam", passwordHash: "scrypt$asli$hash", role: "OPERATOR_KODAM", active: true, accountStatus: "ACTIVE", sessionVersion: 0 });
    const root = await login({ username: "penjaga", password: "kata-sandi-benar" });
    const kodam = await login({ username: "operator.kodam", password: "kata-sandi-benar" });
    expect((await root.json()).home).toBe("/pengguna");
    expect((await kodam.json()).home).toBe("/operator");
  });

  it("does not sign in a disabled account", async () => {
    state.users.push({ id: "off-1", username: "nonaktif", passwordHash: "scrypt$asli$hash", role: "ANALYST", active: false, accountStatus: "DISABLED", sessionVersion: 0 });
    const response = await login({ username: "nonaktif", password: "kata-sandi-benar" });
    // Same answer as a wrong password, so the status cannot reveal that the account exists.
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual(await (await login({ username: "nonaktif", password: "salah" })).json());
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("does not sign in a pending account", async () => {
    state.users.push({ id: "new-1", username: "budi.ops", passwordHash: "scrypt$asli$hash", role: "ANALYST", active: false, accountStatus: "PENDING", sessionVersion: 0 });
    const response = await login({ username: "budi.ops", password: "kata-sandi-benar" });
    // Same answer as a wrong password, so the status cannot reveal that the account exists.
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual(await (await login({ username: "budi.ops", password: "salah" })).json());
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("rate limits repeated failures", async () => {
    let status = 0;
    for (let attempt = 0; attempt < 9; attempt += 1) {
      const response = await login({ username: "operator", password: "salah-sekali" });
      status = response.status;
    }
    expect(status).toBe(429);
  });

  it("does not write an audit row for each rate-limited attempt", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    for (let attempt = 0; attempt < 8; attempt += 1) await login({ username: "operator", password: "salah-sekali" });
    const audited = state.audits.length;
    for (let attempt = 0; attempt < 50; attempt += 1) {
      expect((await login({ username: "operator", password: "salah-sekali" })).status).toBe(429);
    }
    expect(state.audits.length).toBe(audited);
  });

  it("caps guesses per account even when every attempt claims a new address", async () => {
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 21; attempt += 1) {
      const ip = `203.0.113.${attempt + 1}`;
      const response = await login({ username: "operator", password: "salah-sekali" }, { "x-real-ip": ip, "x-forwarded-for": ip });
      statuses.push(response.status);
    }
    expect(statuses.slice(0, 20)).toEqual(Array(20).fill(401));
    expect(statuses[20]).toBe(429);
  });

  describe("account lockout by strangers", () => {
    const owner = { "x-real-ip": "198.51.100.7" };
    const stranger = (n: number) => ({ "x-real-ip": `203.0.113.${n + 1}` });
    beforeEach(() => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      state.users = [{ id: "u-admin", username: "admin", passwordHash: "scrypt$real$hash", role: "SUPER_ADMIN", active: true, accountStatus: "ACTIVE", sessionVersion: 0 }];
    });
    const fillAccountBucket = async () => {
      for (let n = 0; n < 20; n += 1) expect((await login({ username: "admin", password: "salah" }, stranger(n))).status).toBe(401);
    };

    it("does not spend the limit on correct passwords", async () => {
      for (let n = 0; n < 12; n += 1) expect((await login({ username: "admin", password: "kata-sandi-benar" }, owner)).status).toBe(200);
    });

    it("still admits the owner from an address the account used before", async () => {
      expect((await login({ username: "admin", password: "kata-sandi-benar" }, owner)).status).toBe(200);
      await fillAccountBucket();
      expect((await login({ username: "admin", password: "kata-sandi-benar" }, owner)).status).toBe(200);
    });

    it("keeps a new address out while the account bucket is full, even with the right password", async () => {
      await fillAccountBucket();
      expect((await login({ username: "admin", password: "kata-sandi-benar" }, { "x-real-ip": "192.0.2.99" })).status).toBe(429);
    });
  });
});
