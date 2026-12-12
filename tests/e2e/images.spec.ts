import { test, expect } from "@playwright/test";

const STORAGE = process.env.NEXT_PUBLIC_STORAGE_URL ?? "http://127.0.0.1:55321/storage/v1/object/public";
const DB = process.env.DB_URL ?? "http://127.0.0.1:55321";
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH";
const PRODUCTS = ["oxford", "derby", "loafer", "chelsea", "sport", "signature", "elevate", "weekend", "court", "aura"].map((n) => `/product/the-${n}`);
const ROUTES = ["/", "/shop/all", "/shop/men", "/shop/women", "/shop/formal", "/shop/casual", "/about", "/journal", "/article/leather", "/article/rotation",
  "/craftsmanship", "/size", "/shipping", "/returns", "/contact", "/account", "/wishlist", "/checkout", ...PRODUCTS];
const VIEWPORTS = { desktop: [1440, 900], tablet: [820, 1180], mobile: [390, 844] } as const;

test("every product_images row resolves in Storage", async ({ request }) => {
  const rows = await (await request.get(`${DB}/rest/v1/product_images?select=storage_path`, { headers: { apikey: ANON } })).json();
  expect(rows.length).toBe(40);
  for (const r of rows) {
    const res = await request.head(`${STORAGE}/product-images/${r.storage_path}`);
    expect(res.status(), r.storage_path).toBe(200);
    expect(res.headers()["content-type"]).toMatch(/^image\//);
  }
});

for (const [vp, [width, height]] of Object.entries(VIEWPORTS)) {
  test.describe(`images @ ${vp}`, () => {
    test.use({ viewport: { width, height } });
    test(`no broken or non-Storage images on any page`, async ({ page }) => {
      test.setTimeout(240_000);
      const bad: string[] = [];
      page.on("response", (r) => {
        if (r.request().resourceType() === "image" && r.status() >= 400) bad.push(`${r.status()} ${r.url()}`);
      });
      let checked = 0;
      for (const route of ROUTES) {
        await page.goto(route, { waitUntil: "networkidle" });
        // lazy images load near the viewport: scroll through, then check every RENDERED image (display:none variants are intentionally never fetched)
        await page.evaluate(async () => { const s = Math.max(300, window.innerHeight * 0.8); for (let y = 0; y < document.documentElement.scrollHeight + s; y += s) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 100)); } });
        await page.waitForLoadState("networkidle");
        const result = await page.$$eval("img", (imgs) => imgs.filter((i) => i.getClientRects().length > 0).map((i) => ({ src: i.currentSrc || i.src, ok: i.complete && i.naturalWidth > 0, alt: i.getAttribute("alt") })));
        for (const i of result) {
          checked++;
          if (!i.ok) bad.push(`not loaded: ${i.src} on ${route}`);
          if (!i.src.startsWith(STORAGE)) bad.push(`not from Storage: ${i.src} on ${route}`);
          if (i.alt === null) bad.push(`missing alt attribute: ${i.src} on ${route}`);
        }
      }
      expect(checked).toBeGreaterThan(100);
      expect(bad).toEqual([]);
    });
  });
}