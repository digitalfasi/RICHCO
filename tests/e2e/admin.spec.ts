import { expect, test, type Page } from "@playwright/test";
import { PNG_1PX, USERS, api, ensureUsers, service, token } from "../api/helpers";
import { PASSWORD, createCustomer, deleteUsers } from "../api/jar";

test.describe.configure({ mode: "serial" });
const BASE = process.env.APP_URL ?? "http://localhost:3000";
let homeSnapshot: unknown; let mobileHeroTitleBefore = "";
const CUST = "qa-ui-customer@richco.test", PROMO = "qa-ui-promote@richco.test";

async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill(email); await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}
const signInOk = async (page: Page, email: string) => { await signIn(page, email); await expect(page).toHaveURL(/\/admin$/); };
const store = (path: string) => fetch(BASE + path).then(async (r) => ({ status: r.status, text: await r.text() }));
const eventually = async (path: string, pred: (t: string, s: number) => boolean) => {
  let last = "no response";
  const end = Date.now() + 40000;
  while (Date.now() < end) {
    const r = await store(path); last = `HTTP ${r.status}, ${r.text.length} bytes`;
    if (pred(r.text, r.status)) return;
    await new Promise((x) => setTimeout(x, 500));
  }
  throw new Error(`storefront ${path} did not reflect the change within 40 s (last: ${last})`);
};

test.beforeAll(async () => {
  await ensureUsers(); await deleteUsers("qa-ui-"); await createCustomer(CUST); await createCustomer(PROMO);
  homeSnapshot = (await service.from("pages").select("sections").eq("slug", "home").single()).data!.sections;
});
test.afterAll(async () => {
  // restore the demo homepage exactly (through the real API so caches refresh), then remove test data
  const admin = api(await token(USERS.admin));
  const home = await service.from("pages").select("id,version").eq("slug", "home").single();
  const d = await admin(`/api/admin/content/pages/${home.data!.id}`, { method: "PUT", json: { version: home.data!.version, draft: { sections: homeSnapshot } } });
  if (d.status === 200) await admin(`/api/admin/content/pages/${home.data!.id}/publish`, { method: "POST", json: { version: d.body.version } });
  await service.from("products").delete().like("slug", "qa-ui-%");
  await service.from("journal_articles").delete().like("slug", "qa-ui-%");
  await service.from("navigation_items").delete().like("label", "QA UI%");
  await service.from("banners").delete().like("message", "QA UI%");
  await service.from("settings").update({ value: null }).eq("key", "shipping.free_threshold_paise");
  await deleteUsers("qa-ui-");
});

