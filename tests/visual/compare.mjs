// Visual parity check: original V23 prototype vs migrated app. Usage: node tests/visual/compare.mjs <outDir>
import { chromium } from "@playwright/test";
import { PNG } from "pngjs";
import pixelmatch from "pixelmatch";
import { mkdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import path from "node:path";

const out = process.argv[2] ?? "visual-out";
mkdirSync(out, { recursive: true });
const proto = pathToFileURL(path.resolve("prototype/index.html")).href;
const app = process.env.APP_URL ?? "http://localhost:3000";
const viewports = { desktop: [1440, 900], tablet: [820, 1180], mobile: [390, 844] };
const routes = [
  ["home", "#home", "/"], ["shop-all", "#shop/all", "/shop/all"], ["shop-men", "#shop/men", "/shop/men"],
  ["pdp-oxford", "#product/the-oxford", "/product/the-oxford"], ["pdp-signature", "#product/the-signature", "/product/the-signature"],
  ["about", "#about", "/about"], ["journal", "#journal", "/journal"], ["article", "#article/rotation", "/article/rotation"],
  ["size", "#size", "/size"], ["contact", "#contact", "/contact"], ["account", "#account", "/account"], ["craft", "#craftsmanship", "/craftsmanship"],
];
const only = process.env.ONLY?.split(",");
const browser = await chromium.launch();
const rows = [];
async function settle(page) {
  // lazy images only load near the viewport: scroll through the page, then wait for every RENDERED image
  await page.evaluate(async () => {
    const step = Math.max(300, window.innerHeight * 0.8);
    for (let y = 0; y < document.documentElement.scrollHeight + step; y += step) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); }
    window.scrollTo(0, 0);
    const rendered = [...document.images].filter((i) => i.getClientRects().length > 0);
    await Promise.all(rendered.map((i) => (i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; }))));
  });
}async function shot(page, url, file) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.addStyleTag({ content: "*{animation:none!important;transition:none!important;scroll-behavior:auto!important}" });
  await settle(page);
  await page.waitForTimeout(300);
  await page.screenshot({ path: file, fullPage: true });
  return PNG.sync.read((await import("node:fs")).readFileSync(file));
}
for (const [vp, [w, h]] of Object.entries(viewports)) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const page = await ctx.newPage();
  for (const [name, hash, route] of routes) {
    if (only && !only.includes(name)) continue;
    const a = await shot(page, proto + hash, `${out}/${vp}-${name}-proto.png`);
    const b = await shot(page, app + route, `${out}/${vp}-${name}-app.png`);
    const W = Math.min(a.width, b.width), H = Math.min(a.height, b.height);
    const crop = (img) => { const p = new PNG({ width: W, height: H }); PNG.bitblt(img, p, 0, 0, W, H, 0, 0); return p; };
    const diff = new PNG({ width: W, height: H });
    const n = pixelmatch(crop(a).data, crop(b).data, diff.data, W, H, { threshold: 0.1 });
    writeFileSync(`${out}/${vp}-${name}-diff.png`, PNG.sync.write(diff));
    rows.push(`${vp.padEnd(8)} ${name.padEnd(14)} proto ${a.width}x${a.height}  app ${b.width}x${b.height}  diff ${(100 * n / (W * H)).toFixed(2)}%`);
  }
  await ctx.close();
}
await browser.close();
console.log(rows.join("\n"));
