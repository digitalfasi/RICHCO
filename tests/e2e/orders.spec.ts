import { expect, test, type Page } from "@playwright/test";
import { checkoutSignature } from "../../src/server/payments/crypto";
import { registerPayment, startRazorpayMock } from "../mocks/razorpay-mock";
import { USERS, ensureUsers, service } from "../api/helpers";
import { PASSWORD, RZP_SECRET, createCustomer, deleteUsers } from "../api/jar";

test.describe.configure({ mode: "serial" });
const BUYER = "qa-e2eord-buyer@richco.test";
let mock: Awaited<ReturnType<typeof startRazorpayMock>>;
let nextStatus: "captured" | "failed" = "captured"; let dismissNext = false;

/** Stands in for Razorpay Checkout (needs real test keys + internet). The server still verifies everything with signatures + provider lookup. */
async function stubRazorpay(page: Page) {
  await page.exposeFunction("__rzpPay", async (o: { order_id: string; amount: number }) => {
    const id = `pay_e2e_${Math.random().toString(16).slice(2, 12)}`;
    await registerPayment({ id, order_id: o.order_id, amount: o.amount, status: nextStatus, method: "card" });
    return { razorpay_order_id: o.order_id, razorpay_payment_id: id, razorpay_signature: checkoutSignature(o.order_id, id, RZP_SECRET) };
  });
  await page.exposeFunction("__rzpDismiss", () => dismissNext);
  await page.addInitScript(() => {
    (window as unknown as { Razorpay: unknown }).Razorpay = class {
      o: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
      constructor(o: Record<string, unknown>) { this.o = o; }
      on() { /* not used by the stub */ }
      open() { (window as any).__rzpDismiss().then((d: boolean) => (d ? this.o.modal.ondismiss() : (window as any).__rzpPay(this.o).then((r: unknown) => this.o.handler(r)))); } // eslint-disable-line @typescript-eslint/no-explicit-any
    };
  });
}
async function signIn(page: Page, email: string) {
  await page.goto("/account");
  await page.getByLabel("Email").fill(email); await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "SIGN IN" }).click();
  await expect(page.getByRole("button", { name: "SIGN OUT" })).toBeVisible();
}
async function addOxford(page: Page) {
  await page.goto("/product/the-oxford");
  await page.getByRole("button", { name: "ADD TO CART" }).click();
  await expect(page.locator(".toast.show")).toHaveText("Added to bag");
}
const clearBuyerCart = async () => {
  const id = (await service.auth.admin.listUsers({ perPage: 1000 })).data.users.find((u) => u.email === BUYER)?.id;
  if (id) await service.from("cart_items").delete().eq("user_id", id);
};
const stock = async () => (await service.from("inventory").select("quantity,reserved,v:product_variants!inner(sku)").eq("v.sku", "OXFORD-8").single()).data as unknown as { quantity: number; reserved: number };

test.beforeAll(async () => {
  mock = await startRazorpayMock(); await ensureUsers(); await deleteUsers("qa-e2eord-"); await createCustomer(BUYER);
  await service.from("inventory").update({ quantity: 200, reserved: 0 }).eq("variant_id", (await service.from("product_variants").select("id").eq("sku", "OXFORD-8").single()).data!.id);
});
test.afterAll(async () => {
  await deleteUsers("qa-e2eord-");
  await service.from("inventory").update({ quantity: 10, reserved: 0 }).eq("variant_id", (await service.from("product_variants").select("id").eq("sku", "OXFORD-8").single()).data!.id);
  await mock.close();
});

