import { expect, test, type Page } from "@playwright/test";
import { USERS, ensureUsers } from "../api/helpers";
import { PASSWORD } from "../api/jar";

test.describe.configure({ mode: "serial" });

async function signIn(page: Page, email: string) {
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/admin$/, { timeout: 15000 });
}

test.beforeAll(async () => {
  await ensureUsers();
});

test("Dashboard removes Quick Actions and retains distinct Awaiting preparation / Being prepared KPIs", async ({ page }) => {
  await signIn(page, USERS.admin);
  await expect(page.getByRole("heading", { name: "Quick actions" })).toHaveCount(0);
  await expect(page.locator("a.adm-stat", { hasText: "New orders" })).toBeVisible();
  await expect(page.locator("a.adm-stat", { hasText: "Awaiting payment" })).toHaveAttribute("href", "/admin/orders?status=pending_payment");
  await expect(page.locator("a.adm-stat", { hasText: "Awaiting preparation" })).toHaveAttribute("href", "/admin/orders?status=paid");
  await expect(page.locator("a.adm-stat", { hasText: "Being prepared" })).toHaveAttribute("href", "/admin/orders?status=processing");
});

test("Products module filters dynamically by collection, status, and search", async ({ page }) => {
  await signIn(page, USERS.admin);
  await page.goto("/admin/products");
  const colSelect = page.getByLabel("Filter by collection");
  await expect(colSelect).toBeVisible();
  await expect(page.locator("table.adm-t tbody tr").first()).toBeVisible();

  const totalAll = await page.locator("table.adm-t tbody tr").count();
  await colSelect.selectOption({ label: "Formal" });
  await expect(page.locator("table.adm-t tbody tr").first()).toBeVisible();
  const totalFormal = await page.locator("table.adm-t tbody tr").count();
  expect(totalFormal).toBeGreaterThan(0);
  expect(totalFormal).toBeLessThanOrEqual(totalAll);

  await page.getByLabel("Filter by status").selectOption("published");
  await page.getByLabel("Search products").fill("Oxford");
  await expect(page.locator("table.adm-t tbody tr")).toHaveCount(1);
  await expect(page.locator("table.adm-t tbody tr").first()).toContainText("The Oxford");

  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(colSelect).toHaveValue("");

  await page.locator("table.adm-t tbody tr", { hasText: "The Oxford" }).getByRole("link", { name: "Edit" }).click();
  await expect(page.getByLabel("URL slug *")).toBeDisabled();
  await page.getByLabel("Product name *").fill("The Oxford Updated");
  await expect(page.getByLabel("URL slug *")).toHaveValue("the-oxford-updated");
});

test("Collections module displays actual DB collections, product counts, and image controls", async ({ page }) => {
  await signIn(page, USERS.admin);
  await page.goto("/admin/collections");
  const formalRow = page.getByRole("row", { name: /Formal/i });
  const casualRow = page.getByRole("row", { name: /Casual/i });
  await expect(formalRow).toBeVisible();
  await expect(casualRow).toBeVisible();
  await expect(formalRow.locator("img")).toBeVisible();
  await expect(casualRow.locator("img")).toBeVisible();
  expect(await casualRow.locator("img").evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
  await casualRow.getByRole("button", { name: "Edit" }).click();
  await expect(page.getByLabel("URL slug")).toBeDisabled();
  await page.getByLabel("Name *").fill("Casual Updated");
  await expect(page.getByLabel("URL slug")).toHaveValue("casual-updated");
  await expect(page.getByText("Desktop cover image")).toBeVisible();
  await expect(page.getByText("Mobile cover image (optional)")).toBeVisible();
  await expect(page.getByRole("dialog").locator("img").first()).toBeVisible();
});

test("Payments module is Admin-only and enforces Staff restrictions", async ({ page }) => {
  await signIn(page, USERS.staff);
  await expect(page.locator("aside.adm-side").getByRole("link", { name: "Payments" })).toHaveCount(0);
  await page.goto("/admin/payments");
  await expect(page.getByText("Only administrators can view payment transactions")).toBeVisible();
  expect((await page.request.get("/api/admin/payments")).status()).toBe(403);

  await page.request.post("/api/auth/logout", { data: {}, headers: { origin: process.env.APP_URL ?? "http://localhost:3000" } });
  await signIn(page, USERS.admin);
  await expect(page.locator("aside.adm-side").getByRole("link", { name: "Payments" })).toBeVisible();
  await page.locator("aside.adm-side").getByRole("link", { name: "Payments" }).click();
  await expect(page).toHaveURL(/\/admin\/payments$/);
  await expect(page.getByText("Razorpay · Test Mode").first()).toBeVisible();
  await expect(page.getByText("Successful payments")).toBeVisible();
  await expect(page.getByText("Pending payments")).toBeVisible();
  await expect(page.getByText("Failed payments")).toBeVisible();
  await expect(page.getByText("Refunds processed")).toBeVisible();
});
