import { expect, test, type Page } from "@playwright/test";
import { USERS, api, ensureUsers, service, token } from "../api/helpers";
import { PASSWORD } from "../api/jar";

/** Homepage hero titles through the real Admin UI and the live storefront (desktop + mobile). Mutates the homepage, so it runs in the content-mutations project. */
test.describe.configure({ mode: "serial" });
const BASE = process.env.APP_URL ?? "http://localhost:3000";
type Sec = { type: string; variant?: string; title?: string; [k: string]: unknown };
let snapshot: Sec[] = [], seo: { title: string; seo_title: string | null; seo_description: string | null } | null = null, pageId = "";
const store = (path: string) => fetch(BASE + path).then(async (r) => ({ status: r.status, text: await r.text() }));
const eventually = async (path: string, pred: (t: string) => boolean) => {
  const end = Date.now() + 40000; let last = "";
  while (Date.now() < end) { const r = await store(path); last = `HTTP ${r.status}`; if (pred(r.text)) return; await new Promise((x) => setTimeout(x, 500)); }
  throw new Error(`storefront ${path} did not reflect the change within 40 s (last: ${last})`);
};
const hero = (v: "desktop" | "mobile") => snapshot.find((s) => s.type === "hero" && s.variant === v)!;

async function signIn(page: Page) {
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill(USERS.admin); await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click(); await expect(page).toHaveURL(/\/admin$/);
}
const openSection = async (page: Page, name: RegExp) => { const b = page.getByRole("button", { name }); if ((await b.getAttribute("aria-expanded")) !== "true") await b.click(); };
const DESK = /Hero banner \(desktop\)/, MOB = /Hero banner \(mobile\)/;
const title = (page: Page) => page.getByLabel("Title", { exact: true }).first();
async function publishViaApi(d: string, m: string) {
  const a = api(await token(USERS.admin));
  const cur = (await service.from("pages").select("version").eq("id", pageId).single()).data!;
  const secs = snapshot.map((s) => (s.type === "hero" ? { ...s, title: s.variant === "desktop" ? d : m } : s));
  const r = await a(`/api/admin/content/pages/${pageId}`, { method: "PUT", json: { version: cur.version, draft: { sections: secs } } });
  expect(r.status).toBe(200);
  expect((await a(`/api/admin/content/pages/${pageId}/publish`, { method: "POST", json: { version: r.body.version } })).status).toBe(200);
}

test.beforeAll(async () => {
  await ensureUsers();
  const row = (await service.from("pages").select("id, title, seo_title, seo_description, sections").eq("slug", "home").single()).data!;
  pageId = row.id; snapshot = row.sections as Sec[]; seo = { title: row.title, seo_title: row.seo_title, seo_description: row.seo_description };
});
test.afterAll(async () => {
  const a = api(await token(USERS.admin));
  await a(`/api/admin/content/pages/${pageId}/draft`, { method: "DELETE" });
  const cur = (await service.from("pages").select("version").eq("id", pageId).single()).data!;
  const d = await a(`/api/admin/content/pages/${pageId}`, { method: "PUT", json: { version: cur.version, draft: { sections: snapshot } } });
  if (d.status === 200) await a(`/api/admin/content/pages/${pageId}/publish`, { method: "POST", json: { version: d.body.version } });
});

test("editor: live character counter, 40-character limit, required, and a clear message instead of saving", async ({ page }) => {
  await signIn(page); await page.goto("/admin/homepage"); await openSection(page, DESK);
  await title(page).fill("NEW COLLECTION");
  await expect(page.getByText("14 / 40 characters")).toBeVisible();
  await title(page).fill("A".repeat(55));
  await expect(title(page)).toHaveValue("A".repeat(40));                                  // cannot type past the limit
  await expect(page.getByText("40 / 40 characters")).toBeVisible();
  await title(page).fill("   ");
  await expect(page.getByText(/0 \/ 40 characters — required/)).toBeVisible();
  await expect(title(page)).toHaveAttribute("aria-invalid", "true");
  let saved = false; page.on("request", (r) => { if (r.method() === "PUT" && r.url().includes("/api/admin/content/pages/")) saved = true; });
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.locator(".adm-box.bad")).toContainText("desktop hero title must be 1–40 characters");
  expect(saved).toBe(false);
});

