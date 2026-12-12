// A0 security: only an Admin can issue refunds or cancel PAID orders; Staff can cancel eligible UNPAID orders. Local Razorpay mock only.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startRazorpayMock } from "../mocks/razorpay-mock";
import { ANON, SUPABASE, USERS, api, ensureUsers, service, token } from "./helpers";
import { deleteUsers } from "./jar";
import { buyer, checkout, inv, pay, setInv, variantId, verify } from "./orderkit";

const P = "qa-a0-", SKU = "DERBY-8";
let mock: Awaited<ReturnType<typeof startRazorpayMock>>;
let staff: ReturnType<typeof api>, admin: ReturnType<typeof api>, staffTok = "", staffId = "";
let dby: string;
const post = (a: ReturnType<typeof api>, id: string, what: "cancel" | "refund", json: object) => a(`/api/admin/orders/${id}/${what}`, { method: "POST", json });
const row = async (id: string) => (await service.from("orders").select("status, payment_status, refund_required").eq("id", id).single()).data!;
const refundsOf = async (id: string) => (await service.from("refunds").select("id, amount_paise, status").eq("order_id", id)).data!;

async function paidOrder(tag: string) {
  const a = await buyer(`${P}${tag}@richco.test`, [[dby, 1]]); const o = (await checkout(a.b, a.addressId)).body;
  await verify(a.b, o.payment.razorpayOrderId, await pay(o.payment.razorpayOrderId, o.order.total_paise));
  return { id: o.order.id as string, total: o.order.total_paise as number, rzp: o.payment.razorpayOrderId as string };
}
async function unpaidOrder(tag: string) {
  const a = await buyer(`${P}${tag}@richco.test`, [[dby, 1]]); const o = (await checkout(a.b, a.addressId)).body;
  return { id: o.order.id as string, rzp: o.payment.razorpayOrderId as string };
}

beforeAll(async () => {
  mock = await startRazorpayMock(); await ensureUsers(); await deleteUsers(P);
  dby = await variantId(SKU); await setInv(SKU, 30, 0);
  staffTok = await token(USERS.staff); staff = api(staffTok); admin = api(await token(USERS.admin));
  const u = await service.auth.admin.listUsers({ perPage: 1000 }); staffId = u.data.users.find((x) => x.email === USERS.staff)!.id;
});
afterAll(async () => { await deleteUsers(P).catch(() => undefined); await setInv(SKU, 10, 0); await mock.close(); });

