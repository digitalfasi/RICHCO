import { expect, test, type Page } from "@playwright/test";
import { USERS, api, ensureUsers, service, token } from "../api/helpers";
import { PASSWORD } from "../api/jar";

test.describe.configure({ mode: "serial" });

let homeSnapshot: unknown;
const uploadedMediaIds: string[] = [];

async function signInAdmin(page: Page) {
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill(USERS.admin);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/admin$/, { timeout: 15000 });
}

test.beforeAll(async () => {
  await ensureUsers();
  const { data } = await service.from("pages").select("sections").eq("slug", "home").single();
  homeSnapshot = data!.sections;
});

test.afterAll(async () => {
  const admin = api(await token(USERS.admin));
  const home = await service.from("pages").select("id,version").eq("slug", "home").single();
  if (home.data) {
    const d = await admin(`/api/admin/content/pages/${home.data.id}`, {
      method: "PUT",
      json: { version: home.data.version, draft: { sections: homeSnapshot } },
    });
    if (d.status === 200) {
      await admin(`/api/admin/content/pages/${home.data.id}/publish`, {
        method: "POST",
        json: { version: d.body.version },
      });
    }
  }
  for (const id of uploadedMediaIds) {
    await admin(`/api/admin/media/${id}`, { method: "DELETE" });
  }
});

test("Journal listing shows thumbnails and editor provides Preview, Replace image, and Delete image", async ({ page }) => {
  await signInAdmin(page);
  await page.goto("/admin/journal");
  const img = page.locator("article img").first();
  await expect(img).toBeVisible();
  expect(await img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);

  await page.locator("article a", { hasText: "Edit article" }).first().click();
  await expect(page).toHaveURL(/\/admin\/journal\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("button", { name: "Preview", exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Replace image" }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete image" }).first()).toBeVisible();
});

test("Pages & Menus shows visual image previews with Replace and Delete actions", async ({ page }) => {
  await signInAdmin(page);
  await page.goto("/admin/pages");
  await page.getByRole("row", { name: /About/i }).getByRole("link", { name: "Edit" }).click();
  await expect(page).toHaveURL(/\/admin\/pages\/[0-9a-f-]{36}$/);
  await page.getByRole("button", { name: /1\./ }).click();
  await expect(page.getByRole("button", { name: "Preview", exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Replace image" }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete image" }).first()).toBeVisible();
});

test("Dashboard Out-of-stock sizes KPI immediately shows out-of-stock variants without manual search", async ({ page }) => {
  await signInAdmin(page);
  const card = page.locator("a.adm-stat", { hasText: "Out-of-stock sizes" });
  const kpiCount = Number(await card.locator("b").innerText());
  await card.click();
  await expect(page).toHaveURL(/\/admin\/inventory\?stock=out/);
  await expect(page.getByLabel("Filter stock level")).toHaveValue("out");
  if (kpiCount > 0) {
    const rows = page.locator("table.adm-t tbody tr");
    await expect(rows).toHaveCount(kpiCount);
    await expect(rows.first()).toContainText("0");
  }
});

test("Media API validates MP4/WebM signatures and rejects invalid files", async () => {
  const adminTok = await token(USERS.admin);
  const BASE = process.env.APP_URL ?? "http://localhost:3000";

  // Invalid signature rejected with 415
  const badForm = new FormData();
  badForm.set("bucket", "site-media");
  badForm.set("file", new File([new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])], "fake.mp4", { type: "video/mp4" }));
  const badRes = await fetch(`${BASE}/api/admin/media`, {
    method: "POST",
    headers: { Authorization: `Bearer ${adminTok}` },
    body: badForm,
  });
  expect(badRes.status).toBe(415);

  // Valid MP4 ftyp header accepted with 201
  const mp4Bytes = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
  const okForm = new FormData();
  okForm.set("bucket", "site-media");
  okForm.set("file", new File([mp4Bytes], "hero-loop.mp4", { type: "video/mp4" }));
  const okRes = await fetch(`${BASE}/api/admin/media`, {
    method: "POST",
    headers: { Authorization: `Bearer ${adminTok}` },
    body: okForm,
  });
  expect(okRes.status).toBe(201);
  const okJson = await okRes.json();
  expect(okJson.mime_type).toBe("video/mp4");
  uploadedMediaIds.push(okJson.id);
});

