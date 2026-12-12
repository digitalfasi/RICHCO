import { expect, test } from "@playwright/test";
import { PASSWORD, clearMail, confirmLink, createCustomer, deleteUsers, latestMail } from "../api/jar";

const stamp = Date.now();
const NEW_EMAIL = `qa-e2e-new-${stamp}@richco.test`;
const OLD_EMAIL = `qa-e2e-old-${stamp}@richco.test`;

test.afterAll(async () => { await deleteUsers("qa-e2e-"); });

test.describe("customer accounts (desktop)", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("register -> verify email -> dashboard -> profile + address -> sign out -> sign in", async ({ page }) => {
    await clearMail();
    await page.goto("/account", { waitUntil: "networkidle" });
    await expect(page.getByRole("button", { name: "SIGN IN" })).toBeVisible();
    await page.getByRole("button", { name: "Create account" }).click();
    await page.getByLabel("Full name").fill("E2E Tester");
    await page.getByLabel("Email").fill(NEW_EMAIL);
    await page.getByLabel("Password").fill("short");
    await page.getByRole("button", { name: "CREATE ACCOUNT" }).click();           // browser validation blocks a weak password
    await expect(page.getByText("sent a confirmation link")).toHaveCount(0);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "CREATE ACCOUNT" }).click();
    await expect(page.getByText("sent a confirmation link")).toBeVisible();

    // unverified accounts cannot sign in
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByLabel("Email").fill(NEW_EMAIL); await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "SIGN IN" }).click();
    await expect(page.getByText("confirm your email first")).toBeVisible();

    await page.goto(confirmLink((await latestMail(NEW_EMAIL)).text));
    await expect(page).toHaveURL(/\/account\?verified=1/);
    await expect(page.getByText("Your email is confirmed")).toBeVisible();
    await expect(page.locator(".accountPanel.dark h2", { hasText: "E2E Tester" })).toBeVisible();

    await page.getByLabel("Phone").first().fill("+91 98765 43210");
    await page.getByRole("button", { name: "SAVE PROFILE" }).click();
    await expect(page.locator(".toast.show")).toHaveText("Profile saved");

    await page.getByRole("button", { name: "ADD ADDRESS" }).click();
    for (const [l, v] of [["Recipient name", "E2E Tester"], ["Phone", "9876543210"], ["Address line 1", "12 Test Road"], ["City", "Pune"], ["State", "MH"], ["PIN code", "411001"]]) await page.getByLabel(l, { exact: true }).last().fill(v);
    await page.getByRole("button", { name: "SAVE ADDRESS" }).click();
    await expect(page.getByText("12 Test Road")).toBeVisible();
    await expect(page.getByText("· Default")).toBeVisible();
    await page.reload();
    await expect(page.getByText("12 Test Road")).toBeVisible();                   // persisted server-side

    await page.getByRole("button", { name: "SIGN OUT" }).click();
    await expect(page.getByRole("button", { name: "SIGN IN" })).toBeVisible();
    await page.goto("/account/orders");
    await expect(page).toHaveURL(/\/account$/);                                    // protected route redirects

    await page.getByLabel("Email").fill(NEW_EMAIL); await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "SIGN IN" }).click();
    await expect(page.locator(".accountPanel.dark h2", { hasText: "E2E Tester" })).toBeVisible();
  });

  test("a guest's bag survives sign-in (guest -> customer cart migration)", async ({ page }) => {
    await createCustomer(OLD_EMAIL);
    await page.goto("/product/the-oxford", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "ADD TO CART" }).click();
    await expect(page.locator(".toast.show")).toHaveText("Added to bag");
    await page.goto("/account", { waitUntil: "networkidle" });
    await page.getByLabel("Email").fill(OLD_EMAIL); await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "SIGN IN" }).click();
    await expect(page.getByRole("button", { name: "SIGN OUT" })).toBeVisible();
    await page.getByRole("button", { name: "Shopping bag" }).click();
    await expect(page.locator(".drawer.open .cartItem")).toHaveCount(1);
    await expect(page.locator(".drawer.open")).toContainText("The Oxford");
    await page.getByRole("button", { name: "Close bag" }).click();
    await page.getByRole("button", { name: "SIGN OUT" }).click();                  // signed out: bag is empty (it belongs to the account)
    await page.getByRole("button", { name: "Shopping bag" }).click();
    await expect(page.locator(".drawer.open")).toContainText("Your bag is quiet.");
  });

  test("wrong password shows a generic error", async ({ page }) => {
    await page.goto("/account", { waitUntil: "networkidle" });
    await page.getByLabel("Email").fill(OLD_EMAIL); await page.getByLabel("Password").fill("Wrong-Passw0rd!!");
    await page.getByRole("button", { name: "SIGN IN" }).click();
    await expect(page.getByText("Email or password is incorrect.")).toBeVisible();
  });
});

test.describe("customer accounts (mobile)", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test("sign-in panel fits the screen and forgot-password works", async ({ page }) => {
    await page.goto("/account", { waitUntil: "networkidle" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.getByRole("button", { name: "Forgot password?" }).click();
    await page.getByLabel("Email").fill("nobody-qa@richco.test");
    await page.getByRole("button", { name: "SEND RESET LINK" }).click();
    await expect(page.getByText("If an account exists for that email")).toBeVisible();
  });

  test("reset-password page without a valid link explains itself", async ({ page }) => {
    await page.goto("/account/reset-password", { waitUntil: "networkidle" });
    await expect(page.getByText("invalid or has expired")).toBeVisible();
  });
});