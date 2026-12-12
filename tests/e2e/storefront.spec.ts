import { test, expect } from "@playwright/test";
import { service } from "../api/helpers";

/** Hero titles are CMS content: read the current published values instead of hardcoding any name. */
async function heroTitle(variant: "desktop" | "mobile"): Promise<string> {
  const sections = (await service.from("pages").select("sections").eq("slug", "home").single()).data!.sections as { type: string; variant?: string; title?: string }[];
  return sections.find((x) => x.type === "hero" && x.variant === variant)!.title!;
}

test.describe("storefront (desktop)", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("home renders without console errors and all images load", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await page.goto("/", { waitUntil: "networkidle" });
    await expect(page.locator(".heroDesktop h1")).toHaveText(await heroTitle("desktop"));
    await page.evaluate(async () => { const st = Math.max(300, window.innerHeight * 0.8); for (let y = 0; y < document.documentElement.scrollHeight + st; y += st) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 100)); } });   // lazy images load near the viewport
    await page.waitForLoadState("networkidle");
    const broken = await page.$$eval("img", (imgs) => imgs.filter((i) => i.getClientRects().length > 0 && (!i.complete || i.naturalWidth === 0)).length);
    expect(broken).toBe(0);
    expect(errors).toEqual([]);
  });

  test("shop filters, sorts and resets", async ({ page }) => {
    await page.goto("/shop/all");
    await expect(page.locator(".gridShop .productCard")).toHaveCount(10);
    await page.getByRole("checkbox", { name: "Women", exact: true }).check();
    await expect(page.locator(".gridShop .productCard")).toHaveCount(5);
    await page.getByLabel("Sort").selectOption("low");
    const cheapest = (await service.from("products").select("price_paise").eq("status", "published").eq("gender", "women").order("price_paise").limit(1).single()).data!.price_paise;   // current data, not a hardcoded seed price
    await expect(page.locator(".gridShop .productCard .price").first()).toHaveText(new RegExp((cheapest / 100).toLocaleString("en-IN")));
    await page.getByRole("button", { name: "Reset filters" }).click();
    await expect(page.locator(".gridShop .productCard")).toHaveCount(10);
  });

  test("add to bag from product page persists server-side across reload", async ({ page }) => {
    await page.goto("/product/the-oxford");
    await page.getByRole("button", { name: "ADD TO CART" }).click();
    await expect(page.locator(".toast.show")).toHaveText("Added to bag");
    await page.reload();
    await page.getByRole("button", { name: "Shopping bag" }).click();
    await expect(page.locator(".drawer.open .cartItem")).toHaveCount(1);
    await expect(page.locator(".drawer.open")).toContainText(/8,999/);
    await page.getByRole("button", { name: "Increase quantity" }).click();
    await expect(page.locator(".drawer.open .qty span")).toHaveText("2");
    await page.getByRole("button", { name: "Remove The Oxford" }).click();
    await expect(page.locator(".drawer.open")).toContainText("Your bag is quiet.");
  });

  test("wishlist heart saves and shows on the saved page", async ({ page }) => {
    await page.goto("/shop/all");
    const saved = page.waitForResponse((r) => r.url().includes("/api/wishlist") && r.ok());
    await page.locator(".productCard .heart").first().click();
    await saved;
    await expect(page.locator(".productCard .heart.active")).toHaveCount(1);
    await page.goto("/wishlist");
    await expect(page.locator(".productCard")).toHaveCount(1);
  });

  test("search overlay finds products", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Search" }).click();
    await page.getByPlaceholder(/Search RICHCO/).fill("chelsea");
    await expect(page.locator(".searchOverlay.open .productCard")).toHaveCount(1);
  });

  test("checkout requires sign-in and never creates an order or payment for a guest", async ({ page }) => {
    await page.goto("/product/the-oxford");
    await page.getByRole("button", { name: "ADD TO CART" }).click();
    await expect(page.locator(".toast.show")).toHaveText("Added to bag");
    await page.goto("/checkout");
    await expect(page.getByRole("heading", { name: "Sign in to place your order" })).toBeVisible();
    await expect(page.getByRole("button", { name: /PAY SECURELY/ })).toHaveCount(0);
    const res = await page.request.post("/api/checkout", { data: { addressId: "00000000-0000-4000-8000-000000000000", idempotencyKey: "guest-attempt-0001" }, headers: { origin: process.env.APP_URL ?? "http://localhost:3000" } });
    expect(res.status()).toBe(401);
  });

  test("unknown route shows the 404 page", async ({ page }) => {
    const res = await page.goto("/nope");
    expect(res?.status()).toBe(404);
    await expect(page.getByText(/We couldn.t find that page/)).toBeVisible();
  });
});

test.describe("storefront (mobile)", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("mobile menu opens and navigates; no horizontal overflow", async ({ page }) => {
    await page.goto("/");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("link", { name: /Women/ }).click();
    await expect(page).toHaveURL(/\/shop\/women$/);
    await expect(page.locator(".gridShop .productCard")).toHaveCount(5);
  });

  test("mobile filter panel opens and closes", async ({ page }) => {
    await page.goto("/shop/all");
    await page.getByRole("button", { name: "Filters" }).click();
    await expect(page.locator("#filters")).toBeVisible();
    await page.getByRole("button", { name: "Close filters" }).click();
    await expect(page.locator("#filters")).toBeHidden();
  });
});

test.describe("shop paging (server-side)", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  const card = (i: number) => ({ id: `fake-${i}`, slug: `fake-${i}`, name: `Fake ${i}`, gender: "men", collections: [], style: null, color: null, badge: null, pricePaise: 900000, comparePaise: null, isFeatured: false, isNew: false, cardImage: "product-images/the-oxford-view-1.jpg", hoverImage: "product-images/the-oxford-view-1.jpg" });

  test("filter changes query the server; 'Load more' appends the next page; failures can be retried", async ({ page }) => {
    const calls: string[] = [];
    let fail = true;
    await page.route("**/api/products?**", async (route) => {
      const u = new URL(route.request().url()); calls.push(u.search);
      const pg = Number(u.searchParams.get("page"));
      if (u.searchParams.get("genders") === "women" && pg === 2 && fail) { fail = false; return route.fulfill({ status: 500, body: "{}" }); }
      const start = (pg - 1) * 24, total = 30;
      await route.fulfill({ json: { products: Array.from({ length: Math.max(0, Math.min(24, total - start)) }, (_, i) => card(start + i)), total, page: pg, pageSize: 24 } });
    });
    await page.goto("/shop/all");
    await expect(page.locator(".gridShop .productCard")).toHaveCount(10);          // server-rendered first page (real data), no API call yet
    expect(calls).toEqual([]);
    await page.getByRole("checkbox", { name: "Women", exact: true }).check();
    await expect(page.locator(".gridShop .productCard")).toHaveCount(24);
    expect(calls.at(-1)).toContain("genders=women"); expect(calls.at(-1)).toContain("page=1");
    await expect(page.getByText("30 pieces")).toBeVisible();
    await page.getByRole("button", { name: "LOAD MORE" }).click();                  // page 2 fails first
    await expect(page.getByText(/couldn’t load the pieces/)).toBeVisible();
    await page.getByRole("button", { name: "Try again" }).click();
    await page.getByRole("button", { name: "LOAD MORE" }).click();
    await expect(page.locator(".gridShop .productCard")).toHaveCount(30);
    await expect(page.getByRole("button", { name: "LOAD MORE" })).toHaveCount(0);
    await page.getByLabel("Sort").selectOption("high");
    await expect.poll(() => calls.at(-1) ?? "").toContain("sort=high");
  });
});