describe("A0: Staff cannot refund or cancel paid orders (API)", () => {
  it("Staff: cancelling a PAID order is 403 and changes nothing (no refund, no restock)", async () => {
    const o = await paidOrder("s1"); const stock = await inv(SKU); const before = mock.state.refunds.length;
    const r = await post(staff, o.id, "cancel", { reason: "staff try" });
    expect(r.status).toBe(403); expect(r.body.error).toBe("admin_only");
    expect(await row(o.id)).toMatchObject({ status: "paid", payment_status: "paid" });
    expect(await refundsOf(o.id)).toEqual([]); expect(mock.state.refunds.length).toBe(before); expect(await inv(SKU)).toEqual(stock);
  });

  it("Staff: any refund (full, partial, with or without amount) is 403; nothing reaches the provider", async () => {
    const o = await paidOrder("s2"); const before = mock.state.refunds.length;
    for (const body of [{ reason: "full" }, { reason: "part", amount_paise: 1000 }, { reason: "huge", amount_paise: o.total * 5 }]) {
      const r = await post(staff, o.id, "refund", body); expect(r.status, JSON.stringify(body)).toBe(403);
    }
    expect(await refundsOf(o.id)).toEqual([]); expect(mock.state.refunds.length).toBe(before);
    expect(await row(o.id)).toMatchObject({ status: "paid", payment_status: "paid" });
  });

  it("Staff: cancelling a PROCESSING order or an order that needs a refund is also 403", async () => {
    const o = await paidOrder("s3");
    expect((await staff(`/api/admin/orders/${o.id}/status`, { method: "POST", json: { status: "processing" } })).status).toBe(200);   // staff may prepare
    expect((await post(staff, o.id, "cancel", { reason: "x" })).status).toBe(403);
    expect(await row(o.id)).toMatchObject({ status: "processing", payment_status: "paid" });
  });

  it("Admin still can: partial refund, then cancel the paid order (refund + restock)", async () => {
    const o = await paidOrder("a1"); const stock = await inv(SKU);
    expect((await post(admin, o.id, "refund", { reason: "goodwill", amount_paise: 1000 })).status).toBe(200);
    expect(await row(o.id)).toMatchObject({ status: "paid", payment_status: "partially_refunded" });
    expect((await post(admin, o.id, "cancel", { reason: "admin cancels" })).status).toBe(200);
    expect(await row(o.id)).toMatchObject({ status: "cancelled", payment_status: "refunded" });
    expect((await inv(SKU)).quantity).toBe(stock.quantity + 1);
    const total = (await refundsOf(o.id)).filter((r) => r.status !== "failed").reduce((n, r) => n + r.amount_paise, 0);
    expect(total).toBe(o.total);                                                           // never more than was paid
  });

  it("Staff keeps seeing the order and may continue fulfilment (processing -> shipped -> delivered)", async () => {
    const o = await paidOrder("s4");
    expect((await staff(`/api/admin/orders/${o.id}`)).status).toBe(200);
    for (const s of ["processing", "shipped", "delivered"]) expect((await staff(`/api/admin/orders/${o.id}/status`, { method: "POST", json: { status: s, ...(s === "shipped" ? { tracking_carrier: "DTDC", tracking_number: "A0TEST1" } : {}) } })).status).toBe(200);
  });
});

describe("A0: Staff can cancel eligible UNPAID orders — verified on the server", () => {
  it("never-paid order: 200, stock released, recorded in order history (with the staff actor) and the audit log", async () => {
    const o = await unpaidOrder("u1"); const held = await inv(SKU);
    const r = await post(staff, o.id, "cancel", { reason: "customer phoned" });
    expect(r.status).toBe(200);
    expect(await row(o.id)).toMatchObject({ status: "cancelled", payment_status: "unpaid" });
    expect((await inv(SKU)).reserved).toBe(held.reserved - 1);
    const h = (await service.from("order_status_history").select("to_status, actor_id, note").eq("order_id", o.id).eq("to_status", "cancelled")).data!;
    expect(h).toHaveLength(1); expect(h[0].actor_id).toBe(staffId); expect(h[0].note).toContain("customer phoned");
    const a = (await service.from("audit_logs").select("id").eq("table_name", "orders").eq("row_key", o.id).eq("action", "UPDATE")).data!;
    expect(a.length).toBeGreaterThanOrEqual(1);
    expect((await post(staff, o.id, "cancel", { reason: "again" })).status).toBe(409);       // not repeatable
  });

  it("a captured or authorised payment exists although the order is not yet marked paid: refused (409 payment_in_progress), nothing changes", async () => {
    const o = await unpaidOrder("u2");
    await service.from("payments").update({ status: "captured", provider_payment_id: "pay_a0_race" }).eq("provider_order_id", o.rzp);
    for (const s of ["captured", "authorized"] as const) {
      await service.from("payments").update({ status: s }).eq("provider_order_id", o.rzp);
      const r = await post(staff, o.id, "cancel", { reason: "race" });
      expect(r.status, s).toBe(409); expect(r.body.error).toBe("payment_in_progress");
    }
    expect((await post(admin, o.id, "cancel", { reason: "admin also blocked" })).status).toBe(409);   // the SQL rule applies to everyone
    expect(await row(o.id)).toMatchObject({ status: "pending_payment" });
    await service.from("payments").update({ status: "failed" }).eq("provider_order_id", o.rzp);       // a failed attempt does not block
    expect((await post(staff, o.id, "cancel", { reason: "failed attempt only" })).status).toBe(200);
  });

  it("an order that has been paid cannot be cancelled by the unpaid path, even if the order row says pending (stale state)", async () => {
    const o = await paidOrder("u3");
    await service.from("orders").update({ payment_status: "unpaid", status: "pending_payment" }).eq("id", o.id);   // simulate a stale/incorrect row
    const r = await post(staff, o.id, "cancel", { reason: "bypass attempt" });
    expect(r.status).toBe(409);                                                                  // payments table still shows captured
    await service.from("orders").update({ payment_status: "paid", status: "paid" }).eq("id", o.id);
  });
});

