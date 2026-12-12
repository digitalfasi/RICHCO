// Stage 7: complete purchase lifecycle against a RUNNING app + local Supabase + local Razorpay mock (no real credentials). npm run test:api
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkoutSignature, webhookSignature } from "../../src/server/payments/crypto";
import { registerPayment, setMockFlags, startRazorpayMock } from "../mocks/razorpay-mock";
import { APP, USERS, api, ensureUsers, service, token } from "./helpers";
import { MAINTENANCE_SECRET, RZP_SECRET, RZP_WEBHOOK_SECRET, browser, createCustomer, deleteUsers, login, type Browser } from "./jar";

const P = "qa-ord-";
const em = (n: string) => `${P}${n}@richco.test`;
let mock: Awaited<ReturnType<typeof startRazorpayMock>>;
let ox8: string, dby8: string, oxPrice: number;
let admin: ReturnType<typeof api>, staff: ReturnType<typeof api>, customerTok: ReturnType<typeof api>;

const uid = () => randomBytes(6).toString("hex");
const setStock = async (sku: string, qty: number) => { await service.from("inventory").update({ quantity: qty, reserved: 0 }).eq("variant_id", (await service.from("product_variants").select("id").eq("sku", sku).single()).data!.id); };
const inv = async (sku: string) => (await service.from("inventory").select("quantity,reserved,variant:product_variants!inner(sku)").eq("variant.sku", sku).single()).data as { quantity: number; reserved: number };
const ADDR = { recipient_name: "Test Buyer", phone: "9876543210", line1: "1 Test Road", city: "Pune", state: "MH", postal_code: "411001" };

async function buyer(name: string, items: [string, number][] = [[ox8, 2]]) {
  await createCustomer(em(name));
  const b = browser(); await login(b, em(name));
  const a = await b("/api/account/addresses", { method: "POST", json: ADDR });
  for (const [v, q] of items) await b("/api/cart/items", { method: "POST", json: { variantId: v, quantity: q, mode: "add" } });
  return { b, addressId: a.body.id as string, email: em(name) };
}
const checkout = (b: Browser, addressId: string, key = uid() + uid()) => b("/api/checkout", { method: "POST", json: { addressId, idempotencyKey: key } });
const orderRow = async (id: string) => (await service.from("orders").select("*").eq("id", id).single()).data!;
/** What Razorpay Checkout's handler would give the browser — signed with the key secret. */
const callback = (rzpOrder: string, payId: string) => ({ razorpay_order_id: rzpOrder, razorpay_payment_id: payId, razorpay_signature: checkoutSignature(rzpOrder, payId, RZP_SECRET) });
const pay = async (rzpOrder: string, amount: number, status: "captured" | "failed" | "authorized" = "captured") => { const id = `pay_${uid()}`; await registerPayment({ id, order_id: rzpOrder, amount, status, method: "card" }); return id; };
const verify = (b: Browser, rzpOrder: string, payId: string) => b("/api/checkout/verify", { method: "POST", json: callback(rzpOrder, payId) });
const hook = async (event: string, entity: Record<string, unknown>, kind: "payment" | "refund" = "payment", eventId = `evt_${uid()}`, secret = RZP_WEBHOOK_SECRET) => {
  const raw = JSON.stringify({ event, payload: { [kind]: { entity } } });
  const res = await fetch(`${APP}/api/webhooks/razorpay`, { method: "POST", headers: { "content-type": "application/json", "x-razorpay-signature": webhookSignature(raw, secret), "x-razorpay-event-id": eventId }, body: raw });
  return { status: res.status, body: await res.json(), eventId, raw };
};

beforeAll(async () => {
  mock = await startRazorpayMock();
  await ensureUsers(); await deleteUsers(P);
  const v = async (sku: string) => (await service.from("product_variants").select("id,product:products(price_paise)").eq("sku", sku).single()).data as unknown as { id: string; product: { price_paise: number } };
  const o = await v("OXFORD-8"), d = await v("DERBY-8"); ox8 = o.id; oxPrice = o.product.price_paise; dby8 = d.id;
  await setStock("OXFORD-8", 500); await setStock("DERBY-8", 500);
  admin = api(await token(USERS.admin)); staff = api(await token(USERS.staff)); customerTok = api(await token(USERS.customer));
});
afterAll(async () => {
  await service.from("settings").update({ value: null }).in("key", ["orders.cancellation_window_hours", "shipping.flat_fee_paise", "shipping.free_threshold_paise"]);
  await setMockFlags({ failOrders: false, failRefund: false });
  await deleteUsers(P).catch(() => undefined);
  await setStock("OXFORD-8", 10); await setStock("DERBY-8", 10);
  await mock.close();
});

