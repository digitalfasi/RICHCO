import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/** A tiny fake of Upstash's REST /pipeline endpoint (INCR + EXPIRE NX) so the shared limiter can be tested without credentials. */
let srv: Server, url = "", up = true;
const counters = new Map<string, number>();
const seenAuth: string[] = [];

beforeAll(async () => {
  srv = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      if (!up) { res.statusCode = 503; res.end("down"); return; }
      seenAuth.push(String(req.headers.authorization));
      const cmds = JSON.parse(body) as (string | number)[][];
      const out = cmds.map(([op, key]) => {
        if (op === "INCR") { const n = (counters.get(String(key)) ?? 0) + 1; counters.set(String(key), n); return { result: n }; }
        return { result: 1 };
      });
      res.setHeader("content-type", "application/json"); res.end(JSON.stringify(out));
    });
  });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
});
afterAll(() => srv.close());

describe("shared (Upstash REST) rate limiter", () => {
  it("counts in the shared store, enforces the limit, sends the bearer token", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", url); vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "test-token");
    vi.resetModules();
    const { allow, sharedLimiterEnabled } = await import("../../src/server/ratelimit");
    expect(sharedLimiterEnabled()).toBe(true);
    const t = 1_000_000;
    expect(await allow("ip:1", 2, 60_000, t)).toBe(true);
    expect(await allow("ip:1", 2, 60_000, t + 1)).toBe(true);
    expect(await allow("ip:1", 2, 60_000, t + 2)).toBe(false);
    expect(await allow("ip:2", 2, 60_000, t + 2)).toBe(true);     // other key unaffected
    expect(await allow("ip:1", 2, 60_000, t + 61_000)).toBe(true); // next window
    expect(new Set(seenAuth)).toEqual(new Set(["Bearer test-token"]));
    expect([...counters.keys()].every((k) => k.startsWith("rc:rl:"))).toBe(true);
  });

  it("falls back to the in-memory limiter when the store is down (and does not hang)", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", url); vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "test-token");
    vi.resetModules();
    up = false;
    const { allow } = await import("../../src/server/ratelimit");
    const t = 5_000_000;
    expect(await allow("fb", 1, 60_000, t)).toBe(true);
    expect(await allow("fb", 1, 60_000, t + 1)).toBe(false);      // memory enforcement still applies
    up = true;
  });

  it("uses memory only when not configured", async () => {
    vi.unstubAllEnvs(); vi.resetModules();
    const { allow, sharedLimiterEnabled } = await import("../../src/server/ratelimit");
    expect(sharedLimiterEnabled()).toBe(false);
    expect(await allow("m", 1, 1000, 1)).toBe(true);
    expect(await allow("m", 1, 1000, 2)).toBe(false);
  });
});
