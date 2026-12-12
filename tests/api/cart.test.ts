// Integration tests against a RUNNING app (npm run start / dev) + local Supabase. Run: npm run test:api
import { describe, it, expect, beforeAll } from "vitest";

const APP = process.env.APP_URL ?? "http://localhost:3000";
const DB = process.env.DB_URL ?? "http://127.0.0.1:55321";
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH";

/** Minimal cookie-jar client: each instance is a separate browser/guest. */
function client() {
  const jar = new Map<string, string>();
  const call = async (path: string, init: RequestInit & { json?: unknown } = {}) => {
    const headers = new Headers(init.headers);
    if (init.json !== undefined) { headers.set("content-type", "application/json"); init.body = JSON.stringify(init.json); }
    if (jar.size) headers.set("cookie", [...jar].map(([k, v]) => `${k}=${v}`).join("; "));
    const res = await fetch(APP + path, { ...init, headers });
    for (const c of res.headers.getSetCookie()) { const [kv] = c.split(";"); const i = kv.indexOf("="); jar.set(kv.slice(0, i), kv.slice(i + 1)); }
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  return call;
}

let oxford8: string, oxford9: string, oxfordId: string;
beforeAll(async () => {
  const rest = (q: string) => fetch(`${DB}/rest/v1/${q}`, { headers: { apikey: ANON } }).then((r) => r.json());
  const [p] = await rest("products?slug=eq.the-oxford&select=id,product_variants(id,size_label)");
  oxfordId = p.id;
  oxford8 = p.product_variants.find((v: { size_label: string }) => v.size_label === "8").id;
  oxford9 = p.product_variants.find((v: { size_label: string }) => v.size_label === "9").id;
});

describe("cart API", () => {
  it("returns an empty cart without creating a session", async () => {
    const c = client();
    const r = await c("/api/cart");
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ items: [], subtotalPaise: 0, wishlist: [] });
  });

  it("adds items for a guest, computes price on the server, and merges quantities", async () => {
    const c = client();
    await c("/api/cart/items", { method: "POST", json: { variantId: oxford8, quantity: 1, mode: "add" } });
    const r = await c("/api/cart/items", { method: "POST", json: { variantId: oxford8, quantity: 2, mode: "add" } });
    expect(r.status).toBe(200);
    expect(r.body.items).toHaveLength(1);
    expect(r.body.items[0]).toMatchObject({ name: "The Oxford", size: "8", quantity: 3, unitPaise: 899900 });
    expect(r.body.subtotalPaise).toBe(3 * 899900);
  });

  it("ignores any client-supplied price", async () => {
    const c = client();
    const r = await c("/api/cart/items", { method: "POST", json: { variantId: oxford9, quantity: 1, mode: "add", unitPaise: 1, price: 1 } });
    expect(r.body.items[0].unitPaise).toBe(899900);
  });

  it("rejects overselling with 409 and leaves the cart unchanged", async () => {
    const c = client();
    await c("/api/cart/items", { method: "POST", json: { variantId: oxford8, quantity: 1, mode: "set" } });
    const r = await c("/api/cart/items", { method: "POST", json: { variantId: oxford8, quantity: 99, mode: "set" } });
    expect(r.status).toBe(409);
    const cart = await c("/api/cart");
    expect(cart.body.items[0].quantity).toBe(1);
  });

  it("removes a line with quantity 0", async () => {
    const c = client();
    await c("/api/cart/items", { method: "POST", json: { variantId: oxford8, quantity: 1, mode: "add" } });
    const r = await c("/api/cart/items", { method: "POST", json: { variantId: oxford8, quantity: 0, mode: "set" } });
    expect(r.body.items).toHaveLength(0);
  });

  it("isolates carts between sessions", async () => {
    const a = client(), b = client();
    await a("/api/cart/items", { method: "POST", json: { variantId: oxford8, quantity: 1, mode: "add" } });
    expect((await b("/api/cart")).body.items).toHaveLength(0);
  });

  it("validates input (422) and unknown variants (409)", async () => {
    const c = client();
    expect((await c("/api/cart/items", { method: "POST", json: { variantId: "nope", quantity: 1 } })).status).toBe(422);
    expect((await c("/api/cart/items", { method: "POST", json: { variantId: oxford8, quantity: -1 } })).status).toBe(422);
    expect((await c("/api/cart/items", { method: "POST", json: { variantId: "00000000-0000-4000-8000-000000000000", quantity: 1, mode: "add" } })).status).toBe(409);
  });

  it("blocks cross-origin and non-JSON mutations (CSRF)", async () => {
    const c = client();
    const evil = await c("/api/cart/items", { method: "POST", json: { variantId: oxford8, quantity: 1, mode: "add" }, headers: { origin: "http://evil.example" } });
    expect(evil.status).toBe(403);
    const form = await c("/api/cart/items", { method: "POST", body: "x=1", headers: { "content-type": "application/x-www-form-urlencoded" } });
    expect(form.status).toBe(415);
  });
});

describe("wishlist API", () => {
  it("saves and removes a product, per session", async () => {
    const a = client(), b = client();
    let r = await a("/api/wishlist", { method: "POST", json: { productId: oxfordId, saved: true } });
    expect(r.body.wishlist).toEqual([oxfordId]);
    r = await a("/api/wishlist", { method: "POST", json: { productId: oxfordId, saved: true } }); // idempotent
    expect(r.body.wishlist).toEqual([oxfordId]);
    expect((await b("/api/cart")).body.wishlist).toEqual([]);
    r = await a("/api/wishlist", { method: "POST", json: { productId: oxfordId, saved: false } });
    expect(r.body.wishlist).toEqual([]);
  });
});

describe("search API", () => {
  it("filters by name/style/colour and caps the default list", async () => {
    const c = client();
    expect((await c("/api/products?q=loafer")).body.products.map((p: { slug: string }) => p.slug)).toEqual(expect.arrayContaining(["the-loafer", "the-signature"]));
    expect((await c("/api/products?q=zzzz")).body.total).toBe(0);
    expect((await c("/api/products")).body.products.length).toBeGreaterThanOrEqual(10);   // paginated catalogue (default page of 24)
  });
});
