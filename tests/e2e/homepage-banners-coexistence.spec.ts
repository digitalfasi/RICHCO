import { expect, test, type Page } from "@playwright/test";
import { USERS, api, ensureUsers, service, token } from "../api/helpers";
import { PASSWORD } from "../api/jar";

test.describe.configure({ mode: "serial" });

let homeSnapshot: unknown;
const videoPath = "site-media/cms/b3978c22-4287-4b0c-88ad-5ae8dd5de622.mp4";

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
});

async function publishAndWait(page: Page) {
  const pubPromise = page.waitForResponse((r) => r.url().includes("/publish") && r.request().method() === "POST");
  await page.getByRole("button", { name: "Publish changes" }).click();
  const res = await pubPromise;
  expect(res.status()).toBe(200);
  await expect(page.locator(".adm-toast").last()).toContainText("published");
}

test("Image and video banners coexist independently, with no video fallback image and polished empty states", async ({ page }) => {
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

  // Banner #1 is image; add Banner #2 as video and verify no fallback image UI exists
  await page.getByRole("button", { name: "+ Add banner" }).click();
  await expect(page.getByText("No Banner Available").first()).toBeVisible();
  await expect(page.getByText("Currently No Banner Available.").first()).toBeVisible();
  await expect(page.getByText("Optional")).toHaveCount(0);

  await page.getByLabel("Banner media type").selectOption("video");
  await expect(page.getByText(/Poster \/ fallback image/i)).toHaveCount(0);
  await page.getByRole("button", { name: "+ Choose or upload video" }).click();
  await page.getByRole("dialog").locator("button:has(video)").first().click();
  await page.getByLabel("Banner title *").fill("VIDEO HERO");
  await publishAndWait(page);

  // Scenario 3 & 4: Edit image banner #1 -> video banner #2 unchanged; edit video banner #2 -> image banner #1 unchanged
  await page.locator(".adm-banner-slot").nth(0).locator("button").first().click();
  await page.getByLabel("Banner title *").fill("IMAGE HERO");
  await publishAndWait(page);

  await expect(page.locator(".adm-banner-slot").nth(0)).toContainText("IMAGE HERO");
  await expect(page.locator(".adm-banner-slot").nth(0)).toContainText("Image");
  await expect(page.locator(".adm-banner-slot").nth(1)).toContainText("VIDEO HERO");
  await expect(page.locator(".adm-banner-slot").nth(1)).toContainText("Video");

  // Scenario 2: Add a 3rd banner (image) after video banner
  await page.getByRole("button", { name: "+ Add banner" }).click();
  await page.getByRole("button", { name: "+ Choose or upload image" }).click();
  await page.getByRole("dialog").locator("button:has(img)").first().click();
  await page.getByLabel("Banner title *").fill("THIRD IMAGE");

  // Scenario 7: Add a 4th banner with no media and publish -> Admin shows empty state, storefront skips it
  await page.getByRole("button", { name: "+ Add banner" }).click();
  await page.getByLabel("Banner title *").fill("EMPTY BANNER");
  await publishAndWait(page);

  // Storefront: verify 3 usable banners in order (IMAGE HERO -> VIDEO HERO -> THIRD IMAGE), empty banner skipped, no video poster
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  const dots = page.locator(".heroDots i");
  await expect(dots).toHaveCount(3);
  await expect(page.locator(".heroCopy h1")).toHaveText("IMAGE HERO");

  await dots.nth(1).click();
  await expect(page.locator(".heroCopy h1")).toHaveText("VIDEO HERO");
  const vid = page.locator(".heroDesktop video");
  await expect(vid).toBeVisible();
  expect(await vid.getAttribute("poster")).toBeNull();

  await dots.nth(2).click();
  await expect(page.locator(".heroCopy h1")).toHaveText("THIRD IMAGE");

  // Mobile viewport check
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator(".mHeroTitle")).toHaveText("IMAGE HERO");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});

test("Hiding a banner removes it from storefront while preserving Admin record; all-empty shows clean storefront empty state", async ({ page }) => {
  await signInAdmin(page);
  await page.goto("/admin/homepage");

  // Hide banner #2 (VIDEO HERO) and remove #3/#4 so only #1 (IMAGE HERO) is published -> single-banner V23 presentation (no carousel controls)
  await page.locator(".adm-banner-slot").nth(3).locator("button").first().click();
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();

  await page.locator(".adm-banner-slot").nth(2).locator("button").first().click();
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();

  await page.locator(".adm-banner-slot").nth(1).locator("button").first().click();
  await page.getByLabel("Banner visibility").selectOption("hidden");
  await publishAndWait(page);

  await page.goto("/");
  await expect(page.locator(".heroCopy h1")).toHaveText("IMAGE HERO");
  await expect(page.locator(".heroDots i[role='button']")).toHaveCount(0);

  // Unselect media on banner #1 and publish -> storefront shows clean "No Banner Available" empty state
  await page.goto("/admin/homepage");
  await page.locator(".adm-banner-slot").nth(0).locator("button").first().click();
  await page.getByRole("button", { name: "Delete", exact: true }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText("No Banner Available").first()).toBeVisible();
  await publishAndWait(page);

  await page.goto("/");
  await expect(page.locator(".heroCopy h1")).toHaveText("No Banner Available");
  await expect(page.locator(".heroCopy").getByText("Currently No Banner Available.")).toBeVisible();
});