describe("checkout", () => {
  it("prices the order on the server, reserves stock, opens a Razorpay order for exactly that amount; client-sent prices are ignored", async () => {
    const { b, addressId } = await buyer("c1");
    const q = await b("/api/checkout/quote");
    expect(q.body.total_paise).toBe(oxPrice * 2); expect(q.body.issues).toEqual([]);
    expect((await b("/api/checkout", { method: "POST", json: { idempotencyKey: uid() + uid() } })).status).toBe(422);                       // address required
    const r = await b("/api/checkout", { method: "POST", json: { addressId, idempotencyKey: uid() + uid(), amount: 1, total_paise: 1, items: [{ price: 1 }] } });
    expect(r.status).toBe(200);
    expect(r.body.payment).toMatchObject({ amount: oxPrice * 2, currency: "INR" });
    expect(r.body.payment.keyId).toMatch(/^rzp_test_/);
    expect(r.body.payment).not.toHaveProperty("keySecret");
    expect(mock.state.orders.get(r.body.payment.razorpayOrderId)?.amount).toBe(oxPrice * 2);
    const o = await orderRow(r.body.order.id);
    expect(o).toMatchObject({ status: "pending_payment", payment_status: "unpaid", total_paise: oxPrice * 2 });
    expect((await inv("OXFORD-8")).reserved).toBeGreaterThanOrEqual(2);
  });

  it("guests and signed-out visitors cannot check out", async () => {
    expect((await browser()("/api/checkout", { method: "POST", json: { addressId: "00000000-0000-4000-8000-000000000000", idempotencyKey: "abcdefgh1234" } })).status).toBe(401);
    const g = browser(); await g("/api/cart/items", { method: "POST", json: { variantId: ox8, quantity: 1, mode: "add" } });
    expect((await g("/api/checkout", { method: "POST", json: { addressId: "00000000-0000-4000-8000-000000000000", idempotencyKey: "abcdefgh1234" } })).status).toBe(401);
  });

  it("is idempotent: same key = same order; concurrent double-submit = one order; a new key supersedes the old unpaid order", async () => {
    const { b, addressId, email } = await buyer("c2", [[dby8, 1]]);
    const key = uid() + uid();
    const [r1, r2] = await Promise.all([checkout(b, addressId, key), checkout(b, addressId, key)]);
    expect([r1.status, r2.status]).toEqual([200, 200]);
    expect(r1.body.order.id).toBe(r2.body.order.id); expect(r1.body.payment.razorpayOrderId).toBe(r2.body.payment.razorpayOrderId);
    const uidOf = (await service.auth.admin.listUsers({ perPage: 1000 })).data.users.find((u) => u.email === email)!.id;
    expect((await service.from("orders").select("id").eq("user_id", uidOf)).data).toHaveLength(1);
    const before = (await inv("DERBY-8")).reserved;
    const again = await checkout(b, addressId, key);                                                                                     // replay
    expect(again.body.order.id).toBe(r1.body.order.id); expect((await inv("DERBY-8")).reserved).toBe(before);
    const fresh = await checkout(b, addressId, uid() + uid());
    expect(fresh.body.order.id).not.toBe(r1.body.order.id);
    expect((await orderRow(r1.body.order.id)).status).toBe("cancelled");                                                                  // superseded
    expect((await inv("DERBY-8")).reserved).toBe(before);                                                                                 // reservation moved, not doubled
  });

  it("refuses to oversell and changes nothing when the cart is invalid", async () => {
    const cur = await inv("OXFORD-8");
    await service.from("inventory").update({ quantity: cur.reserved + 1 }).eq("variant_id", ox8);          // exactly 1 unit available (keep live reservations intact)
    const { b, addressId } = await buyer("c3", [[ox8, 2]]);
    const r = await checkout(b, addressId);
    expect(r.status).toBe(409); expect(r.body.error).toBe("cart_invalid");
    expect((await inv("OXFORD-8")).reserved).toBe(cur.reserved);
    await service.from("inventory").update({ quantity: cur.quantity }).eq("variant_id", ox8);
  });

  it("if the payment provider is down the order is cancelled and stock released (no stranded reservation)", async () => {
    const { b, addressId } = await buyer("c4", [[dby8, 1]]);
    const before = (await inv("DERBY-8")).reserved;
    await setMockFlags({ failOrders: true });
    const r = await checkout(b, addressId); await setMockFlags({ failOrders: false });
    expect(r.status).toBe(502);
    expect((await inv("DERBY-8")).reserved).toBe(before);
    expect((await service.from("orders").select("status").eq("user_id", (await service.auth.admin.listUsers({ perPage: 1000 })).data.users.find((u) => u.email === em("c4"))!.id)).data).toEqual([{ status: "cancelled" }]);
    expect((await checkout(b, addressId)).status).toBe(200);                                                                              // recovers
  });
});