test("same-title checkbox never overwrites mobile content silently; mirrors only while ticked", async ({ page }) => {
  await signIn(page); await page.goto("/admin/homepage");
  await openSection(page, MOB); await title(page).fill("QA MOBILE KEEP");
  await openSection(page, DESK); await title(page).fill("QA DESK ONE");
  const box = page.getByLabel("Use the same title for mobile");
  await box.click();                                                                     // mobile already has different content -> must ask
  await expect(page.getByRole("dialog")).toContainText("QA MOBILE KEEP");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(box).not.toBeChecked();
  await openSection(page, MOB); await expect(title(page)).toHaveValue("QA MOBILE KEEP");    // untouched
  await openSection(page, DESK); await box.click();
  await page.getByRole("button", { name: "Replace mobile title" }).click();
  await expect(box).toBeChecked();
  await title(page).fill("QA DESK TWO");                                                  // mirrors while ticked
  await openSection(page, MOB); await expect(title(page)).toHaveValue("QA DESK TWO");
  await expect(page.getByText(/follows the desktop title/)).toBeVisible();
  await openSection(page, DESK); await box.uncheck();
  await title(page).fill("QA DESK THREE");                                                // no longer mirrored
  await openSection(page, MOB); await expect(title(page)).toHaveValue("QA DESK TWO");
});

test("different desktop/mobile titles: draft + preview first, live only after publishing; other fields untouched", async ({ page }) => {
  await signIn(page); await page.goto("/admin/homepage");
  await openSection(page, DESK); await title(page).fill("QA DESKTOP HERO");
  await openSection(page, MOB); await title(page).fill("QA MOBILE HERO");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.locator(".adm-toast").last()).toContainText("Draft saved");
  expect((await store("/")).text).not.toContain("QA DESKTOP HERO");                       // not live yet
  const preview = await page.context().newPage();
  await preview.setViewportSize({ width: 1440, height: 900 });
  await preview.goto("/api/preview?path=/");                                             // draft preview for the signed-in editor
  await expect(preview.locator(".heroDesktop h1")).toHaveText("QA DESKTOP HERO");
  await preview.setViewportSize({ width: 390, height: 844 });
  await expect(preview.locator(".mHeroTitle")).toHaveText("QA MOBILE HERO");
  await preview.close();
  await page.getByRole("button", { name: "Publish changes" }).click();
  await expect(page.locator(".adm-toast").last()).toContainText("Published");
  await eventually("/", (t) => t.includes("QA DESKTOP HERO") && t.includes("QA MOBILE HERO"));
  const live = (await service.from("pages").select("sections").eq("id", pageId).single()).data!.sections as Sec[];
  const strip = (xs: Sec[]) => xs.map((s) => (s.type === "hero" ? { ...s, title: "-" } : s));
  expect(strip(live)).toEqual(strip(snapshot));                                          // images, alt, kicker, links, buttons, all other sections preserved
  expect(live.find((s) => s.type === "hero" && s.variant === "mobile")!.alt).toBe(hero("mobile").alt);
});

for (const [name, w, h] of [["desktop", 1440, 900], ["tablet", 820, 1180], ["mobile", 390, 844]] as const) {
  test(`storefront shows the published titles and stays responsive at ${name} (long and unbroken 40-char titles)`, async ({ browser }) => {
    for (const t of ["QA DESKTOP HERO", "EXTRAORDINARY LEATHER COLLECTION 26", "W".repeat(40)]) {
      await publishViaApi(t, t);
      await eventually("/", (html) => html.includes(t));
      const ctx = await browser.newContext({ viewport: { width: w, height: h } }); const page = await ctx.newPage();
      await page.goto("/", { waitUntil: "networkidle" });
      const el = page.locator(w >= 820 ? ".heroDesktop h1" : ".mHeroTitle");
      await expect(el).toHaveText(t);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} "${t}" horizontal overflow`).toBe(true);
      const b = (await el.boundingBox())!;
      expect(b.x, `${name} "${t}" left edge`).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width, `${name} "${t}" right edge`).toBeLessThanOrEqual(w + 1);
      await ctx.close();
    }
  });
}

test("RICHCO branding, product names, collection names, URLs and SEO are unchanged by hero titles", async ({ page }) => {
  await publishViaApi("NEW COLLECTION", "NEW COLLECTION");
  await eventually("/", (t) => t.includes("NEW COLLECTION"));
  const row = (await service.from("pages").select("title, seo_title, seo_description").eq("id", pageId).single()).data!;
  expect(row).toEqual(seo);
  const products = (await service.from("products").select("slug, name").eq("status", "published").order("sort_order").limit(5)).data!;
  await page.goto("/", { waitUntil: "networkidle" });
  await expect(page.locator("header .brand img").first()).toHaveAttribute("alt", "RICHCO");   // header
  await expect(page.locator("footer").first()).toContainText("RICHCO");                        // footer
  await expect(page).toHaveTitle(/RICHCO/);
  await page.goto("/shop/all");
  for (const p of products) {
    await expect(page.locator(`a[href="/product/${p.slug}"]`).first()).toBeAttached();
    await expect(page.getByText(p.name, { exact: true }).first()).toBeAttached();
  }
  await page.goto("/account"); await expect(page.locator("footer").first()).toContainText("RICHCO");
  expect(await page.locator("body").innerText()).not.toContain("NEW COLLECTION");              // hero title does not leak elsewhere
  await signIn(page); await expect(page.locator(".adm-brand")).toContainText("RICHCO");         // admin identity
});