test("Video playback failure advances carousel without fallback image; 4s image and 12s video max timing", async ({ page }) => {
  const admin = api(await token(USERS.admin));
  const home = await service.from("pages").select("id,version").eq("slug", "home").single();
  const brokenVideoSections = (homeSnapshot as Array<Record<string, unknown>>).map((s) =>
    s.type === "hero"
      ? {
          ...s,
          banners: [
            {
              id: "vid-broken",
              media_type: "video",
              video_path: "site-media/cms/does-not-exist-999.mp4",
              alt: "Broken video",
              kicker: "TEST",
              title: "BROKEN VIDEO",
              buttons: [{ label: "Shop", href: "/shop/all", style: "white" }],
              status: "published",
            },
            {
              id: "img-ok",
              media_type: "image",
              image: "richco-hero-clean.png",
              alt: "Working image",
              kicker: "TEST",
              title: "FALLBACK SKIPPED",
              buttons: [{ label: "Shop", href: "/shop/all", style: "white" }],
              status: "published",
            },
          ],
        }
      : s,
  );
  const d = await admin(`/api/admin/content/pages/${home.data!.id}`, {
    method: "PUT",
    json: { version: home.data!.version, draft: { sections: brokenVideoSections } },
  });
  expect(d.status).toBe(200);
  const pub = await admin(`/api/admin/content/pages/${home.data!.id}/publish`, {
    method: "POST",
    json: { version: d.body.version },
  });
  expect(pub.status).toBe(200);

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await expect(page.locator(".heroCopy h1")).toHaveText("FALLBACK SKIPPED", { timeout: 6000 });
  await expect(page.locator(".heroDesktop video")).toHaveCount(0);

  // Verify 4s image and 12s video max timing with valid video + image
  const home2 = await service.from("pages").select("id,version").eq("slug", "home").single();
  const timedSections = (homeSnapshot as Array<Record<string, unknown>>).map((s) =>
    s.type === "hero"
      ? {
          ...s,
          banners: [
            {
              id: "img-1",
              media_type: "image",
              image: "richco-hero-clean.png",
              alt: "Image 1",
              kicker: "TEST",
              title: "TIMED IMAGE",
              buttons: [{ label: "Shop", href: "/shop/all", style: "white" }],
              status: "published",
            },
            {
              id: "vid-1",
              media_type: "video",
              video_path: videoPath,
              alt: "Video 1",
              kicker: "TEST",
              title: "TIMED VIDEO",
              buttons: [{ label: "Shop", href: "/shop/all", style: "white" }],
              status: "published",
            },
          ],
        }
      : s,
  );
  const d2 = await admin(`/api/admin/content/pages/${home2.data!.id}`, {
    method: "PUT",
    json: { version: home2.data!.version, draft: { sections: timedSections } },
  });
  await admin(`/api/admin/content/pages/${home2.data!.id}/publish`, {
    method: "POST",
    json: { version: d2.body.version },
  });

  await page.clock.install();
  await page.goto("/");
  await expect(page.locator(".heroCopy h1")).toHaveText("TIMED IMAGE");
  await page.clock.runFor(4100);
  await expect(page.locator(".heroCopy h1")).toHaveText("TIMED VIDEO");
  await page.clock.runFor(5000);
  await expect(page.locator(".heroCopy h1")).toHaveText("TIMED VIDEO");
  await page.clock.runFor(7100);
  await expect(page.locator(".heroCopy h1")).toHaveText("TIMED IMAGE");
});

test("Saving image then switching same banner to video preserves both and renders both on storefront", async ({ page }) => {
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

  // Switch Banner #1 from Image to Video, pick video, and publish
  await page.getByLabel("Banner media type").selectOption("video");
  await page.getByRole("button", { name: "+ Choose or upload video" }).click();
  await page.getByRole("dialog").locator("button:has(video)").first().click();
  await publishAndWait(page);

  // Switch back to Image banner -> previously saved desktop image is still intact!
  await page.getByLabel("Banner media type").selectOption("image");
  await expect(page.getByRole("button", { name: "Replace desktop image" })).toBeVisible();

  // Storefront shows BOTH video and image in the unified carousel
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await expect(page.locator(".heroDots i")).toHaveCount(2);
});
