// Aggregates axe violations by rule across pages/viewports (diagnostic; the pass/fail suite is tests/e2e/a11y.spec.ts).
import { chromium } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
const BASE = process.env.APP_URL ?? "http://localhost:3000";
const store = ["/", "/shop/all", "/product/the-oxford", "/about", "/journal", "/article/leather", "/size", "/contact", "/account", "/checkout", "/wishlist"];
const admin = ["/admin", "/admin/products", "/admin/products/new", "/admin/inventory", "/admin/collections", "/admin/homepage", "/admin/pages", "/admin/journal", "/admin/navigation", "/admin/media", "/admin/settings", "/admin/users", "/admin/audit", "/admin/orders", "/admin/emails"];
const agg = new Map();
const add = (scope, vp, route, vs) => { for (const v of vs) { const k = `${scope}|${v.id}|${v.impact}`; const e = agg.get(k) ?? { n: 0, pages: new Set(), sample: v.nodes[0]?.html?.slice(0, 120), help: v.help }; e.n += v.nodes.length; e.pages.add(`${vp}:${route}`); agg.set(k, e); } };
const b = await chromium.launch();
for (const [vp, size] of Object.entries({ desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844 } })) {
  const ctx = await b.newContext({ viewport: size, baseURL: BASE }); const page = await ctx.newPage();
  for (const r of store) { await page.goto(r); await page.waitForLoadState("networkidle"); add("store", vp, r, (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"]).analyze()).violations); }
  await page.goto("/admin/login"); add("admin", vp, "/admin/login", (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"]).analyze()).violations);
  await page.getByLabel("Email").fill("admin@richco.test"); await page.getByLabel("Password").fill("Local-Test-Passw0rd!"); await page.getByRole("button", { name: "Sign in" }).click(); await page.waitForURL(/admin$/);
  for (const r of admin) { await page.goto(r); await page.waitForLoadState("networkidle"); await page.waitForTimeout(400); add("admin", vp, r, (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"]).analyze()).violations); }
  await ctx.close();
}
await b.close();
for (const [k, e] of [...agg].sort()) console.log(`${k}  nodes=${e.n} pages=${e.pages.size}\n    ${e.help}\n    e.g. ${e.sample}`);