test.describe("purchase lifecycle (customer)", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  let orderNumber = "";

  test("guest is asked to sign in at checkout; the bag survives sign-in", async ({ page }) => {
    await addOxford(page);
    await page.goto("/checkout");
    await expect(page.getByRole("heading", { name: "Sign in to place your order" })).toBeVisible();
    await page.getByRole("link", { name: "Sign in or create account" }).click();
    await page.getByLabel("Email").fill(BUYER); await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "SIGN IN" }).click();
    await expect(page.getByRole("button", { name: "SIGN OUT" })).toBeVisible();
    await page.goto("/checkout");
    await expect(page.locator("#app").getByText("The Oxford")).toBeVisible();
  });

  test("dismissed and failed payments keep the order payable; retry succeeds; stock is deducted only on success", async ({ page }) => {
    await stubRazorpay(page); await signIn(page, BUYER);
    await page.goto("/checkout");
    for (const [l, v] of [["Recipient name", "E2E Buyer"], ["Phone", "9876543210"], ["Address line 1", "1 Test Road"], ["City", "Pune"], ["State", "MH"], ["PIN code", "411001"]]) await page.getByLabel(l, { exact: true }).fill(v);
    await page.getByRole("button", { name: "SAVE ADDRESS" }).click();
    await expect(page.getByText("1 Test Road")).toBeVisible();
    const before = await stock();
    const pay = page.getByRole("button", { name: /PAY SECURELY/ });
    await expect(pay).toContainText("₹ 8,999");

    dismissNext = true; await pay.click();                                              // customer closes the payment window
    await expect(page.locator(".toast.show")).toContainText("Payment window closed");
    expect((await stock()).quantity).toBe(before.quantity);                              // nothing deducted
    expect((await stock()).reserved).toBe(before.reserved + 1);                          // but held for the pending order

    dismissNext = false; nextStatus = "failed";
    await page.getByRole("button", { name: /RETRY PAYMENT/ }).click();                  // same order is reused
    await expect(page.getByRole("alert").filter({ hasText: "didn’t go through" })).toBeVisible();
    expect((await stock()).quantity).toBe(before.quantity);

    nextStatus = "captured";
    await page.getByRole("button", { name: /RETRY PAYMENT/ }).click();
    await expect(page).toHaveURL(/\/checkout\/success\?order=RC-\d+/);
    orderNumber = new URL(page.url()).searchParams.get("order")!;
    await expect(page.getByRole("heading", { name: "Payment confirmed" })).toBeVisible();
    const after = await stock();
    expect(after.quantity).toBe(before.quantity - 1); expect(after.reserved).toBe(before.reserved);
    expect((await service.from("orders").select("id").eq("order_number", orderNumber)).data).toHaveLength(1);   // one order despite 3 payment attempts
    await expect(page.getByRole("button", { name: "Shopping bag" })).toBeVisible();
  });

  test("order history lists the order; detail shows items, delivery and progress", async ({ page }) => {
    await signIn(page, BUYER);
    await page.goto("/account/orders");
    await expect(page.getByRole("link", { name: `Order ${orderNumber}` })).toContainText("Paid");
    await page.getByRole("link", { name: `Order ${orderNumber}` }).click();
    await expect(page.getByRole("heading", { name: orderNumber })).toBeVisible();
    await expect(page.getByText("The Oxford · size 8 × 1")).toBeVisible();
    await expect(page.getByText("1 Test Road")).toBeVisible();
    await expect(page.getByText("Payment captured")).toBeVisible();
  });

  test("admin fulfils the order (processing -> shipped with tracking -> delivered) and the customer sees it", async ({ browser, page }) => {
    const ctx = await browser.newContext({ baseURL: process.env.APP_URL ?? "http://localhost:3000", viewport: { width: 1440, height: 900 } }); const admin = await ctx.newPage();
    await admin.goto("/admin/login");
    await admin.getByLabel("Email").fill(USERS.staff); await admin.getByLabel("Password").fill(PASSWORD); await admin.getByRole("button", { name: "Sign in" }).click(); await expect(admin).toHaveURL(/admin$/);
    await admin.goto("/admin/orders");
    await admin.getByLabel("Search orders").fill(orderNumber);
    await expect(admin.getByRole("row")).toHaveCount(2);
    await admin.getByRole("link", { name: orderNumber }).first().click();
    await expect(admin.getByText("Razorpay payment")).toBeVisible();
    await admin.getByRole("button", { name: "Mark processing" }).click();
    await expect(admin.locator(".adm-toast").last()).toContainText("processing");
    await admin.getByRole("button", { name: "Mark shipped…" }).click();
    await admin.getByLabel("Carrier").fill("DTDC"); await admin.getByLabel("Tracking number").fill("E2E123456");
    await admin.getByRole("dialog").getByRole("button", { name: "Mark shipped" }).click();
    await expect(admin.getByText("DTDC E2E123456")).toBeVisible();
    await admin.getByRole("button", { name: "Mark delivered" }).click();
    await expect(admin.locator(".adm-toast").last()).toContainText("delivered");
    expect(await admin.getByRole("button", { name: "Cancel order…" }).count()).toBe(0);   // a delivered order can no longer be cancelled (refund instead)
    await ctx.close();
    await signIn(page, BUYER);
    await page.goto("/account/orders");
    await page.getByRole("link", { name: `Order ${orderNumber}` }).click();
    await expect(page.getByText("Tracking: DTDC E2E123456")).toBeVisible();
    await expect(page.getByText("Delivered", { exact: true }).first()).toBeVisible();
  });

  test("customer cancels an unpaid order; stock reservation is released", async ({ page }) => {
    await stubRazorpay(page); await clearBuyerCart(); await signIn(page, BUYER);
    await addOxford(page);
    dismissNext = true;
    await page.goto("/checkout");
    const before = await stock();
    await page.getByRole("button", { name: /PAY SECURELY/ }).click();
    await expect(page.locator(".toast.show")).toContainText("Payment window closed");
    expect((await stock()).reserved).toBe(before.reserved + 1);
    await page.goto("/account/orders");
    await page.getByRole("link", { name: /Order RC-/ }).first().click();
    await expect(page.getByText("Awaiting payment").first()).toBeVisible();
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Cancel order" }).click();
    await expect(page.locator(".toast.show")).toContainText("Order cancelled");
    expect((await stock()).reserved).toBe(before.reserved);
    dismissNext = false;
  });

  test("admin cancels a PAID order: refunded through the provider and restocked", async ({ browser, page }) => {
    await stubRazorpay(page); await service.from("orders").update({ status: "cancelled" }).eq("status", "pending_payment"); await clearBuyerCart(); await signIn(page, BUYER);
    await addOxford(page); await page.goto("/checkout");
    const before = await stock();
    await page.getByRole("button", { name: /PAY SECURELY/ }).click();
    await expect(page).toHaveURL(/\/checkout\/success/);
    const num = new URL(page.url()).searchParams.get("order")!;
    expect((await stock()).quantity).toBe(before.quantity - 1);
    const ctx = await browser.newContext({ baseURL: process.env.APP_URL ?? "http://localhost:3000", viewport: { width: 1440, height: 900 } }); const admin = await ctx.newPage();
    await admin.goto("/admin/login"); await admin.getByLabel("Email").fill(USERS.admin); await admin.getByLabel("Password").fill(PASSWORD); await admin.getByRole("button", { name: "Sign in" }).click(); await expect(admin).toHaveURL(/admin$/);
    await admin.goto("/admin/orders"); await admin.getByLabel("Search orders").fill(num); await expect(admin.getByRole("row")).toHaveCount(2);
    await admin.getByRole("link", { name: num }).first().click();
    await admin.getByRole("button", { name: "Cancel order…" }).click();
    await admin.getByLabel("Reason (shown in the audit log)").fill("E2E cancellation");
    await admin.getByRole("dialog").getByRole("button", { name: "Cancel order" }).click();
    await expect(admin.locator(".adm-toast").last()).toContainText("Order cancelled");
    await expect(admin.getByText("refunded", { exact: true }).first()).toBeVisible();
    expect((await stock()).quantity).toBe(before.quantity);                               // restocked
    expect(mock.state.refunds.length).toBeGreaterThan(0);
    await admin.goto("/admin/emails");
    await expect(admin.getByText("No email provider is active")).toBeVisible();
    await expect(admin.getByRole("row", { name: /refund issued/ }).first()).toContainText("not sent");
    await ctx.close();
  });
});

test.describe("responsive checkout", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test("mobile checkout has no horizontal overflow and a visible pay button", async ({ page }) => {
    await stubRazorpay(page); await signIn(page, BUYER); await addOxford(page);
    await page.goto("/checkout");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expect(page.getByRole("button", { name: /PAY SECURELY/ })).toBeVisible();
    await service.from("orders").update({ status: "cancelled" }).eq("status", "pending_payment");   // tidy any open reservation
  });
});