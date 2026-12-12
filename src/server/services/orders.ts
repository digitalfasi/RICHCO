import "server-only";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendOrderEmail } from "../email/outbox";
import type { OrderMail, Template } from "../email/templates";
import { HttpError } from "../http";
import { errInfo, log } from "../log";
import { getOnlinePaymentStatus, getProviderAdapter, type OnlinePaymentAdapter } from "../payments/provider";
import type { Json } from "@/lib/database.types";
import { addressInput } from "./account";

const site = () => (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const rpc = async (fn: string, args: Record<string, unknown>) => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (createAdminClient().rpc as any)(fn, args);
  if (error) throw mapDbError(error);
  return data;
};
function mapDbError(e: { code?: string; message: string }): Error {
  const m = e.message;
  if (m.startsWith("cart_invalid")) return Object.assign(new HttpError(409, "cart_invalid"), { detail: m });
  if (m.includes("amount_mismatch")) return new HttpError(409, "amount_mismatch");
  if (m.includes("not_cancellable")) return new HttpError(409, "not_cancellable");
  if (m.includes("admin_required")) return new HttpError(403, "admin_only");              // A0: refunds / paid cancellations are Admin-only (also enforced in SQL)
  if (m.includes("payment_in_progress")) return new HttpError(409, "payment_in_progress");   // A0: a payment exists, so the order cannot be cancelled as "unpaid"
  if (m.includes("invalid_refund_amount")) return new HttpError(422, "invalid_refund_amount");
  if (m.includes("nothing_to_refund") || m.includes("no_captured_payment")) return new HttpError(409, m.includes("nothing") ? "nothing_to_refund" : "no_captured_payment");
  if (m.includes("invalid_transition")) return new HttpError(409, "invalid_transition");
  if (m.includes("stale_version") || e.code === "40001") return new HttpError(409, "stale_version");
  if (m.startsWith("payment_method_ineligible")) return new HttpError(409, "payment_method_ineligible");
  if (m.includes("order_not_delivered")) return new HttpError(409, "order_not_delivered");
  if (m.includes("already_collected")) return new HttpError(409, "already_collected");
  if (m.includes("invalid_cod_payment_record")) return new HttpError(409, "invalid_cod_payment_record");
  if (m.includes("not_a_cod_order") || m.includes("not_unpaid_cod") || m.includes("cannot_cancel_after_shipping")) return new HttpError(409, "invalid_cod_operation");
  if (m.includes("returns_not_eligible_for_item") || m.includes("exchanges_not_eligible_for_item")) return new HttpError(409, "return_exchange_not_eligible");
  if (m.includes("return_window_unconfigured") || m.includes("exchange_window_unconfigured")) return new HttpError(409, "return_exchange_window_unconfigured");
  if (m.includes("return_window_expired") || m.includes("exchange_window_expired")) return new HttpError(409, "return_exchange_window_expired");
  if (m.includes("no_processed_item_refund")) return new HttpError(409, "no_processed_item_refund");
  if (m.includes("invalid_return_exchange_transition") || m.includes("request_already_exists")) return new HttpError(409, "invalid_return_exchange_transition");
  if (e.code === "P0002") return new HttpError(404, "not_found");
  return new Error(m);
}

// ---------------- email data ----------------
async function mailData(orderId: string, extra: Partial<OrderMail> = {}): Promise<{ to: string | null; data: OrderMail } | null> {
  const db = createAdminClient();
  const { data: o } = await db.from("orders").select("*, items:order_items(product_name,size_label,quantity,unit_price_paise)").eq("id", orderId).single();
  if (!o) return null;
  const { data: p } = await db.from("profiles").select("full_name").eq("id", o.user_id).maybeSingle();
  const a = (o.shipping_address ?? {}) as Record<string, string>;
  return { to: o.email, data: {
    orderNumber: o.order_number, customerName: p?.full_name || a.recipient_name || "there", totalPaise: o.total_paise, shippingPaise: o.shipping_paise,
    items: (o.items as { product_name: string; size_label: string; quantity: number; unit_price_paise: number }[]).map((i) => ({ name: i.product_name, size: i.size_label, quantity: i.quantity, unitPaise: i.unit_price_paise })), address: a,
    trackingCarrier: o.tracking_carrier, trackingNumber: o.tracking_number, reason: o.cancel_reason, siteUrl: site(), ...extra } };
}
async function notify(orderId: string, templates: Template[], extra: Partial<OrderMail> = {}) {
  const m = await mailData(orderId, extra);
  if (m) for (const t of templates) await sendOrderEmail(orderId, m.to, t, m.data);
}

