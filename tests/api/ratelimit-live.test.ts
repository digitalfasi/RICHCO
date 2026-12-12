// Starts a SECOND copy of the built app with the production default limits (the dev/test server runs with x100 limits) and proves 429s happen.
import { spawn, type ChildProcess } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { service } from "./helpers";

const PORT = 3199, BASE = `http://127.0.0.1:${PORT}`;
let child: ChildProcess;
const post = (path: string, body: unknown = {}) => fetch(BASE + path, { method: "POST", headers: { "content-type": "application/json", origin: BASE }, body: JSON.stringify(body) });

beforeAll(async () => {
  child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { env: { ...process.env, NODE_ENV: "production", AUTH_RATE_LIMIT_PER_MIN: "10", NEXT_PUBLIC_SITE_URL: BASE }, stdio: ["ignore", "pipe", "pipe"] });
  let out = ""; child.stdout?.on("data", (d) => (out += d)); child.stderr?.on("data", (d) => (out += d));
  for (let i = 0; i < 60; i++) { try { if ((await fetch(`${BASE}/api/health`)).ok) return; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 500)); }
  throw new Error(`rate-limit test server did not start: ${out.slice(-400)}`);
}, 60_000);
afterAll(async () => {
  child?.kill();
  for (const u of (await service.auth.admin.listUsers({ perPage: 1000 })).data.users) if (/^xd+@example.com$/.test(u.email ?? "")) await service.auth.admin.deleteUser(u.id);   // junk accounts created by the registration burst
});

describe("rate limiting with production defaults", () => {
  it("login is limited to 10/min per IP: later attempts get 429 + Retry-After", async () => {
    const codes: number[] = [];
    for (let i = 0; i < 14; i++) codes.push((await post("/api/auth/login", { email: "nobody@example.com", password: "x" })).status);
    expect(codes.slice(0, 10).every((c) => c === 401)).toBe(true);
    expect(codes.slice(10).every((c) => c === 429)).toBe(true);
    expect((await post("/api/auth/login", { email: "a@b.co", password: "x" })).headers.get("retry-after")).toBe("60");
  });
  it("registration and password-reset are limited independently", async () => {
    const reg: number[] = []; for (let i = 0; i < 12; i++) reg.push((await post("/api/auth/register", { email: `x${i}@example.com`, password: "Abcdefghij1", fullName: "X" })).status);
    expect(reg.filter((c) => c === 429).length).toBeGreaterThanOrEqual(2);
    const fp: number[] = []; for (let i = 0; i < 12; i++) fp.push((await post("/api/auth/forgot-password", { email: "x@example.com" })).status);
    expect(fp.filter((c) => c === 429).length).toBeGreaterThanOrEqual(2);
  });
  it("cart writes are limited (120/min) and the webhook endpoint stays responsive to bad signatures", async () => {
    const codes: number[] = []; for (let i = 0; i < 130; i++) codes.push((await post("/api/cart/items", { nope: 1 })).status);
    expect(codes.filter((c) => c === 429).length).toBeGreaterThanOrEqual(5);
    expect((await post("/api/webhooks/razorpay", {})).status).toBe(400);
  });
});