test.describe("access control", () => {
  test("signed-out visitors are redirected to the admin login", async ({ page }) => {
    await page.goto("/admin/products");
    await expect(page).toHaveURL(/\/admin\/login/);
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  });

  test("customers cannot enter the admin (login and direct access)", async ({ page }) => {
    await signIn(page, CUST);
    await expect(page).toHaveURL(/\/admin\/login\?denied=1/);
    await expect(page.getByText("does not have admin access")).toBeVisible();
    await page.goto("/admin/products");
    await expect(page).toHaveURL(/\/admin\/login/);
    expect((await page.request.get("/api/admin/products")).status()).toBe(403);
  });

  test("wrong password is rejected with a generic message", async ({ page }) => {
    await signIn(page, USERS.staff, "Wrong-Passw0rd!!");
    await expect(page.getByText("Email or password is incorrect.")).toBeVisible();
  });

  test("staff see the CMS but not Team & Roles or Activity Log; restricted settings are locked", async ({ page }) => {
    await signInOk(page, USERS.staff);
    const nav = page.locator("aside.adm-side");
    for (const n of ["Products", "Inventory", "Collections", "Homepage & Banners", "Pages & Menus", "Journal", "Media Library", "Settings"]) await expect(nav.getByRole("link", { name: n })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Navigation" })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "Team & Roles" })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "Activity Log" })).toHaveCount(0);
    await page.goto("/admin/users");
    await expect(page.getByText("Only administrators can manage users")).toBeVisible();
    await page.goto("/admin/settings");
    await expect(page.getByLabel("shipping.free_threshold_paise")).toBeDisabled();
    await expect(page.getByLabel("contact.hours")).toBeEnabled();
  });

  test("admins see everything", async ({ page }) => {
    await signInOk(page, USERS.admin);
    const nav = page.locator("aside.adm-side");
    await expect(nav.getByRole("link", { name: "Team & Roles" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Activity Log" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    await expect(page.getByText("Published products")).toBeVisible();
  });
});

test.describe("product lifecycle through the UI (staff)", () => {
  const SLUG = "qa-ui-boot";
  test("create -> publish -> appears on storefront; edit price/description; images; stock; unpublish; delete", async ({ page }) => {
    await signInOk(page, USERS.staff);
    await page.goto("/admin/products/new");
    await page.getByLabel("Product name *").fill("QA UI Boot");
    await expect(page.getByLabel("URL slug *")).toHaveValue(SLUG);
    await page.getByLabel("Price (₹) *").fill("5999");
    await page.getByLabel("Description").fill("First UI description.");
    await page.getByRole("tab", { name: /Collections/ }).click();
    await page.getByLabel(/^Formal/).check();
    await page.getByRole("tab", { name: /Images/ }).click();
    await page.getByRole("button", { name: "+ Add image" }).click();
    await page.locator(".adm-mi").first().click();
    await expect(page.getByText(/#1 ·/)).toBeVisible();
    await page.getByRole("tab", { name: /Sizes/ }).click();
    await page.getByRole("button", { name: "+ Add size" }).click();
    await page.getByLabel("Size 1").fill("9"); await page.getByLabel("SKU 1").fill("QAUI-9"); await page.getByLabel("Stock 1").fill("3");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/products\/[0-9a-f-]{36}$/);
    await expect(page.getByText("draft", { exact: true }).first()).toBeVisible();

    // draft is not public
    expect((await store(`/product/${SLUG}`)).status).toBe(404);

    await page.getByRole("button", { name: "Publish" }).click();
    await expect(page.locator(".adm-toast").last()).toContainText("Published");
    await eventually(`/product/${SLUG}`, (t, s) => s === 200 && t.includes("QA UI Boot") && t.includes("5,999"));
    await eventually("/shop/formal", (t) => t.includes("QA UI Boot"));

    // edit price + description
    await page.getByRole("tab", { name: "Details" }).click();
    await page.getByLabel("Price (₹) *").fill("6499"); await page.getByLabel("Description").fill("Second UI description.");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.locator(".adm-toast").last()).toContainText("Saved");
    await eventually(`/product/${SLUG}`, (t) => t.includes("6,499") && t.includes("Second UI description.") && !t.includes("5,999"));

    // replace image: remove the first, add another
    await page.getByRole("tab", { name: /Images/ }).click();
    const first = (await page.getByText(/#1 · /).textContent()) ?? "";
    await page.getByRole("button", { name: "Remove image" }).click();
    await page.getByRole("button", { name: "+ Add image" }).click();
    await page.locator(".adm-mi").nth(2).click();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.locator(".adm-toast").last()).toContainText("Saved");
    const now = (await page.getByText(/#1 · /).textContent()) ?? "";
    expect(now).not.toBe(first);

    // inventory adjust (+2) from the Inventory module
    await page.goto("/admin/inventory");
    await page.getByLabel("Search inventory").fill("QAUI-9");
    await page.getByRole("row", { name: /QAUI-9/ }).getByRole("button", { name: "Adjust" }).click();
    await page.getByLabel("Change (+ add / − remove)").fill("2"); await page.getByLabel("Reason").fill("UI test delivery");
    const applied = page.waitForResponse((r) => r.request().method() !== "GET" && r.url().includes("/api/admin/inventory"), { timeout: 30000 });
    await page.getByRole("button", { name: "Apply" }).click();
    expect((await applied).ok()).toBe(true);
    await expect(page.getByRole("row", { name: /QAUI-9/ })).toContainText("5", { timeout: 20000 });   // list refreshes after the (possibly slow, under suite load) write
    expect((await service.from("inventory_adjustments").select("reason").eq("reason", "UI test delivery")).data).toHaveLength(1);

    // unpublish -> gone
    await page.goto("/admin/products");
    await page.getByLabel("Search products").fill("QA UI Boot");
    await page.getByRole("row", { name: /QA UI Boot/ }).getByRole("button", { name: "Unpublish" }).click();
    await expect(page.locator(".adm-toast").last()).toContainText("draft");
    await eventually(`/product/${SLUG}`, (_t, s) => s === 404);
    await eventually("/shop/formal", (t) => !t.includes("QA UI Boot"));

    // delete the draft (confirmation dialog)
    await page.getByRole("row", { name: /QA UI Boot/ }).getByRole("button", { name: "Delete" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await expect(page.getByText("No products found")).toBeVisible();
    expect((await service.from("products").select("id").eq("slug", SLUG)).data).toEqual([]);
  });

  test("publish is blocked with a clear message until the product is complete", async ({ page }) => {
    await signInOk(page, USERS.staff);
    await page.goto("/admin/products/new");
    await page.getByLabel("Product name *").fill("QA UI Incomplete"); await page.getByLabel("Price (₹) *").fill("1000");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/products\/[0-9a-f-]{36}$/);
    await page.getByRole("button", { name: "Publish" }).click();
    await expect(page.locator(".adm-box.bad")).toContainText(/still missing .*images.*variants.*collections/);
    expect((await store("/product/qa-ui-incomplete")).status).toBe(404);
  });
});

test.describe("website content through the UI (admin)", () => {
  test("homepage: edit the hero headline as a draft, publish, see it live; draft is not live before publishing", async ({ page }) => {
    await signInOk(page, USERS.admin);
    await page.goto("/admin/homepage");
    await page.getByRole("tab", { name: "All Sections" }).click();
    await page.getByRole("button", { name: /1\. Hero banner \(desktop\)/ }).click();
    mobileHeroTitleBefore = ((homeSnapshot as { type: string; variant?: string; title?: string }[]).find((x) => x.type === "hero" && x.variant === "mobile"))!.title!;
    await page.getByLabel("Title", { exact: true }).first().fill("QA UI HEADLINE");
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.locator(".adm-toast").last()).toContainText("Draft saved");
    expect((await store("/")).text).not.toContain("QA UI HEADLINE");                 // not live yet
    await page.getByRole("button", { name: "Publish changes" }).click();
    await expect(page.locator(".adm-toast").last()).toContainText("Published");
    await eventually("/", (t) => t.includes("QA UI HEADLINE"));
    // the mobile hero is edited independently and was NOT touched
    expect((await store("/")).text).toContain(mobileHeroTitleBefore);
  });

  test("homepage: add a showcase section with chosen products, reorder and remove it", async ({ page }) => {
    await signInOk(page, USERS.admin);
    await page.goto("/admin/homepage");
    await page.getByRole("tab", { name: "All Sections" }).click();
    await expect(page.getByRole("button", { name: /\b1\. / })).toBeVisible();            // sections have loaded
    const before = await page.getByRole("button", { name: /\b\d+\. / }).count();
    await page.getByLabel("Section type").selectOption({ label: "Product showcase (desktop rail)" });
    await page.getByRole("button", { name: "+ Add section" }).click();
    await expect(page.getByRole("button", { name: new RegExp(`\\b${before + 1}\\. Product showcase`) })).toBeVisible();
    await page.getByRole("button", { name: `Move section ${before + 1} up`, exact: true }).click();
    await page.getByRole("button", { name: `Move section ${before} down`, exact: true }).click();       // back to the end
    page.once("dialog", () => undefined);
    await page.getByRole("button", { name: "Remove", exact: true }).last().click();
    await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
    await expect(page.getByRole("button", { name: /\b\d+\. / })).toHaveCount(before);
  });

  test("navigation: add a header link and remove it", async ({ page }) => {
    await signInOk(page, USERS.staff);
    await page.goto("/admin/navigation");
    await page.getByRole("button", { name: "+ Add link" }).first().click();
    await page.getByLabel("Label *").fill("QA UI Link"); await page.getByLabel("Destination link *").fill("/about"); await page.getByLabel("Order").fill("9");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("cell", { name: "QA UI Link" })).toBeVisible();
    await eventually("/", (t) => t.includes("QA UI Link"));
    await page.getByRole("row", { name: /QA UI Link/ }).getByRole("button", { name: "Remove" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
    await eventually("/", (t) => !t.includes("QA UI Link"));
  });

  test("journal: Markdown is sanitised in preview and on the storefront; publish/unpublish", async ({ page }) => {
    await signInOk(page, USERS.staff);
    await page.goto("/admin/journal");
    await page.getByRole("button", { name: "+ New article" }).click();
    await page.getByLabel("Title").fill("QA UI Story");
    await page.getByRole("button", { name: /Create/ }).click();
    await expect(page).toHaveURL(/\/admin\/journal\/[0-9a-f-]{36}$/, { timeout: 15000 });
    await page.getByLabel("Article body").fill("Hello **world**\n\n<script>alert('x')</script>\n\n[bad](javascript:alert(1)) [good](https://example.com)");
    await expect(page.getByTestId("md-preview").locator("strong")).toHaveText("world");
    expect(await page.getByTestId("md-preview").locator("script").count()).toBe(0);
    expect(await page.getByTestId("md-preview").locator('a[href^="javascript:"]').count()).toBe(0);
    await page.getByRole("button", { name: "Publish", exact: true }).click();
    await expect(page.locator(".adm-toast").last()).toContainText("Published");
    await eventually("/article/qa-ui-story", (t, s) => s === 200 && t.includes("<strong>world</strong>") && !/<script>alert/i.test(t) && !/href="javascript:/i.test(t));
    await page.getByRole("button", { name: "Unpublish" }).click(); await page.getByRole("dialog").getByRole("button", { name: "Yes" }).click();
    await eventually("/article/qa-ui-story", (_t, s) => s === 404);
  });

  test("media library: upload, inspect usage, delete", async ({ page }) => {
    await signInOk(page, USERS.staff);
    await page.goto("/admin/media");
    await page.locator('input[type="file"]').setInputFiles({ name: "qa-ui-pixel.png", mimeType: "image/png", buffer: Buffer.from(PNG_1PX) });
    await expect(page.locator(".adm-toast").last()).toContainText("Uploaded");
    await page.getByLabel("Search media").fill("cms/");
    await page.locator(".adm-mi").first().click();
    await expect(page.getByText("Not used anywhere")).toBeVisible();
    await page.getByRole("button", { name: "Delete file" }).click();
    await page.getByRole("dialog").last().getByRole("button", { name: "Delete", exact: true }).click();
    await expect(page.locator(".adm-toast").last()).toContainText("File deleted");
    // a file that IS in use cannot be deleted
    await page.getByLabel("Search media").fill("richco-wordmark");
    await expect(page.locator(".adm-mi").first()).toContainText("richco-wordmark");
    await page.locator(".adm-mi").first().click();
    await expect(page.getByText(/In use:/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Delete file" })).toBeDisabled();
  });

  test("settings: staff edit contact text; admin sets the free-shipping threshold and it appears in the storefront top bar", async ({ page }) => {
    await signInOk(page, USERS.staff);
    await page.goto("/admin/settings");
    await page.getByLabel("contact.hours").fill("Mon–Fri · 9:00–17:00");
    await page.locator("div.adm-li", { hasText: "contact.hours" }).getByRole("button", { name: "Save" }).click();
    await expect(page.locator(".adm-toast").last()).toContainText("Saved");
    await page.getByLabel("contact.hours").fill("Mon–Sat · 10:00–18:00");
    await page.locator("div.adm-li", { hasText: "contact.hours" }).getByRole("button", { name: "Save" }).click();

    const adminApi = api(await token(USERS.admin));
    const liveLeft = (await service.from("banners").select("id,version").eq("placement", "topbar_left").eq("status", "published")).data ?? [];
    for (const b of liveLeft) expect((await adminApi(`/api/admin/content/banners/${b.id}`, { method: "PUT", json: { status: "draft", version: b.version } })).status).toBe(200);
    try {
      await page.request.post("/api/auth/logout", { data: {}, headers: { origin: BASE } });
      await signInOk(page, USERS.admin);
      await page.goto("/admin/settings");
      await page.getByLabel("shipping.free_threshold_paise").fill("7500");
      await page.locator("div.adm-li", { hasText: "shipping.free_threshold_paise" }).getByRole("button", { name: "Save" }).click();
      await expect(page.locator(".adm-toast").last()).toContainText("Saved");
      await eventually("/", (t) => t.includes("Complimentary shipping on orders above ₹ 7,500"));
      await page.getByLabel("shipping.free_threshold_paise").fill("");
      await page.locator("div.adm-li", { hasText: "shipping.free_threshold_paise" }).getByRole("button", { name: "Save" }).click();
      await eventually("/", (t) => !t.includes("Complimentary shipping on orders above"));
    } finally {
      for (const b of liveLeft) {
        const cur = (await service.from("banners").select("version").eq("id", b.id).single()).data;
        if (cur) expect((await adminApi(`/api/admin/content/banners/${b.id}`, { method: "PUT", json: { status: "published", version: cur.version } })).status).toBe(200);
      }
    }
  });

  test("users & roles: admin promotes a customer to staff (confirmation), cannot change own role; audit log records it", async ({ page }) => {
    await signInOk(page, USERS.admin);
    await page.goto("/admin/users");
    await page.getByLabel("Search users").fill("qa-ui-promote");
    await expect(page.getByRole("row")).toHaveCount(2);                              // header + the filtered user
    await page.getByLabel(`Role for ${PROMO}`).selectOption("staff");
    await page.getByRole("row", { name: /qa-ui-promote/ }).getByRole("button", { name: "Apply" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Change role" }).click();
    await expect(page.locator(".adm-toast").last()).toContainText("Role updated");
    expect((await service.from("user_roles").select("role").eq("user_id", (await service.auth.admin.listUsers({ perPage: 1000 })).data.users.find((u) => u.email === PROMO)!.id)).data).toEqual([{ role: "staff" }]);
    await page.getByLabel("Search users").fill("admin@richco.test");
    await expect(page.getByLabel(`Role for ${USERS.admin}`)).toBeVisible();
    await page.getByLabel(`Role for ${USERS.admin}`).selectOption("customer");
    await page.getByRole("row", { name: new RegExp(USERS.admin.replace(".", "\\.")) }).getByRole("button", { name: "Apply" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Change role" }).click();
    await expect(page.locator(".adm-toast").last()).toContainText("can’t change your own role");
    await page.goto("/admin/audit");
    await page.getByLabel("Filter area").selectOption("user_roles");
    await expect(page.getByRole("row").nth(1)).toContainText("admin@richco.test");
  });
});

test.describe("responsive admin", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test("mobile: sidebar opens via the menu button, no horizontal overflow on key pages", async ({ page }) => {
    await signInOk(page, USERS.admin);
    for (const p of ["/admin", "/admin/products", "/admin/inventory", "/admin/settings"]) {
      await page.goto(p);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), p).toBe(true);
    }
    await page.goto("/admin");
    await page.getByRole("button", { name: "Open menu" }).click();
    await page.locator("aside.adm-side").getByRole("link", { name: "Products" }).click();
    await expect(page).toHaveURL(/\/admin\/products/);
  });
});