// ---------------- checkout ----------------
export const checkoutInput = z.object({
  addressId: z.string().uuid().optional(), address: addressInput.optional(),
  idempotencyKey: z.string().min(8).max(100), note: z.string().trim().max(1000).optional(),
  paymentMethod: z.enum(["online", "cod"]).default("online"),
}).refine((v) => v.addressId || v.address, "address required");

export async function quote(userId: string) {
  const [q, online] = await Promise.all([rpc("cart_quote", { p_user: userId }), getOnlinePaymentStatus()]);
  return { ...q, online_eligible: Boolean(q?.online_eligible) && online.ready };
}

function paymentParams(order: { id: string; order_number: string; total_paise: number }, providerOrderId: string, user: { email: string | null; name?: string | null }, keyId: string) {
  return { keyId, razorpayOrderId: providerOrderId, amount: order.total_paise, currency: "INR", orderNumber: order.order_number, orderId: order.id, name: "RICHCO", prefill: { email: user.email ?? "", name: user.name ?? "" } };
}

/** Creates (or replays) a COD or Online order; Online requires a verified configured provider. */
export async function checkout(user: { id: string; email: string | null }, input: z.infer<typeof checkoutInput>) {
  let adapter: Awaited<ReturnType<typeof getOnlinePaymentStatus>>["adapter"] = null;
  if (input.paymentMethod === "online") {
    const provider = await getOnlinePaymentStatus();
    if (!provider.ready || !provider.adapter) throw new HttpError(503, "payments_not_configured");
    adapter = provider.adapter;
  }
  const db = createAdminClient();
  let address = input.address as Record<string, unknown> | undefined;
  if (input.addressId) {
    const { data } = await db.from("addresses").select("recipient_name, phone, line1, line2, city, state, postal_code, country_code").eq("id", input.addressId).eq("user_id", user.id).maybeSingle();
    if (!data) throw new HttpError(404, "address_not_found");
    address = data;
  }
  if (!address) throw new HttpError(422, "address_required");
  const { is_default: _d, label: _l, ...snapshot } = address as Record<string, unknown>; void _d; void _l;
  const created = await rpc("create_order_from_cart", {
    p_user: user.id, p_address: snapshot as Json, p_idem: input.idempotencyKey, p_email: user.email, p_note: input.note ?? null,
    ...(input.paymentMethod === "cod" ? { p_payment_method: "cod" } : {}),
  });
  const orderId: string = created.order_id;
  const orderRow = { id: orderId, order_number: created.order_number as string, total_paise: created.total_paise as number };

  if (input.paymentMethod === "cod") {
    if (!created.replayed) await notify(orderId, ["order_confirmation"]);
    return { order: orderRow, paymentMethod: "cod" as const, payment: null };
  }

  const keyId = adapter!.clientConfig().keyId;
  const pay = await db.from("payments").select("provider_order_id").eq("order_id", orderId).maybeSingle();
  if (created.replayed && created.status !== "pending_payment") throw new HttpError(409, "order_not_payable");
  if (pay.data?.provider_order_id) return { order: orderRow, paymentMethod: "online" as const, payment: paymentParams(orderRow, pay.data.provider_order_id, user, keyId) };
  try {
    const r = await adapter!.createOrder(orderRow.total_paise, orderRow.order_number, { order_id: orderId });
    const stored = (await rpc("attach_provider_order", { p_order: orderId, p_provider_order: r.id })) as string;
    return { order: orderRow, paymentMethod: "online" as const, payment: paymentParams(orderRow, stored, user, keyId) };
  } catch (e) {
    await rpc("cancel_unpaid_order", { p_order: orderId, p_actor: null, p_reason: "Payment could not be started" }).catch(() => undefined);
    throw e;
  }
}

