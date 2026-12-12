import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { APP, USERS, api, ensureUsers, service, token } from "./helpers";

/**
 * Regression test for the ISR invalidate-during-regeneration race: after an admin publish/unpublish the public pages must reflect the change
 * quickly AND must never flip back to stale content once fresh — even while visitors keep requesting those pages (which keeps regenerations in flight).
 */
const SLUG = "qa-fresh-prod", N = Number(process.env.FRESH_ROUNDS ?? 12);
let staff: ReturnType<typeof api>, id = "", version = 0, formalId = "";
const get = async (p: string) => { const r = await fetch(APP + p, { cache: "no-store" }); return { status: r.status, text: await r.text() }; };

beforeAll(async () => {
  await ensureUsers(); staff = api(await token(USERS.staff));
  await service.from("products").delete().eq("slug", SLUG);
  formalId = (await service.from("collections").select("id").eq("slug", "formal").single()).data!.id;
  const p = await staff("/api/admin/products", { method: "POST", json: { slug: SLUG, name: "QA Fresh Prod", gender: "men", price_paise: 100000, collection_ids: [formalId], images: [{ storage_path: "the-oxford-view-1.jpg", is_hero: true, is_card: true, is_hover: true }], variants: [{ size_label: "9", sku: "QAFRESH-9", quantity: 2 }] } });
  expect(p.status).toBe(201); id = p.body.id; version = p.body.version;
});
afterAll(async () => { await service.from("products").delete().eq("slug", SLUG); });

describe("storefront freshness after admin changes", () => {
  it(`publish/unpublish x${N} under continuous visitor traffic: fresh within 10 s and never flips back to stale`, async () => {
    let stop = false;
    const traffic = (async () => { while (!stop) { await Promise.all([get(`/product/${SLUG}`), get("/shop/formal"), get("/shop/all"), get("/")]); } })();
    const lat: number[] = []; let flips = 0;
    try {
      for (let i = 0; i < N; i++) {
        const publish = i % 2 === 0;
        const r = await staff(`/api/admin/products/${id}/status`, { method: "POST", json: { status: publish ? "published" : "draft", version } });
        expect(r.status).toBe(200); version = r.body.version;
        const t0 = Date.now(); let fresh = 0, ok = false;
        const isFresh = async () => { const [a, b] = await Promise.all([get(`/product/${SLUG}`), get("/shop/formal")]); return publish ? a.status === 200 && b.text.includes("QA Fresh Prod") : a.status === 404 && !b.text.includes("QA Fresh Prod"); };
        while (Date.now() - t0 < 10_000) {
          if (await isFresh()) { if (!fresh) fresh = Date.now() - t0; ok = true; break; }
          await new Promise((x) => setTimeout(x, 100));
        }
        expect(ok, `round ${i} (${publish ? "publish" : "unpublish"}) not fresh within 10 s`).toBe(true);
        lat.push(fresh);
        // stays fresh for the next 6 s (covers the delayed second purge at +4 s)
        const until = Date.now() + 6000;
        while (Date.now() < until) { if (!(await isFresh())) { flips++; break; } await new Promise((x) => setTimeout(x, 250)); }
      }
    } finally { stop = true; await traffic; }
    lat.sort((a, b) => a - b);
    console.log(`freshness latency ms: p50=${lat[Math.floor(lat.length / 2)]} max=${lat[lat.length - 1]} flips=${flips}`);
    expect(flips).toBe(0);
  }, 300_000);
});
