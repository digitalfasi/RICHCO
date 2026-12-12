import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { USERS, ensureUsers } from "../api/helpers";
import { PASSWORD } from "../api/jar";

/** Formal accessibility audit (WCAG 2.0/2.1 A + AA + best practices) with axe-core. */
const VIEWPORTS = { desktop: { width: 1440, height: 900 }, tablet: { width: 820, height: 1180 }, mobile: { width: 390, height: 844 } } as const;
const STORE = ["/", "/shop/all", "/product/the-oxford", "/about", "/journal", "/article/leather", "/size", "/contact", "/account", "/checkout", "/wishlist", "/shipping"];
const ADMIN = ["/admin", "/admin/products", "/admin/products/new", "/admin/inventory", "/admin/collections", "/admin/homepage", "/admin/pages", "/admin/journal", "/admin/navigation", "/admin/media", "/admin/settings", "/admin/users", "/admin/audit", "/admin/orders", "/admin/emails"];
// Storefront colour contrast is part of the approved V23 design (small muted grey text); it is REPORTED, not auto-failed, pending a design decision.
const STORE_REPORT_ONLY = new Set(["color-contrast", "heading-order"]);   // heading-order: V23 footer uses h4 directly under h1/h2 (structure is part of the approved markup)

type V = { id: string; impact?: string | null; nodes: { target: unknown }[] };
const summarise = (vs: V[]) => vs.map((v) => `${v.id}[${v.impact}] x${v.nodes.length}: ${v.nodes.slice(0, 2).map((n) => JSON.stringify(n.target)).join(" ")}`);
async function scan(page: Page, extraExclude: string[] = []) {
  let b = new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"]);
  for (const e of extraExclude) b = b.exclude(e);
  return (await b.analyze()).violations as V[];
}
const blocking = (vs: V[], allow: Set<string>) => vs.filter((v) => (v.impact === "critical" || v.impact === "serious") && !allow.has(v.id));
const report: string[] = [];

for (const [name, vp] of Object.entries(VIEWPORTS)) {
  test.describe(`storefront a11y @ ${name}`, () => {
    test.use({ viewport: vp });
    for (const route of STORE) {
      test(`${route}`, async ({ page }) => {
        await page.goto(route); await page.waitForLoadState("networkidle");
        const vs = await scan(page);
        const contrast = vs.filter((v) => STORE_REPORT_ONLY.has(v.id)); if (contrast.length) report.push(`${name} ${route}: ${summarise(contrast).join(" | ")}`);
        expect(summarise(blocking(vs, STORE_REPORT_ONLY)), `${name} ${route}`).toEqual([]);
        expect(summarise(vs.filter((v) => v.impact === "moderate" && !STORE_REPORT_ONLY.has(v.id))), `${name} ${route} (moderate)`).toEqual([]);
      });
    }
    test("interactive states: cart drawer, search overlay", async ({ page }) => {
      await page.goto("/shop/all"); await page.waitForLoadState("networkidle");
      await page.getByRole("button", { name: "Shopping bag" }).click(); await expect(page.locator(".drawer.open")).toBeVisible();
      expect(summarise(blocking(await scan(page), STORE_REPORT_ONLY))).toEqual([]);
      await page.keyboard.press("Escape"); await expect(page.locator(".drawer.open")).toHaveCount(0);
      await page.getByRole("button", { name: "Search" }).click(); await expect(page.locator(".searchOverlay.open")).toBeVisible();
      expect(summarise(blocking(await scan(page), STORE_REPORT_ONLY))).toEqual([]);
    });
  });
}

test.describe("storefront keyboard support", () => {
  test.use({ viewport: VIEWPORTS.desktop });
  test("skip link is the first stop, the cart opens from the keyboard, focus moves in, Escape closes, closed panels are not tabbable", async ({ page }) => {
    await page.goto("/"); await page.waitForLoadState("networkidle");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
    await page.keyboard.press("Enter"); await expect(page).toHaveURL(/#app$/);
    const bag = page.getByRole("button", { name: "Shopping bag" });
    await bag.focus(); await page.keyboard.press("Enter");
    await expect(page.locator(".drawer.open")).toBeVisible();
    await expect(page.getByRole("button", { name: "Close bag" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.locator(".drawer.open")).toHaveCount(0);
    expect(await page.locator("aside.drawer").evaluate((e) => e.hasAttribute("inert"))).toBe(true);
    // a visible focus indicator exists on keyboard focus
    await bag.focus(); await page.keyboard.press("Shift+Tab"); await page.keyboard.press("Tab");
    expect(await bag.evaluate((e) => getComputedStyle(e).outlineStyle)).not.toBe("none");
  });
  test("product page: sizes are operable by keyboard and expose pressed state", async ({ page }) => {
    await page.goto("/product/the-oxford"); await page.waitForLoadState("networkidle");
    const s9 = page.getByRole("button", { name: "Size 9" }); await s9.focus(); await page.keyboard.press("Enter");
    await expect(s9).toHaveAttribute("aria-pressed", "true");
  });
});

for (const [name, vp] of Object.entries({ desktop: VIEWPORTS.desktop, mobile: VIEWPORTS.mobile })) {
  test.describe(`admin a11y @ ${name}`, () => {
    test.use({ viewport: vp });
    test.beforeAll(async () => { await ensureUsers(); });
    for (const route of ["/admin/login", ...ADMIN]) {
      test(`${route}`, async ({ page }) => {
        if (route !== "/admin/login") { await page.goto("/admin/login"); await page.getByLabel("Email").fill(USERS.admin); await page.getByLabel("Password").fill(PASSWORD); await page.getByRole("button", { name: "Sign in" }).click(); await expect(page).toHaveURL(/admin$/); }
        await page.goto(route); await page.waitForLoadState("networkidle"); await page.waitForTimeout(500);
        const vs = await scan(page);
        expect(summarise(vs.filter((v) => v.impact === "critical" || v.impact === "serious" || v.impact === "moderate")), `${name} ${route}`).toEqual([]);   // admin has NO allowances, contrast included
      });
    }
    test("admin dialogs: Escape closes, focus is inside, no violations", async ({ page }) => {
      await page.goto("/admin/login"); await page.getByLabel("Email").fill(USERS.admin); await page.getByLabel("Password").fill(PASSWORD); await page.getByRole("button", { name: "Sign in" }).click(); await expect(page).toHaveURL(/admin$/);
      await page.goto("/admin/collections"); await page.getByRole("button", { name: "+ New collection" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      expect(summarise(await scan(page))).toEqual([]);
      await page.keyboard.press("Escape"); await expect(page.getByRole("dialog")).toHaveCount(0);
    });
  });
}

test.afterAll(() => { if (report.length) console.log("STOREFRONT CONTRAST (report-only):\n" + [...new Set(report)].join("\n")); });