describe("payment verification (server-side only)", () => {
  it("rejects a bad signature, a missing provider payment and another customer's order; nothing changes", async () => {
    const { b, addressId } = await buyer("v1");
    const co = (await checkout(b, addressId)).body; const rzp = co.payment.razorpayOrderId;
    const stock = await inv("OXFORD-8");
    expect((await b("/api/checkout/verify", { method: "POST", json: { razorpay_order_id: rzp, razorpay_payment_id: "pay_forged1", razorpay_signature: "deadbeef".repeat(8) } })).status).toBe(400);
    expect((await b("/api/checkout/verify", { method: "POST", json: { razorpay_order_id: rzp, razorpay_payment_id: "pay_forged1", razorpay_signature: callback(rzp, "pay_forged1").razorpay_signature } })).status).toBe(502);   // valid signature, but Razorpay has no such payment
    expect((await b("/api/checkout/verify", { method: "POST", json: { status: "success", paid: true } })).status).toBe(422);               // "client says it paid"
    const { b: other } = await buyer("v1b", [[dby8, 1]]);
    const pid = await pay(rzp, co.order.total_paise);
    expect((await verify(other, rzp, pid)).status).toBe(404);                                                                             // not their order
    const o = await orderRow(co.order.id);
    expect(o.payment_status).toBe("unpaid"); expect(await inv("OXFORD-8")).toEqual(stock);
  });

  it("successful payment: order paid, stock deducted once, cart cleared, emails queued (not sent); repeat verify is a no-op", async () => {
    const { b, addressId, email } = await buyer("v2");
    const co = (await checkout(b, addressId)).body; const rzp = co.payment.razorpayOrderId;
    const before = await inv("OXFORD-8");
    const pid = await pay(rzp, co.order.total_paise);
    const r = await verify(b, rzp, pid);
    expect(r.status).toBe(200); expect(r.body).toMatchObject({ result: "paid", order: { status: "paid", payment_status: "paid" } });
    const after = await inv("OXFORD-8");
    expect(after.quantity).toBe(before.quantity - 2); expect(after.reserved).toBe(before.reserved - 2);
    expect((await b("/api/cart")).body.items).toEqual([]);
    expect((await verify(b, rzp, pid)).body.result).toBe("already_paid");
    expect((await inv("OXFORD-8")).quantity).toBe(after.quantity);                                                                        // NO double deduction
    const mails = (await service.from("email_outbox").select("template,status,to_email,html").eq("order_id", co.order.id)).data!;
    expect(mails.map((m) => m.template).sort()).toEqual(["order_confirmation", "payment_confirmation"]);
    expect(mails.every((m) => m.status === "not_sent" && m.to_email === email)).toBe(true);                                               // never pretends to have sent
    expect((await service.from("payments").select("status,signature_verified,provider_payment_id").eq("order_id", co.order.id).single()).data).toMatchObject({ status: "captured", signature_verified: true, provider_payment_id: pid });
  });

  it("a captured payment for the WRONG AMOUNT is rejected", async () => {
    const { b, addressId } = await buyer("v3");
    const co = (await checkout(b, addressId)).body;
    const pid = await pay(co.payment.razorpayOrderId, co.order.total_paise - 100);
    const r = await verify(b, co.payment.razorpayOrderId, pid);
    expect(r.status).toBe(409); expect(r.body.error).toBe("amount_mismatch");
    expect((await orderRow(co.order.id)).payment_status).toBe("unpaid");
  });

  it("authorized payments are captured server-side before the order is marked paid", async () => {
    const { b, addressId } = await buyer("v4", [[dby8, 1]]);
    const co = (await checkout(b, addressId)).body;
    const pid = await pay(co.payment.razorpayOrderId, co.order.total_paise, "authorized");
    expect((await verify(b, co.payment.razorpayOrderId, pid)).body.result).toBe("paid");
    expect(mock.state.calls).toContain(`POST /v1/payments/${pid}/capture`);
  });

  it("failed payment keeps the order payable; retry reuses the same Razorpay order and can succeed; stock untouched until then", async () => {
    const { b, addressId } = await buyer("v5");
    const co = (await checkout(b, addressId)).body; const rzp = co.payment.razorpayOrderId;
    const before = await inv("OXFORD-8");
    const bad = await pay(rzp, co.order.total_paise, "failed");
    const r = await verify(b, rzp, bad);
    expect(r.body.result).toBe("failed");
    expect(await orderRow(co.order.id)).toMatchObject({ status: "pending_payment", payment_status: "failed" });
    expect(await inv("OXFORD-8")).toEqual(before);
    const retry = await b(`/api/account/orders/${co.order.id}/pay`, { method: "POST", json: {} });
    expect(retry.status).toBe(200); expect(retry.body.payment.razorpayOrderId).toBe(rzp);
    const good = await pay(rzp, co.order.total_paise);
    expect((await verify(b, rzp, good)).body.result).toBe("paid");
    expect((await orderRow(co.order.id)).payment_status).toBe("paid");
  });
});

