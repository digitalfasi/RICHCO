import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { APP, service } from "./helpers";

/** Server-side filtered pagination (/api/products) against 60 extra published products, so the shop no longer depends on loading the whole catalogue. */
const P = "qa-pg-";
const get = async (qs: string) => { const r = await fetch(`${APP}/api/products?${qs}`); return { status: r.status, body: await r.json() }; };

beforeAll(async () => {
  await service.from("products").delete().like("slug", `${P}%`);
  const rows = Array.from({ length: 60 }, (_, i) => ({
    slug: `${P}${String(i).padStart(2, "0")}`, name: `QA Paging ${String(i).padStart(2, "0")}`, gender: i % 2 ? "women" : "men", style: i % 3 ? "QAStyleA" : "QAStyleB", color: i % 5 ? "QAColorX" : "QAColorY",
    price_paise: 500_000 + i * 10_000, status: "published", sort_order: 9000 + i,
  }));
  const ins = await service.from("products").insert(rows as never).select("id, slug"); expect(ins.error).toBeNull();
  await service.from("product_images").insert(ins.data!.map((p) => ({ product_id: p.id, storage_path: "the-oxford-view-1.jpg", position: 0, is_hero: true, is_card: true, is_hover: true })) as never);
});
afterAll(async () => { await service.from("products").delete().like("slug", `${P}%`); });

describe("/api/products — server-side filtering, sorting, paging", () => {
  it("pages are bounded, ordered and complete; total is exact", async () => {
    const a = await get("styles=QAStyleA,QAStyleB&pageSize=24&page=1"), b = await get("styles=QAStyleA,QAStyleB&pageSize=24&page=2"), c = await get("styles=QAStyleA,QAStyleB&pageSize=24&page=3");
    expect(a.body.total).toBe(60);
    expect([a, b, c].map((x) => x.body.products.length)).toEqual([24, 24, 12]);
    const ids = [...a.body.products, ...b.body.products, ...c.body.products].map((p: { id: string }) => p.id);
    expect(new Set(ids).size).toBe(60);                                          // no duplicates or gaps across pages
    expect(a.body.products[0].name).toBe("QA Paging 00");
  });
  it("filters combine (AND across groups, OR within) and respect max price", async () => {
    const r = await get("genders=women&styles=QAStyleA&colors=QAColorX&pageSize=60");
    expect(r.body.products.length).toBeGreaterThan(0);
    expect(r.body.products.every((p: { gender: string; style: string; color: string }) => p.gender === "women" && p.style === "QAStyleA" && p.color === "QAColorX")).toBe(true);
    const cheap = await get("styles=QAStyleA,QAStyleB&max=600000&pageSize=60");
    expect(cheap.body.total).toBe(11);                                           // i = 0..10 -> 500,000..600,000 paise
    expect(cheap.body.products.every((p: { pricePaise: number }) => p.pricePaise <= 600000)).toBe(true);
  });
  it("sort low/high is applied in the database across pages", async () => {
    const lo = await get("styles=QAStyleA,QAStyleB&sort=low&pageSize=5"), hi = await get("styles=QAStyleA,QAStyleB&sort=high&pageSize=5");
    expect(lo.body.products.map((p: { pricePaise: number }) => p.pricePaise)).toEqual([500000, 510000, 520000, 530000, 540000]);
    expect(hi.body.products[0].pricePaise).toBe(1_090_000);
  });
  it("collection filter, validation and abuse limits", async () => {
    expect((await get("collections=formal&pageSize=60")).body.products.every((p: { collections: string[] }) => p.collections.includes("formal"))).toBe(true);
    expect((await get("pageSize=1000")).status).toBe(422);
    expect((await get("page=0")).status).toBe(422);
    expect((await get("sort=drop")).status).toBe(422);
    expect((await get("styles=" + "x,".repeat(400))).status).toBe(422);          // oversize list rejected
    expect((await get("styles=%27%3B%20drop%20table%20products%3B--")).body.total).toBe(0);   // injection attempt is just a value
    expect((await get("genders=men&pageSize=60")).body.products.every((p: { gender: string }) => p.gender === "men")).toBe(true);
  });
  it("draft products never leak through the public API", async () => {
    await service.from("products").update({ status: "draft" } as never).eq("slug", `${P}00`);
    const r = await get("styles=QAStyleA,QAStyleB&pageSize=60");
    expect(r.body.total).toBe(59); expect(r.body.products.some((p: { slug: string }) => p.slug === `${P}00`)).toBe(false);
  });
});