test("Homepage 7-banner cap, 4-second carousel rotation, and responsive desktop/tablet/mobile rendering", async ({ page }) => {
  const admin = api(await token(USERS.admin));
  const home = await service.from("pages").select("id,version").eq("slug", "home").single();
  const cleanSections = (homeSnapshot as Array<Record<string, unknown>>).map((s) =>
    s.type === "hero"
      ? {
          ...s,
          banners: [
            {
              id: "banner-1",
              media_type: "image",
              image: "site-media/editorial/richco-hero-clean.png",
              alt: "RICHCO premium leather footwear",
              kicker: "TIMELESS LEATHER",
              title: "NEW COLLECTION",
              buttons: [{ label: "Shop men →", href: "/shop/men", style: "white" }],
              status: "published",
            },
          ],
        }
      : s,
  );
  const d = await admin(`/api/admin/content/pages/${home.data!.id}`, {
    method: "PUT",
    json: { version: home.data!.version, draft: { sections: cleanSections } },
  });
  await admin(`/api/admin/content/pages/${home.data!.id}/publish`, {
    method: "POST",
    json: { version: d.body.version },
  });

  await signInAdmin(page);
  await page.goto("/admin/homepage");

  // Add banners up to 7 and verify cap
  for (let i = 1; i < 7; i++) {
    await page.getByRole("button", { name: "+ Add banner" }).click();
  }
  await expect(page.getByRole("button", { name: "+ Add banner" })).toBeDisabled();
  await expect(page.getByText("Maximum of 7 homepage banners reached")).toBeVisible();

  // Make banner #2 distinct with an image and remove banners 3..7 so we test 2 published banners rotating every 4s
  for (let i = 7; i >= 3; i--) {
    await page.locator(".adm-banner-slot").nth(i - 1).locator("button").first().click();
    await page.getByRole("button", { name: "Remove", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
  }

  await page.locator(".adm-banner-slot").nth(1).locator("button").first().click();
  await page.getByRole("button", { name: "+ Choose or upload image" }).click();
  await page.getByRole("dialog").locator("button:has(img)").first().click();
  await page.getByLabel("Banner title *").fill("SECOND SLIDE");
  await page.getByRole("button", { name: "Publish changes" }).click();
  await expect(page.locator(".adm-toast").last()).toContainText("published");

  // Verify 4s rotation and responsive layout at desktop, tablet, and mobile
  for (const vp of [
    { name: "desktop", width: 1280, height: 800 },
    { name: "tablet", width: 768, height: 1024 },
    { name: "mobile", width: 390, height: 844 },
  ]) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    const consoleErrors: string[] = [];
    const failedReqs: string[] = [];
    const onCon = (m: { type: () => string; text: () => string }) => { if (m.type() === "error") consoleErrors.push(m.text()); };
    const onFail = (req: { url: () => string; failure: () => { errorText: string } | null }) => {
      if (req.failure()?.errorText !== "net::ERR_ABORTED") failedReqs.push(`${req.url()} (${req.failure()?.errorText ?? "failed"})`);
    };
    page.on("console", onCon);
    page.on("requestfailed", onFail);

    await page.goto("/");
    await expect(page.locator(vp.width <= 767 ? ".mHeroTitle" : ".heroCopy h1")).not.toHaveText("SECOND SLIDE");
    await expect(page.locator(vp.width <= 767 ? ".mHeroTitle" : ".heroCopy h1")).toHaveText("SECOND SLIDE", { timeout: 6000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), vp.name).toBe(true);
    expect(consoleErrors, `${vp.name} console errors`).toEqual([]);
    expect(failedReqs, `${vp.name} failed requests`).toEqual([]);

    page.off("console", onCon);
    page.off("requestfailed", onFail);
  }
});
