// Stage 8: payment / inventory integrity under concurrency. Local Razorpay mock only; no real credentials.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startRazorpayMock } from "../mocks/razorpay-mock";
import { USERS, api, ensureUsers, service, token } from "./helpers";
import { MAINTENANCE_SECRET, deleteUsers } from "./jar";
import { buyer, checkout, hook, inv, pay, setInv, variantId, verify } from "./orderkit";
import { APP } from "./helpers";

const P = "qa-cc-";
let mock: Awaited<ReturnType<typeof startRazorpayMock>>; let adm: ReturnType<typeof api>;
const SKU = "DERBY-8";
let dby: string;

beforeAll(async () => { mock = await startRazorpayMock(); await ensureUsers(); await deleteUsers(P); dby = await variantId(SKU); adm = api(await token(USERS.admin)); });
afterAll(async () => { await deleteUsers(P).catch(() => undefined); await setInv(SKU, 10, 0); await mock.close(); });

describe("simultaneous checkouts for scarce stock", () => {
  it("8 customers race for the last 3 units: exactly 3 orders are created, 5 are refused, nothing is oversold", async () => {
    await setInv(SKU, 3, 0);
    const adjBefore = (await service.from("inventory_adjustments").select("id", { count: "exact", head: true }).eq("variant_id", dby).like("reason", "order RC-%")).count ?? 0;
    const buyers = await Promise.all(Array.from({ length: 8 }, (_, i) => buyer(`${P}race${i}@richco.test`, [[dby, 1]])));
    const results = await Promise.all(buyers.map((x) => checkout(x.b, x.addressId)));
    const ok = results.filter((r) => r.status === 200), refused = results.filter((r) => r.status === 409);
    expect(ok).toHaveLength(3); expect(refused).toHaveLength(5);
    expect(refused.every((r) => r.body.error === "cart_invalid")).toBe(true);
    expect(await inv(SKU)).toEqual({ quantity: 3, reserved: 3 });                                    // reservation == winners, never more than stock

    // all three winners pay at the same moment (verify) while webhooks for the same payments also arrive
    const winners = buyers.filter((_, i) => results[i].status === 200); const orders = results.filter((r) => r.status === 200).map((r) => r.body);
    const pays = await Promise.all(orders.map((o) => pay(o.payment.razorpayOrderId, o.order.total_paise)));
    const settled = await Promise.all([
      ...winners.map((w, i) => verify(w.b, orders[i].payment.razorpayOrderId, pays[i])),
      ...orders.map((o, i) => hook("payment.captured", { id: pays[i], order_id: o.payment.razorpayOrderId, amount: o.order.total_paise, status: "captured" })),
    ]);
    expect(settled.every((s) => s.status === 200)).toBe(true);
    expect(await inv(SKU)).toEqual({ quantity: 0, reserved: 0 });                                    // each unit deducted exactly once
    expect((await service.from("orders").select("status").in("id", orders.map((o) => o.order.id))).data!.every((o) => o.status === "paid")).toBe(true);
    expect((await service.from("inventory_adjustments").select("id", { count: "exact", head: true }).eq("variant_id", dby).like("reason", "order RC-%")).count! - adjBefore).toBe(3);
  });
});

describe("expired reservations and maintenance", () => {
  it("an abandoned reservation blocks others until it expires; maintenance (also run concurrently) releases it exactly once", async () => {
    await setInv(SKU, 1, 0);
    const a = await buyer(`${P}expA@richco.test`, [[dby, 1]]), b = await buyer(`${P}expB@richco.test`, [[dby, 1]]);
    const oa = (await checkout(a.b, a.addressId)).body;
    expect((await checkout(b.b, b.addressId)).status).toBe(409);                                     // held for A
    await service.from("orders").update({ created_at: new Date(Date.now() - 3 * 3600_000).toISOString() }).eq("id", oa.order.id);
    const runs = await Promise.all([1, 2, 3].map(() => fetch(`${APP}/api/internal/maintenance`, { method: "POST", headers: { "x-maintenance-secret": MAINTENANCE_SECRET } }).then(async (r) => ({ status: r.status, body: await r.json() }))));
    expect(runs.every((r) => r.status === 200)).toBe(true);
    expect(runs.reduce((s, r) => s + (r.body.expired ?? 0), 0)).toBeGreaterThanOrEqual(1);
    expect((await service.from("orders").select("status").eq("id", oa.order.id).single()).data!.status).toBe("cancelled");
    expect(await inv(SKU)).toEqual({ quantity: 1, reserved: 0 });
    expect((await checkout(b.b, b.addressId)).status).toBe(200);                                     // B can now buy it
    // the Bearer form used by Vercel Cron works too, and reports per-step results
    const cron = await fetch(`${APP}/api/internal/maintenance`, { headers: { authorization: `Bearer ${MAINTENANCE_SECRET}` } });
    expect(cron.status).toBe(200); expect(Object.keys(await cron.json())).toEqual(expect.arrayContaining(["expired", "emails", "errors"]));
  });

  it("late payment on an expired order is accepted but flagged for refund; stock is not deducted", async () => {
    await setInv(SKU, 5, 0);
    const a = await buyer(`${P}late@richco.test`, [[dby, 2]]); const o = (await checkout(a.b, a.addressId)).body;
    await service.from("orders").update({ created_at: new Date(Date.now() - 3 * 3600_000).toISOString() }).eq("id", o.order.id);
    await fetch(`${APP}/api/internal/maintenance`, { method: "POST", headers: { "x-maintenance-secret": MAINTENANCE_SECRET } });
    expect(await inv(SKU)).toEqual({ quantity: 5, reserved: 0 });
    const r = await verify(a.b, o.payment.razorpayOrderId, await pay(o.payment.razorpayOrderId, o.order.total_paise));
    expect(r.body.result).toBe("paid_after_cancel");
    expect((await service.from("orders").select("refund_required,status").eq("id", o.order.id).single()).data).toEqual({ refund_required: true, status: "cancelled" });
    expect(await inv(SKU)).toEqual({ quantity: 5, reserved: 0 });
  });
});