describe("A0: no bypass through direct database access (staff JWT against the REST API)", () => {
  const rest = (path: string, init: RequestInit = {}) => fetch(`${SUPABASE}/rest/v1/${path}`, { ...init, headers: { apikey: ANON, authorization: `Bearer ${staffTok}`, "content-type": "application/json", prefer: "return=representation", ...(init.headers as object) } });
  const U = "00000000-0000-4000-8000-000000000001";

  it("money/stock functions are not callable by a staff session", async () => {
    const calls: [string, object][] = [
      ["reserve_refund", { p_order: U, p_amount: 1, p_reason: "x", p_actor: staffId }],
      ["record_refund", { p_order: U, p_provider_refund: "x", p_amount: 1, p_status: "processed", p_reason: "x", p_actor: staffId, p_restock: true }],
      ["cancel_unpaid_order", { p_order: U, p_actor: staffId, p_reason: "x" }],
      ["update_order_status", { p_order: U, p_to: "shipped", p_actor: staffId, p_note: null, p_carrier: null, p_tracking: null, p_version: null }],
      ["mark_order_paid", { p_provider_order: "x", p_provider_payment: "x", p_amount: 1, p_method: "card", p_sig_verified: true }],
      ["is_admin_user", { p_user: staffId }], ["is_staff_user", { p_user: staffId }],
    ];
    for (const [fn, args] of calls) {
      const r = await rest(`rpc/${fn}`, { method: "POST", body: JSON.stringify(args) });
      expect([401, 403, 404], `${fn} -> ${r.status}`).toContain(r.status);                 // permission denied / not exposed
    }
  });

  it("staff cannot write orders, payments, refunds or history directly, nor read provider secrets through writes", async () => {
    const o = await paidOrder("d1");
    for (const [method, path, body] of [
      ["PATCH", `orders?id=eq.${o.id}`, { status: "cancelled", payment_status: "refunded" }],
      ["PATCH", `payments?order_id=eq.${o.id}`, { status: "failed" }],
      ["POST", "refunds", { order_id: o.id, amount_paise: 1, status: "processed", provider_refund_id: "forged" }],
      ["POST", "order_status_history", { order_id: o.id, to_status: "cancelled" }],
      ["DELETE", `orders?id=eq.${o.id}`, undefined], ["DELETE", `refunds?order_id=eq.${o.id}`, undefined],
    ] as const) {
      const r = await rest(path, { method, body: body ? JSON.stringify(body) : undefined });
      expect([401, 403], `${method} ${path} -> ${r.status}`).toContain(r.status);
    }
    expect(await row(o.id)).toMatchObject({ status: "paid", payment_status: "paid" });
    expect(await refundsOf(o.id)).toEqual([]);
  });

  it("customers and anonymous callers are refused on both routes", async () => {
    const o = await paidOrder("d2"); const cust = api(await token(USERS.customer));
    for (const caller of [cust, api()]) for (const what of ["cancel", "refund"] as const) expect([401, 403]).toContain((await post(caller, o.id, what, { reason: "x" })).status);
    expect(await row(o.id)).toMatchObject({ status: "paid" });
  });
});