describe("webhooks", () => {
  it("rejects invalid/missing signatures and stores nothing", async () => {
    const raw = JSON.stringify({ event: "payment.captured", payload: {} });
    const bad = await fetch(`${APP}/api/webhooks/razorpay`, { method: "POST", headers: { "x-razorpay-signature": "00".repeat(32), "x-razorpay-event-id": "evt_bad_sig" }, body: raw });
    expect(bad.status).toBe(400);
    expect((await fetch(`${APP}/api/webhooks/razorpay`, { method: "POST", body: raw })).status).toBe(400);
    const wrongSecret = await hook("payment.captured", { id: "pay_x", order_id: "order_x", amount: 1, status: "captured" }, "payment", "evt_wrong_secret", "another-secret-000");
    expect(wrongSecret.status).toBe(400);
    expect((await service.from("payment_webhook_events").select("id").in("provider_event_id", ["evt_bad_sig", "evt_wrong_secret"])).data).toEqual([]);
  });

  it("payment.captured settles the order; the SAME event again is a no-op; verify afterwards is a no-op; stock deducted exactly once", async () => {
    const { b, addressId } = await buyer("w1");
    const co = (await checkout(b, addressId)).body; const rzp = co.payment.razorpayOrderId;
    const before = await inv("OXFORD-8");
    const pid = await pay(rzp, co.order.total_paise);
    const ent = { id: pid, order_id: rzp, amount: co.order.total_paise, status: "captured", method: "upi" };
    const first = await hook("payment.captured", ent);
    expect(first.status).toBe(200); expect(first.body.ok).toBe(true);
    expect((await orderRow(co.order.id)).status).toBe("paid");
    const dup = await hook("payment.captured", ent, "payment", first.eventId);
    expect(dup.status).toBe(200); expect(dup.body.duplicate).toBe(true);
    const sameBodyNewId = await hook("order.paid", ent);                                                                                   // Razorpay also sends order.paid
    expect(sameBodyNewId.status).toBe(200);
    expect((await verify(b, rzp, pid)).body.result).toBe("already_paid");
    expect((await inv("OXFORD-8")).quantity).toBe(before.quantity - 2);
    expect((await service.from("email_outbox").select("id").eq("order_id", co.order.id)).data).toHaveLength(2);                           // emails not repeated
    expect((await service.from("payment_webhook_events").select("status").eq("provider_event_id", first.eventId).single()).data!.status).toBe("processed");
  });

  it("verify + webhook racing concurrently settle once", async () => {
    const { b, addressId } = await buyer("w2");
    const co = (await checkout(b, addressId)).body; const rzp = co.payment.razorpayOrderId;
    const before = await inv("OXFORD-8");
    const pid = await pay(rzp, co.order.total_paise);
    const [v, h1, h2] = await Promise.all([verify(b, rzp, pid), hook("payment.captured", { id: pid, order_id: rzp, amount: co.order.total_paise, status: "captured" }), hook("order.paid", { id: pid, order_id: rzp, amount: co.order.total_paise, status: "captured" })]);
    expect([v.status, h1.status, h2.status]).toEqual([200, 200, 200]);
    expect((await inv("OXFORD-8")).quantity).toBe(before.quantity - 2);
    expect((await service.from("inventory_adjustments").select("id").like("reason", `order ${(await orderRow(co.order.id)).order_number}`)).data).toHaveLength(1);
  });

  it("a webhook that cannot be processed returns 5xx and is stored as failed; Razorpay's retry (same event id) then succeeds exactly once", async () => {
    const { b, addressId } = await buyer("w3");
    const co = (await checkout(b, addressId)).body; const rzp = co.payment.razorpayOrderId;
    const before = await inv("OXFORD-8");
    const pid = `pay_${uid()}`;                                                                                                            // Razorpay has no record YET (eventual consistency)
    const ent = { id: pid, order_id: rzp, amount: co.order.total_paise, status: "captured" };
    const first = await hook("payment.captured", ent);
    expect(first.status).toBe(500);
    expect((await service.from("payment_webhook_events").select("status,attempts").eq("provider_event_id", first.eventId).single()).data).toMatchObject({ status: "failed", attempts: 1 });
    expect((await orderRow(co.order.id)).payment_status).toBe("unpaid");
    await registerPayment({ id: pid, order_id: rzp, amount: co.order.total_paise, status: "captured" });
    const retry = await hook("payment.captured", ent, "payment", first.eventId);
    expect(retry.status).toBe(200);
    expect((await service.from("payment_webhook_events").select("status,attempts").eq("provider_event_id", first.eventId).single()).data).toMatchObject({ status: "processed", attempts: 2 });
    expect((await orderRow(co.order.id)).status).toBe("paid");
    expect((await inv("OXFORD-8")).quantity).toBe(before.quantity - 2);
    expect((await hook("payment.captured", ent, "payment", first.eventId)).body.duplicate).toBe(true);                                      // and further retries are no-ops
  });

  it("the webhook payload is NOT trusted: a 'captured' event for a payment Razorpay reports as failed/unknown does not pay the order", async () => {
    const { b, addressId } = await buyer("w4");
    const co = (await checkout(b, addressId)).body; const rzp = co.payment.razorpayOrderId;
    const pid = await pay(rzp, co.order.total_paise, "failed");
    const r = await hook("payment.captured", { id: pid, order_id: rzp, amount: co.order.total_paise, status: "captured" });
    expect(r.status).toBe(200);
    expect(await orderRow(co.order.id)).toMatchObject({ status: "pending_payment", payment_status: "failed" });
  });

  it("payment.failed marks the attempt failed (order stays payable); unknown orders and unrelated events are ignored with 200", async () => {
    const { b, addressId } = await buyer("w5");
    const co = (await checkout(b, addressId)).body; const rzp = co.payment.razorpayOrderId;
    const r = await hook("payment.failed", { id: "pay_f1", order_id: rzp, amount: co.order.total_paise, status: "failed", error_code: "BAD_REQUEST_ERROR", error_description: "declined" });
    expect(r.status).toBe(200);
    expect((await service.from("payments").select("status,error_code").eq("order_id", co.order.id).single()).data).toMatchObject({ status: "failed", error_code: "BAD_REQUEST_ERROR" });
    expect((await orderRow(co.order.id)).status).toBe("pending_payment");
    expect((await hook("payment.failed", { id: "pay_f2", order_id: "order_does_not_exist", amount: 1, status: "failed" })).status).toBe(200);
    const ig = await hook("customer.created", { id: "x" });
    expect(ig.status).toBe(200);
  });
});