describe("duplicate callbacks and refund races", () => {
  it("six parallel verify calls + duplicate webhooks for one payment settle exactly once", async () => {
    await setInv(SKU, 10, 0);
    const a = await buyer(`${P}dup@richco.test`, [[dby, 2]]); const o = (await checkout(a.b, a.addressId)).body; const rzp = o.payment.razorpayOrderId;
    const pid = await pay(rzp, o.order.total_paise);
    const ent = { id: pid, order_id: rzp, amount: o.order.total_paise, status: "captured" };
    const res = await Promise.all([...Array.from({ length: 6 }, () => verify(a.b, rzp, pid)), hook("payment.captured", ent, "evt_same"), hook("payment.captured", ent, "evt_same"), hook("order.paid", ent)]);
    expect(res.every((r) => r.status === 200)).toBe(true);
    expect(await inv(SKU)).toEqual({ quantity: 8, reserved: 0 });
    expect((await service.from("email_outbox").select("id").eq("order_id", o.order.id)).data).toHaveLength(2);       // one confirmation + one payment mail, not 9
    expect((await service.from("inventory_adjustments").select("id").eq("reason", `order ${(await service.from("orders").select("order_number").eq("id", o.order.id).single()).data!.order_number}`)).data).toHaveLength(1);
  });

  it("two simultaneous cancel+refund requests produce ONE provider refund, one refund row and one restock", async () => {
    await setInv(SKU, 10, 0);
    const a = await buyer(`${P}rf@richco.test`, [[dby, 2]]); const o = (await checkout(a.b, a.addressId)).body;
    await verify(a.b, o.payment.razorpayOrderId, await pay(o.payment.razorpayOrderId, o.order.total_paise));
    expect(await inv(SKU)).toEqual({ quantity: 8, reserved: 0 });
    const before = mock.state.refunds.length;
    const [r1, r2, r3] = await Promise.all([1, 2, 3].map(() => adm(`/api/admin/orders/${o.order.id}/cancel`, { method: "POST", json: { reason: "race" } })));
    const codes = [r1.status, r2.status, r3.status].sort();
    expect(codes.filter((c) => c === 200)).toHaveLength(1); expect(codes.filter((c) => c !== 200).every((c) => c === 409 || c === 422)).toBe(true);
    expect(mock.state.refunds.length - before).toBe(1);                                              // the provider was asked once
    expect((await service.from("refunds").select("id,status").eq("order_id", o.order.id)).data).toHaveLength(1);
    expect(await inv(SKU)).toEqual({ quantity: 10, reserved: 0 });                                   // restocked once
  });

  it("a partial refund and a full refund racing cannot exceed the order total", async () => {
    await setInv(SKU, 10, 0);
    const a = await buyer(`${P}rf2@richco.test`, [[dby, 1]]); const o = (await checkout(a.b, a.addressId)).body; const total = o.order.total_paise;
    await verify(a.b, o.payment.razorpayOrderId, await pay(o.payment.razorpayOrderId, total));
    const rs = await Promise.all([adm(`/api/admin/orders/${o.order.id}/refund`, { method: "POST", json: { reason: "a", amount_paise: Math.floor(total * 0.7) } }), adm(`/api/admin/orders/${o.order.id}/refund`, { method: "POST", json: { reason: "b", amount_paise: Math.floor(total * 0.7) } })]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 422]);
    const sum = (await service.from("refunds").select("amount_paise").eq("order_id", o.order.id).eq("status", "processed")).data!.reduce((s, r) => s + r.amount_paise, 0);
    expect(sum).toBeLessThanOrEqual(total);
  });
});