/** Re-open payment for an existing unpaid order (e.g. after a failed attempt). */
export async function payExisting(user: { id: string; email: string | null }, orderId: string) {
  const provider = await getOnlinePaymentStatus();
  if (!provider.ready || !provider.adapter) throw new HttpError(503, "payments_not_configured");
  const db = createAdminClient();
  const { data: o } = await db.from("orders").select("id, order_number, total_paise, status, payment_status, user_id").eq("id", orderId).eq("user_id", user.id).maybeSingle();
  if (!o) throw new HttpError(404, "not_found");
  if (o.status !== "pending_payment") throw new HttpError(409, "order_not_payable");
  const { data: p } = await db.from("payments").select("provider, provider_order_id").eq("order_id", orderId).maybeSingle();
  if (!p || !p.provider_order_id) throw new HttpError(409, "order_not_payable");
  if (p.provider && p.provider !== provider.provider) throw new HttpError(409, "payment_provider_mismatch");
  const { keyId } = provider.adapter.clientConfig();
  return { order: o, payment: paymentParams(o, p.provider_order_id, user, keyId) };
}

// ---------------- settlement (shared by verify + webhook) ----------------
async function settle(providerOrderId: string, paymentId: string, amount: number, method: string | undefined, sigVerified: boolean) {
  const r = await rpc("mark_order_paid", { p_provider_order: providerOrderId, p_provider_payment: paymentId, p_amount: amount, p_method: method ?? null, p_sig_verified: sigVerified });
  if (r.result === "paid") await notify(r.order_id, ["order_confirmation", "payment_confirmation"]);
  return r as { result: string; order_id?: string };
}
async function settleProviderPayment(adapter: OnlinePaymentAdapter, paymentId: string, expectedOrder: string | null, sigVerified: boolean) {
  const p = await adapter.fetchPayment(paymentId);                                 // never trust the browser or the payload: ask the provider
  if (expectedOrder && p.order_id !== expectedOrder) throw new HttpError(400, "payment_order_mismatch");
  let status = p.status;
  if (status === "authorized") status = (await adapter.capturePayment(p.id, p.amount)).status;
  if (status === "captured" || status === "refunded") return { state: "paid" as const, ...(await settle(p.order_id, p.id, p.amount, p.method, sigVerified)) };
  if (status === "failed") { await rpc("mark_payment_failed", { p_provider_order: p.order_id, p_provider_payment: p.id, p_code: p.error_code ?? "failed", p_desc: p.error_description ?? "" }); return { state: "failed" as const }; }
  return { state: "pending" as const };
}

export const verifyInput = z.object({ razorpay_order_id: z.string().min(5).max(80), razorpay_payment_id: z.string().min(5).max(80), razorpay_signature: z.string().min(10).max(200) });

/** Customer callback after Checkout. The signature is necessary but NOT sufficient: the payment is re-fetched from the provider and the amount/order checked. */
export async function verifyCheckout(userId: string, input: z.infer<typeof verifyInput>) {
  const db = createAdminClient();
  const { data: pay } = await db.from("payments").select("order_id, provider, orders!inner(user_id, order_number, status, payment_status, total_paise)").eq("provider_order_id", input.razorpay_order_id).maybeSingle();
  const ord = pay && (Array.isArray(pay.orders) ? pay.orders[0] : pay.orders);
  if (!pay || !ord || ord.user_id !== userId) throw new HttpError(404, "not_found");
  const adapter = getProviderAdapter(pay.provider);
  if (!adapter || !adapter.isConfigured()) throw new HttpError(503, "payments_not_configured");
  if (!adapter.verifyCheckoutSignature(input.razorpay_order_id, input.razorpay_payment_id, input.razorpay_signature)) throw new HttpError(400, "invalid_signature");
  const r = await settleProviderPayment(adapter, input.razorpay_payment_id, input.razorpay_order_id, true);
  const { data: o } = await db.from("orders").select("id, order_number, status, payment_status, total_paise").eq("id", pay.order_id).single();
  return { result: r.state === "paid" ? r.result : r.state, order: o };
}

// ---------------- webhook ----------------
type Evt = { event: string; payload: { payment?: { entity: { id: string; order_id: string; amount: number; method?: string; status: string; error_code?: string; error_description?: string } }; refund?: { entity: { id: string; payment_id: string; amount: number; status: string; notes?: Record<string, string> } } } };