describe("cancellation, refunds and inventory consistency", () => {
  async function paidOrder(name: string, items: [string, number][] = [[ox8, 2]]) {
    const o = await buyer(name, items); const co = (await checkout(o.b, o.addressId)).body;
    const pid = await pay(co.payment.razorpayOrderId, co.order.total_paise); await verify(o.b, co.payment.razorpayOrderId, pid);
    return { ...o, co, pid, rzp: co.payment.razorpayOrderId as string, id: co.order.id as string };
  }

  it("customer cancels an unpaid order: reservation released; cannot cancel twice; paid orders follow the (unset) policy", async () => {
    const { b, addressId } = await buyer("x1");
    const co = (await checkout(b, addressId)).body; const reserved = (await inv("OXFORD-8")).reserved;
    expect((await b(`/api/account/orders/${co.order.id}/cancel`, { method: "POST", json: { reason: "changed my mind" } })).status).toBe(200);
    expect(await orderRow(co.order.id)).toMatchObject({ status: "cancelled", cancel_reason: "changed my mind" });
    expect((await inv("OXFORD-8")).reserved).toBe(reserved - 2);
    expect((await b(`/api/account/orders/${co.order.id}/cancel`, { method: "POST", json: {} })).status).toBe(409);
    const p = await paidOrder("x1b");
    const denied = await p.b(`/api/account/orders/${p.id}/cancel`, { method: "POST", json: {} });
    expect(denied.status).toBe(409); expect(denied.body.error).toBe("cancellation_not_allowed");                                           // orders.cancellation_window_hours unset
  });

  it("paid order cancelled by the customer inside the configured window: refunded via Razorpay, restocked once, emails queued; duplicate refund webhooks change nothing", async () => {
    await service.from("settings").update({ value: 24 }).eq("key", "orders.cancellation_window_hours");
    const p = await paidOrder("x2");
    const stockPaid = await inv("OXFORD-8");
    const r = await p.b(`/api/account/orders/${p.id}/cancel`, { method: "POST", json: { reason: "wrong size" } });
    expect(r.status).toBe(200); expect(r.body.refunded).toBe(true);
    expect(mock.state.calls).toContain(`POST /v1/payments/${p.pid}/refund`);
    expect(await orderRow(p.id)).toMatchObject({ status: "cancelled", payment_status: "refunded" });
    expect((await inv("OXFORD-8")).quantity).toBe(stockPaid.quantity + 2);                                                                  // restocked
    const refunds = (await service.from("refunds").select("provider_refund_id,status,amount_paise").eq("order_id", p.id)).data!;
    expect(refunds).toHaveLength(1); expect(refunds[0]).toMatchObject({ status: "processed", amount_paise: p.co.order.total_paise });
    const ev = { id: refunds[0].provider_refund_id, payment_id: p.pid, amount: p.co.order.total_paise, status: "processed" };
    const h1 = await hook("refund.processed", ev, "refund"), h2 = await hook("refund.processed", ev, "refund", h1.eventId), h3 = await hook("refund.processed", ev, "refund");
    expect([h1.status, h2.status, h3.status]).toEqual([200, 200, 200]);
    expect((await inv("OXFORD-8")).quantity).toBe(stockPaid.quantity + 2);                                                                  // no double restock
    expect((await service.from("refunds").select("id").eq("order_id", p.id)).data).toHaveLength(1);
    const templates = (await service.from("email_outbox").select("template").eq("order_id", p.id)).data!.map((m) => m.template);
    expect(templates).toEqual(expect.arrayContaining(["order_cancelled", "refund_issued"]));
    expect((await p.b(`/api/account/orders/${p.id}/cancel`, { method: "POST", json: {} })).status).toBe(409);
    await service.from("settings").update({ value: null }).eq("key", "orders.cancellation_window_hours");
  });

  it("late payment on an already-cancelled order is accepted, flagged refund_required, stock untouched — then refunded by an admin without restocking", async () => {
    const { b, addressId } = await buyer("x3");
    const co = (await checkout(b, addressId)).body; const rzp = co.payment.razorpayOrderId;
    await b(`/api/account/orders/${co.order.id}/cancel`, { method: "POST", json: {} });
    const stock = await inv("OXFORD-8");
    const pid = await pay(rzp, co.order.total_paise);
    expect((await verify(b, rzp, pid)).body.result).toBe("paid_after_cancel");
    expect(await orderRow(co.order.id)).toMatchObject({ status: "cancelled", payment_status: "paid", refund_required: true });
    expect(await inv("OXFORD-8")).toEqual(stock);
    expect((await staff(`/api/admin/orders?refund_required=1`)).body.orders.some((o: { id: string }) => o.id === co.order.id)).toBe(true);
    const rf = await admin(`/api/admin/orders/${co.order.id}/refund`, { method: "POST", json: { reason: "paid after cancellation" } });
    expect(rf.status).toBe(200);
    expect(await orderRow(co.order.id)).toMatchObject({ payment_status: "refunded", refund_required: false });
    expect(await inv("OXFORD-8")).toEqual(stock);                                                                                           // nothing to restock
  });

  it("admin cancels a paid order: refund + restock; refund failure at the provider leaves everything unchanged and retryable", async () => {
    const p = await paidOrder("x4", [[dby8, 2]]); const stock = await inv("DERBY-8");
    await setMockFlags({ failRefund: true });
    const bad = await admin(`/api/admin/orders/${p.id}/cancel`, { method: "POST", json: { reason: "stock error" } });
    await setMockFlags({ failRefund: false });
    expect(bad.status).toBe(502);
    expect(await orderRow(p.id)).toMatchObject({ status: "paid", payment_status: "paid" }); expect(await inv("DERBY-8")).toEqual(stock);
    expect((await admin(`/api/admin/orders/${p.id}/cancel`, { method: "POST", json: { reason: "stock error" } })).status).toBe(200);
    expect(await orderRow(p.id)).toMatchObject({ status: "cancelled", payment_status: "refunded" });
    expect((await inv("DERBY-8")).quantity).toBe(stock.quantity + 2);
    expect((await admin(`/api/admin/orders/${p.id}/cancel`, { method: "POST", json: { reason: "again" } })).status).toBe(409);
  });

  it("partial refund keeps the order; the remainder can be refunded; over-refund is refused", async () => {
    const p = await paidOrder("x5", [[dby8, 2]]); const total = p.co.order.total_paise;
    expect((await admin(`/api/admin/orders/${p.id}/refund`, { method: "POST", json: { reason: "goodwill", amount_paise: 100000 } })).status).toBe(200);
    expect(await orderRow(p.id)).toMatchObject({ status: "paid", payment_status: "partially_refunded" });
    expect((await admin(`/api/admin/orders/${p.id}/refund`, { method: "POST", json: { reason: "too much", amount_paise: total } })).status).toBe(422);
    expect((await admin(`/api/admin/orders/${p.id}/refund`, { method: "POST", json: { reason: "rest" } })).status).toBe(200);
    expect((await orderRow(p.id)).payment_status).toBe("refunded");
  });

  it("inventory invariants hold after all of the above (reserved = open unpaid orders; no negative or oversold stock)", async () => {
    const rows = (await service.from("inventory").select("quantity,reserved,variant:product_variants!inner(sku)").in("variant.sku", ["OXFORD-8", "DERBY-8"])).data as unknown as { quantity: number; reserved: number; variant: { sku: string } }[];
    for (const r of rows) {
      const open = (await service.from("order_items").select("quantity, order:orders!inner(status), variant:product_variants!inner(sku)").eq("variant.sku", r.variant.sku).eq("order.status", "pending_payment")).data as unknown as { quantity: number }[];
      expect(r.reserved, r.variant.sku).toBe(open.reduce((s, i) => s + i.quantity, 0));
      expect(r.quantity).toBeGreaterThanOrEqual(r.reserved); expect(r.quantity).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("customer order history & isolation", () => {
  it("customers see only their own orders, with a timeline but no provider/payment internals", async () => {
    const a = await buyer("h1"), c = await buyer("h2", [[dby8, 1]]);
    const oa = (await checkout(a.b, a.addressId)).body; const rzp = oa.payment.razorpayOrderId;
    await verify(a.b, rzp, await pay(rzp, oa.order.total_paise));
    const list = await a.b("/api/account/orders");
    expect(list.status).toBe(200); expect(list.body.orders.map((o: { id: string }) => o.id)).toContain(oa.order.id);
    const detail = await a.b(`/api/account/orders/${oa.order.id}`);
    expect(detail.body).toMatchObject({ order_number: oa.order.number ?? expect.any(String), status: "paid", total_paise: oa.order.total_paise });
    expect(detail.body.items).toHaveLength(1); expect(detail.body.history.map((h: { to_status: string }) => h.to_status)).toEqual(["pending_payment", "paid"]);
    expect(JSON.stringify(detail.body)).not.toContain(rzp);                                                                                 // provider order id not exposed
    expect(detail.body).not.toHaveProperty("payment");
    expect((await c.b("/api/account/orders")).body.orders.map((o: { id: string }) => o.id)).not.toContain(oa.order.id);
    for (const [method, path] of [["GET", ""], ["POST", "/cancel"], ["POST", "/pay"]] as const) expect((await c.b(`/api/account/orders/${oa.order.id}${path}`, { method, json: method === "POST" ? {} : undefined })).status, path).toBe(404);
    expect((await browser()("/api/account/orders")).status).toBe(401);
  });
});

describe("admin order management", () => {
  it("list/filter/search/detail for staff; customers are refused", async () => {
    const o = await buyer("a1"); const co = (await checkout(o.b, o.addressId)).body;
    await verify(o.b, co.payment.razorpayOrderId, await pay(co.payment.razorpayOrderId, co.order.total_paise));
    expect((await customerTok("/api/admin/orders")).status).toBe(403); expect((await api()("/api/admin/orders")).status).toBe(401);
    const list = await staff(`/api/admin/orders?q=${encodeURIComponent(o.email)}&status=paid`);
    expect(list.status).toBe(200); expect(list.body.orders).toHaveLength(1); expect(list.body.orders[0].id).toBe(co.order.id);
    expect((await staff(`/api/admin/orders?q=${co.order.number ?? (await orderRow(co.order.id)).order_number}`)).body.total).toBe(1);
    expect((await staff("/api/admin/orders?status=bogus")).status).toBe(422);
    const d = await staff(`/api/admin/orders/${co.order.id}`);
    expect(d.body.payment).toMatchObject({ status: "captured" }); expect(d.body.items).toHaveLength(1); expect(d.body.history.length).toBeGreaterThan(1);
  });

  it("fulfilment: paid -> processing -> shipped (with tracking) -> delivered; invalid jumps and stale versions are rejected; customer is emailed each step", async () => {
    const o = await buyer("a2"); const co = (await checkout(o.b, o.addressId)).body;
    await verify(o.b, co.payment.razorpayOrderId, await pay(co.payment.razorpayOrderId, co.order.total_paise));
    const id = co.order.id as string;
    expect((await staff(`/api/admin/orders/${id}/status`, { method: "POST", json: { status: "delivered" } })).status).toBe(409);
    expect((await customerTok(`/api/admin/orders/${id}/status`, { method: "POST", json: { status: "processing" } })).status).toBe(403);
    expect((await staff(`/api/admin/orders/${id}/status`, { method: "POST", json: { status: "processing", version: 999 } })).body.error).toBe("stale_version");
    expect((await staff(`/api/admin/orders/${id}/status`, { method: "POST", json: { status: "processing", note: "packing" } })).status).toBe(200);
    const ship = await staff(`/api/admin/orders/${id}/status`, { method: "POST", json: { status: "shipped", tracking_carrier: "DTDC", tracking_number: "AB123456" } });
    expect(ship.status).toBe(200);
    expect(await orderRow(id)).toMatchObject({ status: "shipped", tracking_carrier: "DTDC", tracking_number: "AB123456" });
    expect((await admin(`/api/admin/orders/${id}/cancel`, { method: "POST", json: { reason: "too late" } })).status).toBe(409);       // shipped: refund instead
    expect((await staff(`/api/admin/orders/${id}/status`, { method: "POST", json: { status: "delivered" } })).status).toBe(200);
    expect((await staff(`/api/admin/orders/${id}/status`, { method: "POST", json: { status: "processing" } })).status).toBe(409);       // final
    const mails = (await service.from("email_outbox").select("template,html").eq("order_id", id)).data!;
    expect(mails.map((m) => m.template)).toEqual(expect.arrayContaining(["order_processing", "order_shipped", "order_delivered"]));
    expect(mails.find((m) => m.template === "order_shipped")!.html).toContain("AB123456");
    const mine = (await o.b(`/api/account/orders/${id}`)).body;
    expect(mine.status).toBe("delivered"); expect(mine.tracking_number).toBe("AB123456");
  });

  it("emails: admin sees the outbox with provider mode; nothing is ever marked sent without a provider; retry stays not_sent", async () => {
    const r = await staff("/api/admin/emails?pageSize=5");
    expect(r.status).toBe(200); expect(r.body.provider).toEqual({ mode: "outbox", live: false });
    expect(r.body.emails.length).toBeGreaterThan(0);
    expect(r.body.emails.every((m: { status: string }) => m.status === "not_sent")).toBe(true);
    expect((await customerTok("/api/admin/emails")).status).toBe(403);
    expect((await staff(`/api/admin/emails/${r.body.emails[0].id}/retry`, { method: "POST", json: {} })).body.result).toBe("not_sent");
  });
});

describe("maintenance (stale unpaid orders)", () => {
  it("expires abandoned unpaid orders and releases their stock; protected by a secret / admin role", async () => {
    const { b, addressId } = await buyer("m1"); const co = (await checkout(b, addressId)).body;
    const reserved = (await inv("OXFORD-8")).reserved;
    await service.from("orders").update({ created_at: new Date(Date.now() - 3 * 3600_000).toISOString() }).eq("id", co.order.id);
    expect((await fetch(`${APP}/api/internal/maintenance`, { method: "POST", headers: { "x-maintenance-secret": "wrong-secret-wrong-secret" } })).status).toBe(403);
    expect((await fetch(`${APP}/api/internal/maintenance`, { method: "POST" })).status).toBe(403);
    expect((await staff("/api/admin/maintenance", { method: "POST", json: {} })).status).toBe(403);
    const ok = await fetch(`${APP}/api/internal/maintenance`, { method: "POST", headers: { "x-maintenance-secret": MAINTENANCE_SECRET } });
    expect(ok.status).toBe(200); expect((await ok.json()).expired).toBeGreaterThanOrEqual(1);
    expect(await orderRow(co.order.id)).toMatchObject({ status: "cancelled" }); expect((await inv("OXFORD-8")).reserved).toBe(reserved - 2);
    expect((await admin("/api/admin/maintenance", { method: "POST", json: {} })).status).toBe(200);
  });
});
