// Security inventory: EVERY route handler in the app is exercised unauthenticated and cross-origin. A new route that forgets auth fails this test.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { APP } from "./helpers";

const ROOTS = ["src/app/api", "src/app/auth"];
const UUID = "00000000-0000-4000-8000-000000000000";
function walk(dir: string): string[] { return readdirSync(dir).flatMap((f) => { const p = path.join(dir, f); return statSync(p).isDirectory() ? walk(p) : f === "route.ts" ? [p] : []; }); }
const routes = ROOTS.flatMap(walk).map((file) => {
  const src = readFileSync(file, "utf8");
  const methods = [...src.matchAll(/export (?:const|async function) (GET|POST|PUT|PATCH|DELETE)\b/g)].map((m) => m[1]);
  const url = "/" + path.relative("src/app", path.dirname(file)).split(path.sep).join("/").replace(/\[kind\]/, "pages").replace(/\[(id|variantId)\]/g, UUID).replace(/\[slug\]/g, "x");
  return { file, url, methods };
});

/** Intentionally public endpoints and the exact status an anonymous caller must get. */
const PUBLIC: Record<string, Partial<Record<string, number[]>>> = {
  "/api/health": { GET: [200] }, "/api/products": { GET: [200] }, "/api/cart": { GET: [200] },
  "/api/cart/items": { POST: [422] }, "/api/wishlist": { POST: [422] },
  "/api/webhooks/razorpay": { POST: [400] },
  "/api/auth/register": { POST: [422] }, "/api/auth/login": { POST: [422] }, "/api/auth/forgot-password": { POST: [422] }, "/api/auth/logout": { POST: [200] },
  "/api/auth/reset-password": { POST: [422] },     // validation runs before the session check
  "/api/internal/maintenance": { GET: [403], POST: [403] },
  "/api/preview/exit": { GET: [307] }, "/auth/confirm": { GET: [307] },
};
const call = (m: string, url: string, origin?: string) => fetch(APP + url + (m === "GET" && url === "/api/preview" ? "?path=/" : ""), {
  method: m, redirect: "manual",
  headers: { "content-type": "application/json", ...(origin ? { origin } : { origin: APP }) }, body: m === "GET" || m === "DELETE" ? undefined : "{}",
});

describe("route inventory", () => {
  it("finds the expected number of handlers (guards against the scanner silently finding nothing)", () => { expect(routes.length).toBeGreaterThanOrEqual(45); expect(routes.flatMap((r) => r.methods).length).toBeGreaterThanOrEqual(65); });

  it("anonymous callers get 401 on every non-public handler and the documented status on public ones", async () => {
    const failures: string[] = [];
    for (const r of routes) for (const m of r.methods) {
      const res = await call(m, r.url); const allowed = PUBLIC[r.url]?.[m];
      const ok = allowed ? allowed.includes(res.status) : res.status === 401;
      if (!ok) failures.push(`${m} ${r.url} -> ${res.status} (wanted ${allowed ?? 401})`);
    }
    expect(failures).toEqual([]);
  });

  it("cross-site requests are refused (403) on every state-changing handler that uses cookies", async () => {
    const skip = new Set(["/api/webhooks/razorpay", "/api/internal/maintenance"]);          // server-to-server, authenticated by signature/secret instead
    const failures: string[] = [];
    for (const r of routes) for (const m of r.methods.filter((x) => x !== "GET")) {
      if (skip.has(r.url)) continue;
      const res = await call(m, r.url, "http://evil.example");
      if (res.status !== 403) failures.push(`${m} ${r.url} -> ${res.status}`);
    }
    expect(failures).toEqual([]);
  });

  it("Sec-Fetch-Site: cross-site is refused even without an Origin header", async () => {
    const res = await fetch(`${APP}/api/cart/items`, { method: "POST", headers: { "content-type": "application/json", "sec-fetch-site": "cross-site" }, body: "{}" });
    expect(res.status).toBe(403);
  });

  it("every response carries the security headers (CSP, nosniff, frame denial, referrer policy)", async () => {
    for (const p of ["/", "/api/health", "/admin/login", "/shop/all"]) {
      const h = (await fetch(APP + p)).headers;
      const csp = h.get("content-security-policy") ?? "";
      expect(csp, p).toContain("frame-ancestors 'none'");
      if (p.startsWith("/admin")) {
        // strict, per-request nonce CSP: no inline-script allowance, no third-party script hosts
        const script = csp.split(";").map((d) => d.trim()).find((d) => d.startsWith("script-src")) ?? "";
        expect(script, p).toMatch(/'nonce-[A-Za-z0-9+/=]{16,}'/); expect(script, p).toContain("'strict-dynamic'"); expect(script, p).not.toContain("'unsafe-inline'");
        expect(csp, p).not.toContain("razorpay");
        const again = ((await fetch(APP + p)).headers.get("content-security-policy") ?? "").match(/nonce-([^']+)/)?.[1];
        expect(again).not.toBe(script.match(/nonce-([^']+)/)?.[1]);   // fresh nonce per request
      } else expect(csp, p).toContain("https://checkout.razorpay.com");
      expect(h.get("x-content-type-options"), p).toBe("nosniff"); expect(h.get("x-frame-options"), p).toBe("DENY"); expect(h.get("referrer-policy"), p).toBe("strict-origin-when-cross-origin");
      expect(h.get("x-powered-by"), p).toBeNull();
    }
  });

  it("health is cheap, honest and never leaks internals", async () => {
    const r = await fetch(`${APP}/api/health`); const b = await r.json();
    expect(b).toMatchObject({ status: "ok", db: "up" }); expect(Object.keys(b).sort()).toEqual(["db", "ms", "status"]);
    expect(r.headers.get("cache-control")).toBe("no-store");
  });
});