export async function handleWebhook(raw: string, signature: string | null, eventIdHeader: string | null, providerId = "razorpay"): Promise<{ status: number; body: Record<string, unknown> }> {
  if (raw.length > 1_000_000) return { status: 413, body: { error: "payload_too_large" } };
  const adapter = getProviderAdapter(providerId);
  if (!adapter) return { status: 400, body: { error: "unknown_provider" } };
  try {
    if (!adapter.verifyWebhookSignature(raw, signature)) return { status: 400, body: { error: "invalid_signature" } };
  } catch {
    return { status: 503, body: { error: "payments_not_configured" } };
  }
  let evt: Evt;
  try { evt = JSON.parse(raw); } catch { return { status: 400, body: { error: "invalid_json" } }; }
  const db = createAdminClient();
  const eventId = eventIdHeader || `body:${(await import("node:crypto")).createHash("sha256").update(raw).digest("hex")}`;
  await db.from("payment_webhook_events").upsert({ provider_event_id: eventId, event_type: evt.event, payload: evt as unknown as Json }, { onConflict: "provider_event_id", ignoreDuplicates: true });
  const { data: row } = await db.from("payment_webhook_events").select("id, status, attempts").eq("provider_event_id", eventId).single();
  if (!row) return { status: 500, body: { error: "event_store_failed" } };
  if (row.status === "processed" || row.status === "ignored") return { status: 200, body: { duplicate: true } };   // idempotent: already handled
  await db.from("payment_webhook_events").update({ attempts: row.attempts + 1 }).eq("id", row.id);
  try {
    const result = await processEvent(evt, adapter);
    await db.from("payment_webhook_events").update({ status: result === "ignored" ? "ignored" : "processed", processed_at: new Date().toISOString(), error: null }).eq("id", row.id);
    return { status: 200, body: { ok: true, result } };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "error";
    await db.from("payment_webhook_events").update({ status: "failed", error: msg.slice(0, 300) }).eq("id", row.id);
    return { status: 500, body: { error: "processing_failed" } };                    // non-2xx => provider retries; the same event id is re-processed safely
  }
}

async function processEvent(evt: Evt, adapter: OnlinePaymentAdapter): Promise<string> {
  const pe = evt.payload.payment?.entity, re = evt.payload.refund?.entity;
  switch (evt.event) {
    case "payment.captured": case "order.paid": case "payment.authorized": {
      if (!pe) return "ignored";
      const r = await settleProviderPayment(adapter, pe.id, pe.order_id, false);   // re-verified against provider, not the webhook body
      return r.state;
    }
    case "payment.failed": {
      if (!pe) return "ignored";
      return (await rpc("mark_payment_failed", { p_provider_order: pe.order_id, p_provider_payment: pe.id, p_code: pe.error_code ?? "failed", p_desc: pe.error_description ?? "" })).result;
    }
    case "refund.created": case "refund.processed": case "refund.failed": {
      if (!re) return "ignored";
      const { data: pay } = await createAdminClient().from("payments").select("order_id").eq("provider_payment_id", re.payment_id).maybeSingle();
      if (!pay) return "ignored";
      const status = re.status === "processed" ? "processed" : re.status === "failed" ? "failed" : "pending";
      const restock = re.notes?.restock === "0" ? false : true;
      const r = await rpc("record_webhook_refund", { p_order: pay.order_id, p_provider_refund: re.id, p_amount: re.amount, p_status: status, p_reason: "Refund via payment provider", p_restock: restock });
      if (status === "processed") await notify(pay.order_id, ["refund_issued"], { refundPaise: re.amount });
      return r.restocked ? "refunded_restocked" : "refunded";
    }
    default: return "ignored";
  }
}

