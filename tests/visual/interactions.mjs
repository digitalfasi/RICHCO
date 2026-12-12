// Interaction parity: V23 prototype vs app for hover/drawer/overlay/menu/filter states. Usage: node tests/visual/interactions.mjs <outDir>
import { chromium } from "@playwright/test";
import { PNG } from "pngjs";
import pixelmatch from "pixelmatch";
import { mkdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import path from "node:path";

const out = process.argv[2] ?? "visual-out/interactions";
mkdirSync(out, { recursive: true });
const proto = pathToFileURL(path.resolve("prototype/index.html")).href;
const app = process.env.APP_URL ?? "http://localhost:3000";
const VP = { desktop: [1440, 900], tablet: [820, 1180], mobile: [390, 844] };
const bag = 'button[aria-label="Shopping bag"]';
const addToCart = async (p) => { await p.locator(".buy").first().click(); await p.waitForTimeout(1900); };

// [name, protoHash, appRoute, viewports, steps]
const S = [
  ["hover-card", "#shop/all", "/shop/all", ["desktop"], async (p) => { await p.locator(".productCard .productMedia").nth(1).hover(); }],
  ["heart-saved", "#shop/all", "/shop/all", ["desktop", "mobile"], async (p) => { await p.locator(".productCard .heart").first().click(); await p.waitForTimeout(800); }],
  ["filter-women", "#shop/all", "/shop/all", ["desktop"], async (p) => { await p.locator('.filters input[type="checkbox"]').nth(1).check(); }],
  ["sort-low", "#shop/all", "/shop/all", ["desktop", "mobile"], async (p) => { await p.locator("select.sort").selectOption("low"); }],
  ["pdp-size-9", "#product/the-oxford", "/product/the-oxford", ["desktop", "mobile"], async (p) => { await p.locator(".sizes .size", { hasText: /^9$/ }).click(); }],
  ["search-open", "#home", "/", ["desktop", "tablet", "mobile"], async (p) => { await p.locator('button[aria-label="Search"]').click(); }],
  ["search-query", "#home", "/", ["desktop", "mobile"], async (p) => { await p.locator('button[aria-label="Search"]').click(); await p.locator(".searchInput").fill("loafer"); await p.waitForTimeout(800); }],
  ["cart-empty", "#home", "/", ["desktop", "mobile"], async (p) => { await p.locator(bag).click(); }],
  ["cart-filled", "#product/the-oxford", "/product/the-oxford", ["desktop", "tablet", "mobile"], async (p) => { await addToCart(p); await p.locator(bag).click(); }],
  ["cart-qty-plus", "#product/the-oxford", "/product/the-oxford", ["desktop"], async (p) => { await addToCart(p); await p.locator(bag).click(); await p.locator(".qty button").last().click(); await p.waitForTimeout(600); }],
  ["toast-added", "#product/the-oxford", "/product/the-oxford", ["desktop"], async (p) => { await p.locator(".buy").first().click(); await p.waitForTimeout(400); }],
  ["mobile-menu", "#home", "/", ["mobile"], async (p) => { await p.locator(".mobileMenuBtn").click(); }],
  ["mobile-filter", "#shop/all", "/shop/all", ["mobile", "tablet"], async (p) => { await p.locator(".mobileFilter").click(); }],
];

const browser = await chromium.launch();
const rows = [];
async function run(ctxOpts, url, steps) {
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: "networkidle" });
  await page.addStyleTag({ content: "*{animation:none!important;transition:none!important;scroll-behavior:auto!important}" });
  await page.evaluate(async () => { const s = Math.max(300, window.innerHeight * 0.8); for (let y = 0; y < document.documentElement.scrollHeight + s; y += s) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 100)); } window.scrollTo(0, 0); });
  await page.waitForTimeout(600);
  await steps(page);
  await page.waitForTimeout(500);
  const buf = await page.screenshot({ fullPage: false });
  await ctx.close();
  return buf;
}
for (const [name, hash, route, vps, steps] of S) {
  for (const vp of vps) {
    const [width, height] = VP[vp];
    const o = { viewport: { width, height } };
    const a = await run(o, proto + hash, steps);
    const b = await run(o, app + route, steps);
    writeFileSync(`${out}/${vp}-${name}-proto.png`, a); writeFileSync(`${out}/${vp}-${name}-app.png`, b);
    const A = PNG.sync.read(a), B = PNG.sync.read(b), diff = new PNG({ width, height });
    const n = pixelmatch(A.data, B.data, diff.data, width, height, { threshold: 0.1 });
    writeFileSync(`${out}/${vp}-${name}-diff.png`, PNG.sync.write(diff));
    rows.push(`${vp.padEnd(8)} ${name.padEnd(15)} diff ${(100 * n / (width * height)).toFixed(2)}%`);
  }
}
await browser.close();
console.log(rows.join("\n"));