// ---------------- cancellation / refunds ----------------
async function refundOrder(orderId: string, actorId: string | null, reason: string, amount: number | null, restock: boolean, orderItemId: string | null = null) {
  const db = createAdminClient();
  const { data: ord } = await db.from("orders").select("id, status").eq("id", orderId).maybeSingle();
  const { data: pay } = await db.from("payments").select("provider").eq("order_id", orderId).maybeSingle();
  if (ord && pay?.provider === "cod") {
    const res = await rpc("record_cod_refund", { p_order: orderId, p_amount: amount, p_reason: reason, p_actor: actorId, p_restock: restock, p_order_item: orderItemId });
    await notify(orderId, ["refund_issued"], { refundPaise: Number(res.refund_paise ?? amount ?? 0) });
    return { refund: { id: "cod", status: "processed" }, ...res };
  }
  const adapter = getProviderAdapter(pay?.provider ?? "razorpay");
  if (!adapter || !adapter.isConfigured()) throw new HttpError(503, "payments_not_configured");
  // 1) reserve the refund amount under the order row lock (two concurrent requests can never both pass the capacity check)
  const r = (await rpc("reserve_refund", { p_order: orderId, p_amount: amount, p_reason: reason, p_actor: actorId, p_order_item: orderItemId })) as { refund_row: string; amount_paise: number; provider_payment_id: string; order_number: string };
  let rf;
  try {
    // 2) call the provider; the reservation id doubles as the refund idempotency key
    const notes: Record<string, string> = { order_id: orderId, reason: reason.slice(0, 200), restock: restock ? "1" : "0" };
    if (orderItemId) notes.order_item_id = orderItemId;
    rf = await adapter.refundPayment(r.provider_payment_id, r.amount_paise, r.refund_row, notes);
  } catch (e) {
    await rpc("release_refund", { p_row: r.refund_row }).catch(() => undefined);   // provider failed: free the reservation, nothing else changed
    throw e;
  }
  // 3) replace the reservation with the real refund (idempotent with webhooks) and restock if cancelling before shipment
  const res = await rpc("record_refund", { p_order: orderId, p_provider_refund: rf.id, p_amount: r.amount_paise, p_status: rf.status === "processed" ? "processed" : rf.status === "failed" ? "failed" : "pending", p_reason: reason, p_actor: actorId, p_restock: restock, p_placeholder: r.refund_row, p_order_item: orderItemId });
  if (rf.status !== "failed") await notify(orderId, [res.restocked ? "order_cancelled" : "refund_issued", ...(res.restocked ? (["refund_issued"] as Template[]) : [])], { refundPaise: r.amount_paise });
  return { refund: rf, ...res };
}
export const cancelAndRefund = (orderId: string, actorId: string, reason: string) => refundOrder(orderId, actorId, reason, null, true, null);
export const refundOnly = (orderId: string, actorId: string, reason: string, amount: number | null, orderItemId: string | null = null) => refundOrder(orderId, actorId, reason, amount, false, orderItemId);

/** Customer cancellation. Unpaid online or pre-ship COD: cancelled directly. Paid orders require Admin-processed refunds (A0). */
export async function customerCancel(userId: string, orderId: string, reason: string) {
  const db = createAdminClient();
  const { data: o } = await db.from("orders").select("id, status, payment_status").eq("id", orderId).eq("user_id", userId).maybeSingle();
  if (!o) throw new HttpError(404, "not_found");
  if (o.status === "pending_payment" && o.payment_status !== "paid") {
    await rpc("cancel_unpaid_order", { p_order: orderId, p_actor: userId, p_reason: reason || "Cancelled by customer" });
    await notify(orderId, ["order_cancelled"]);
    return { status: "cancelled" };
  }
  if (o.payment_status === "unpaid" && ["placed", "confirmed", "processing"].includes(o.status as string)) {
    await rpc("cancel_cod_order", { p_order: orderId, p_actor: userId, p_reason: reason || "Cancelled by customer" });
    await notify(orderId, ["order_cancelled"]);
    return { status: "cancelled" };
  }
  throw new HttpError(409, "cancellation_not_allowed");
}

// ---------------- admin fulfilment, COD collection & returns/exchanges ----------------
export const statusInput = z.object({ status: z.enum(["confirmed", "processing", "shipped", "delivered"]), note: z.string().max(500).optional(), tracking_carrier: z.string().max(60).optional(), tracking_number: z.string().max(80).optional(), version: z.number().int().min(1).optional() });
export async function advanceOrder(orderId: string, actorId: string, input: z.infer<typeof statusInput>) {
  const r = await rpc("update_order_status", { p_order: orderId, p_to: input.status, p_actor: actorId, p_note: input.note ?? null, p_carrier: input.tracking_carrier ?? null, p_tracking: input.tracking_number ?? null, p_version: input.version ?? null });
  if (input.status !== "confirmed") {
    await notify(orderId, [input.status === "processing" ? "order_processing" : input.status === "shipped" ? "order_shipped" : "order_delivered"]);
  }
  return r;
}
export async function recordCodCollection(orderId: string, actorId: string, amountPaise: number, note: string | null) {
  return rpc("record_cod_collection", { p_order: orderId, p_actor: actorId, p_amount: amountPaise, p_note: note });
}
const RETURN_EXCHANGE_MAIL_TEMPLATES: Record<string, Template> = {
  return_requested: "return_requested",
  return_approved: "return_approved",
  return_rejected: "return_rejected",
  exchange_requested: "exchange_requested",
  exchange_approved: "exchange_approved",
  exchange_rejected: "exchange_rejected",
  exchange_completed: "exchange_completed",
};

async function notifyReturnExchange(orderId: string, orderItemId: string, nextStatus: string, note: string | null) {
  const template = RETURN_EXCHANGE_MAIL_TEMPLATES[nextStatus];
  if (!template) return;
  try {
    const { data: item } = await createAdminClient()
      .from("order_items")
      .select("product_name, size_label, quantity, return_exchange_note")
      .eq("id", orderItemId)
      .eq("order_id", orderId)
      .maybeSingle();
    await notify(orderId, [template], {
      itemName: item?.product_name ?? null,
      itemSize: item?.size_label ?? null,
      itemQuantity: item?.quantity ?? null,
      returnExchangeNote: note ?? item?.return_exchange_note ?? null,
    });
  } catch (e) {
    log("error", "email_enqueue_failed", errInfo(e));
  }
}

export async function requestReturnExchange(orderId: string, orderItemId: string, type: "return" | "exchange", actorId: string, note: string | null) {
  const res = (await rpc("request_return_exchange", { p_order: orderId, p_order_item: orderItemId, p_type: type, p_actor: actorId, p_note: note })) as {
    order_id: string;
    order_item_id: string;
    return_exchange_status: string;
  };
  await notifyReturnExchange(orderId, orderItemId, res?.return_exchange_status ?? (type === "return" ? "return_requested" : "exchange_requested"), note);
  return res;
}
export async function updateReturnExchangeStatus(orderId: string, orderItemId: string, status: string, actorId: string, note: string | null) {
  const res = (await rpc("update_return_exchange_status", { p_order: orderId, p_order_item: orderItemId, p_status: status, p_actor: actorId, p_note: note })) as {
    order_id: string;
    order_item_id: string;
    return_exchange_status: string;
  };
  await notifyReturnExchange(orderId, orderItemId, res?.return_exchange_status ?? status, note);
  return res;
}
export async function cancelUnpaidByStaff(orderId: string, actorId: string, reason: string) {
  const { data: o } = await createAdminClient().from("orders").select("status").eq("id", orderId).maybeSingle();
  const r = o && (o.status as string) !== "pending_payment"
    ? await rpc("cancel_cod_order", { p_order: orderId, p_actor: actorId, p_reason: reason })
    : await rpc("cancel_unpaid_order", { p_order: orderId, p_actor: actorId, p_reason: reason });
  await notify(orderId, ["order_cancelled"]);
  return r;
}

/** Each step runs independently: a failure in one (e.g. mail provider down) never prevents the others, and the run reports per-step results. */
export async function runMaintenance() {
  const db = createAdminClient();
  const out: { expired: number | null; minutes: number; refundPlaceholdersPurged: number | null; emails: { attempted: number; sent: number } | null; errors: string[] } = { expired: null, minutes: 30, refundPlaceholdersPurged: null, emails: null, errors: [] };
  try {
    const { data: s } = await db.from("settings").select("value").eq("key", "inventory.reservation_minutes").maybeSingle();
    out.minutes = typeof s?.value === "number" && s.value > 0 ? s.value : 30;       // technical default while the policy is unconfirmed
    out.expired = (await rpc("expire_unpaid_orders", { p_minutes: out.minutes })) as number;
  } catch (e) { out.errors.push("expire_orders"); log("error", "maintenance_step_failed", { step: "expire_orders", ...errInfo(e) }); }
  try { out.refundPlaceholdersPurged = (await rpc("purge_stale_refund_placeholders", {})) as number; }
  catch (e) { out.errors.push("refund_placeholders"); log("error", "maintenance_step_failed", { step: "refund_placeholders", ...errInfo(e) }); }
  try { const { processOutbox } = await import("../email/outbox"); out.emails = await processOutbox(); }
  catch (e) { out.errors.push("email_outbox"); log("error", "maintenance_step_failed", { step: "email_outbox", ...errInfo(e) }); }
  log("info", "maintenance_run", { expired: out.expired, purged: out.refundPlaceholdersPurged, emails: out.emails, errors: out.errors });
  return out;
}