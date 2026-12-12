"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatMoney } from "@/lib/format";
import { openCheckout, type PaymentParams } from "../checkout/razorpay";
import { Img } from "../Img";
import { useStore } from "../StoreProvider";
import { post } from "./api";
import { STATUS_LABEL } from "./OrdersList";
import { getReturnExchangeEligibility, ReturnExchangeModal, type OrderItemForReturn, type PolicySnapshot } from "./ReturnExchangeModal";

function hasWindow(v: number | string | null | undefined): boolean {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0;
  }
  return false;
}

function preDeliveryPolicyHint(orderStatus: string, snap: PolicySnapshot | null | undefined): string | null {
  if (orderStatus === "delivered" || orderStatus === "cancelled" || !snap) return null;
  const retOk = snap.returns_eligible === true && hasWindow(snap.returns_window_days);
  const excOk = snap.exchanges_eligible === true && hasWindow(snap.exchanges_window_days);
  if (retOk && excOk) return "Returns & exchanges available after delivery.";
  if (retOk) return "Returns available after delivery.";
  if (excOk) return "Exchanges available after delivery.";
  return null;
}

const RE_STATUS_LABEL: Record<string, string> = {
  return_requested: "Return requested · Under review",
  return_approved: "Return approved",
  return_rejected: "Return declined",
  return_in_progress: "Return in progress",
  returned: "Returned · Received",
  refund_pending: "Refund pending",
  refund_processed: "Refund processed",
  exchange_requested: "Exchange requested · Under review",
  exchange_approved: "Exchange approved",
  exchange_rejected: "Exchange declined",
  exchange_in_progress: "Exchange in progress",
  exchange_completed: "Exchange completed",
};

function fmtDateTime(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return null;
  return d.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

function reTone(status: string): "ok" | "bad" | "warn" {
  if (status.endsWith("_rejected")) return "bad";
  if (["returned", "refund_processed", "exchange_completed", "return_approved", "exchange_approved"].includes(status)) return "ok";
  return "warn";
}

function orderBadgeTone(status: string): "ok" | "bad" | "warn" | "info" {
  if (status === "delivered") return "ok";
  if (status === "cancelled") return "bad";
  if (status === "pending_payment") return "warn";
  return "info";
}

function paymentStatusLabel(method: string, status: string): string {
  if (method === "cod" && status === "unpaid") return "Due on delivery";
  if (status === "partially_refunded") return "Partially refunded";
  return status.charAt(0).toUpperCase() + status.slice(1).replace(/_/g, " ");
}

const ORDER_DETAIL_CSS = `
.od-wrap{max-width:1120px;margin:0 auto;color:var(--ink,#1b1917)}
.od-topbar{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:18px;flex-wrap:wrap}
.od-back{display:inline-flex;align-items:center;gap:6px;font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--ink,#1b1917);border-bottom:1px solid var(--line,#d9d5d0);padding-bottom:3px;transition:border-color .16s}
.od-back:hover{border-color:var(--dark,#171513)}
.od-head-card{background:var(--paper,#faf9f7);border:1px solid var(--line,#d9d5d0);padding:26px 28px;display:flex;justify-content:space-between;align-items:flex-start;gap:20px;flex-wrap:wrap;margin-bottom:20px}
.od-kicker{font-size:10px;letter-spacing:.18em;text-transform:uppercase;color:var(--muted,#7d756e);margin-bottom:6px}
.od-number{font-family:var(--serif,Georgia,serif);font-size:30px;font-weight:500;line-height:1.1;margin:0;color:var(--ink,#1b1917)}
.od-meta{margin:8px 0 0;font-size:13px;color:var(--muted,#7d756e);line-height:1.5}
.od-head-right{display:flex;flex-direction:column;align-items:flex-end;gap:12px}
.od-pill{display:inline-flex;align-items:center;padding:5px 12px;font-size:10px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;border:1px solid var(--line,#d9d5d0);background:var(--white,#fff);color:var(--ink,#1b1917)}
.od-pill.ok{background:#f1f6f1;border-color:#bfd4c0;color:#234e26}
.od-pill.warn{background:#fbf6ec;border-color:#e4cfa6;color:#7a5200}
.od-pill.bad{background:#fdf3f2;border-color:#ecc6c3;color:#931f18}
.od-pill.info{background:#f3f5f8;border-color:#cfd7e3;color:#243b53}
.od-actions{display:flex;gap:10px;flex-wrap:wrap}
.od-btn{display:inline-flex;align-items:center;justify-content:center;min-height:40px;padding:0 18px;font-size:10px;font-weight:600;letter-spacing:.13em;text-transform:uppercase;border:1px solid transparent;transition:background .16s,border-color .16s,opacity .16s}
.od-btn-pri{background:var(--dark,#171513);color:#fff;border-color:var(--dark,#171513)}
.od-btn-pri:hover:not(:disabled){background:#2c2824}
.od-btn-sec{background:var(--white,#fff);color:var(--ink,#1b1917);border-color:var(--dark,#171513)}
.od-btn-sec:hover:not(:disabled){background:#f5f0e8}
.od-btn:disabled{opacity:.45;cursor:not-allowed}
.od-banner{padding:12px 16px;border:1px solid var(--line,#d9d5d0);background:var(--paper,#faf9f7);font-size:13px;line-height:1.5;margin-bottom:18px}
.od-banner.warn{border-color:#d8b774;background:#fffaf0;color:#724c00}
.od-banner.bad{border-color:#dca7a3;background:#fff6f5;color:#931f18}
.od-card{background:var(--white,#fff);border:1px solid var(--line,#d9d5d0);padding:24px 26px}
.od-card-title{font-family:var(--serif,Georgia,serif);font-size:21px;font-weight:500;margin:0 0 18px;color:var(--ink,#1b1917)}
.od-track{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;position:relative}
.od-step{position:relative;display:flex;flex-direction:column;gap:5px;padding-top:2px}
.od-step-top{display:flex;align-items:center;gap:10px}
.od-dot{width:22px;height:22px;border-radius:50%;border:1px solid var(--line,#d9d5d0);background:var(--white,#fff);display:grid;place-items:center;font-size:11px;flex-shrink:0;color:var(--muted,#7d756e)}
.od-step.done .od-dot{background:var(--dark,#171513);border-color:var(--dark,#171513);color:#fff}
.od-step.current .od-dot{border:2px solid var(--dark,#171513);background:#f6f1ea;color:var(--dark,#171513);font-weight:700}
.od-line{flex:1;height:1px;background:var(--line,#d9d5d0)}
.od-step.done .od-line{background:var(--dark,#171513)}
.od-step:last-child .od-line{display:none}
.od-step-name{font-size:13px;font-weight:600;color:var(--ink,#1b1917)}
.od-step.upcoming .od-step-name{color:var(--muted,#7d756e);font-weight:500}
.od-step-sub{font-size:12px;color:var(--muted,#7d756e);line-height:1.45}
.od-tracking-box{margin-top:16px;padding:12px 14px;background:var(--paper,#faf9f7);border:1px solid var(--line,#d9d5d0);font-size:13px;display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}
.od-history-acc{margin-top:18px;border-top:1px solid var(--line,#d9d5d0);padding-top:14px}
.od-history-acc summary{cursor:pointer;font-size:11px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:var(--muted,#7d756e);list-style:none}
.od-history-acc summary::-webkit-details-marker{display:none}
.od-history-list{list-style:none;padding:0;margin:12px 0 0}
.od-history-list li{padding:10px 0;border-bottom:1px solid #efece8;font-size:13px;line-height:1.5}
.od-history-list li:last-child{border-bottom:0;padding-bottom:0}
.od-grid{display:grid;grid-template-columns:1.45fr 1fr;gap:20px;margin-top:20px;align-items:start}
.od-stack{display:flex;flex-direction:column;gap:20px}
.od-item{display:grid;grid-template-columns:92px 1fr auto;gap:16px;padding:18px 0;border-bottom:1px solid var(--line,#d9d5d0);align-items:start}
.od-item:first-of-type{padding-top:0}
.od-item:last-of-type{border-bottom:0;padding-bottom:0}
.od-thumb{width:92px;height:108px;background:#f4f3f1;border:1px solid var(--line,#d9d5d0);display:grid;place-items:center;overflow:hidden}
.od-thumb img{width:100%;height:100%;object-fit:contain;padding:8px}
.od-thumb-ph{font-family:var(--serif,Georgia,serif);font-size:12px;letter-spacing:.16em;color:var(--muted,#7d756e)}
.od-item-name{font-size:15px;font-weight:600;color:var(--ink,#1b1917);margin:0}
.od-item-specs{margin:4px 0 0;font-size:12px;color:var(--muted,#7d756e);line-height:1.5}
.od-item-price{font-size:15px;font-weight:600;text-align:right;white-space:nowrap}
.od-item-unit{font-size:11px;color:var(--muted,#7d756e);text-align:right;margin-top:3px}
.od-re-box{margin-top:10px;padding:10px 12px;background:var(--paper,#faf9f7);border:1px solid var(--line,#d9d5d0);font-size:12px;line-height:1.5}
.od-re-top{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.od-re-btn{display:inline-flex;align-items:center;min-height:34px;padding:0 14px;border:1px solid var(--dark,#171513);background:var(--white,#fff);color:var(--ink,#1b1917);font-size:10px;font-weight:600;letter-spacing:.11em;text-transform:uppercase;transition:background .16s}
.od-re-btn:hover{background:#f5f0e8}
.od-sum-row{display:flex;justify-content:space-between;gap:12px;font-size:13px;padding:7px 0;color:var(--ink,#1b1917)}
.od-sum-row.muted{color:var(--muted,#7d756e)}
.od-sum-total{border-top:1px solid var(--line,#d9d5d0);margin-top:8px;padding-top:12px;font-size:16px;font-weight:700}
.od-sum-sep{border-top:1px dashed var(--line,#d9d5d0);margin-top:8px;padding-top:10px}
.od-addr{font-size:13px;line-height:1.7;color:var(--ink,#1b1917);overflow-wrap:anywhere;margin:0}
@media(max-width:920px){
  .od-grid{grid-template-columns:1fr}
  .od-head-right{align-items:flex-start}
}
@media(max-width:640px){
  .od-head-card,.od-card{padding:18px 16px}
  .od-number{font-size:24px}
  .od-track{grid-template-columns:1fr;gap:14px}
  .od-line{display:none}
  .od-item{grid-template-columns:72px 1fr;gap:12px}
  .od-thumb{width:72px;height:86px}
  .od-item-price-col{grid-column:2;display:flex;justify-content:space-between;align-items:baseline;border-top:1px solid #f0ede8;padding-top:8px;margin-top:4px}
  .od-item-price,.od-item-unit{text-align:left}
}
`;

/* eslint-disable @typescript-eslint/no-explicit-any */
export function OrderDetail({ id }: { id: string }) {
  const [o, setO] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const { toast } = useStore();
  const [tick, setTick] = useState(0);
  const load = () => setTick((n) => n + 1);
  const [reqItem, setReqItem] = useState<OrderItemForReturn | null>(null);
  const [reConfirm, setReConfirm] = useState<string | null>(null);

  useEffect(() => {
    let on = true;
    fetch(`/api/account/orders/${id}`, { credentials: "same-origin", cache: "no-store" })
      .then(async (r) => {
        if (!on) return;
        if (r.ok) setO(await r.json());
        else setErr(r.status === 404 ? "We couldn’t find that order." : "We couldn’t load this order.");
      })
      .catch(() => {
        if (on) setErr("We couldn’t load this order.");
      });
    return () => {
      on = false;
    };
  }, [id, tick]);

  async function cancel() {
    if (!window.confirm("Cancel this order?")) return;
    setBusy(true);
    setMsg(null);
    const r = await post(`/api/account/orders/${id}/cancel`, { reason: "Cancelled by customer" });
    setBusy(false);
    if (r.ok) {
      toast("Order cancelled");
      load();
    } else {
      setMsg(r.data.error === "cancellation_not_allowed" ? "This order can no longer be cancelled online. Please contact support." : "We couldn’t cancel this order.");
    }
  }

  async function payNow() {
    setBusy(true);
    setMsg(null);
    const r = await post(`/api/account/orders/${id}/pay`, {});
    if (!r.ok) {
      setBusy(false);
      return setMsg("We couldn’t restart the payment.");
    }
    const out = await openCheckout((r.data as unknown as { payment: PaymentParams }).payment);
    setBusy(false);
    if (out.kind === "failed" || out.kind === "error") setMsg(out.message);
    else if (out.kind !== "dismissed") load();
  }

  if (err) return <div className="empty"><h2>{err}</h2><Link className="btn btnDark" href="/account/orders">Back to your orders</Link></div>;
  if (!o) return <div className="empty"><p>Loading…</p></div>;

  const a = (o.shipping_address ?? {}) as Record<string, string>;
  const history: any[] = Array.isArray(o.history) ? o.history : [];
  const findHistoryTime = (statuses: string[]) => history.find((h) => statuses.includes(h.to_status))?.created_at ?? null;

  const isCancelled = o.status === "cancelled";
  const isDelivered = o.status === "delivered";
  const isShipped = o.status === "shipped" || isDelivered;
  const isPlaced = o.status !== "pending_payment" && !isCancelled;

  const placedTime = fmtDateTime(findHistoryTime(["placed", "paid", "confirmed"]) ?? o.created_at);
  const shippedTime = fmtDateTime(o.shipped_at ?? findHistoryTime(["shipped"]));
  const deliveredTime = fmtDateTime(o.delivered_at ?? findHistoryTime(["delivered"]));

  const amountPaid = o.amount_paid_paise ?? (["paid", "partially_refunded", "refunded"].includes(o.payment_status) ? o.total_paise : 0);
  const outstanding = isCancelled ? 0 : Math.max(0, (o.total_paise ?? 0) - amountPaid);
  const canCustomerCancel =
    (o.status === "pending_payment" && o.payment_status !== "paid") ||
    (o.payment_status === "unpaid" && ["placed", "confirmed", "processing"].includes(o.status));

  return (
    <>
      <style>{ORDER_DETAIL_CSS}</style>
      <div className="od-wrap">
        <div className="od-topbar">
          <Link href="/account/orders" className="od-back">← All orders</Link>
        </div>

        <div className="od-head-card">
          <div>
            <div className="od-kicker">Order Summary</div>
            <h2 className="od-number">{o.order_number}</h2>
            <p className="od-meta">
              Placed {fmtDateTime(o.created_at)} · {o.payment_method === "cod" ? "Cash on Delivery" : "Online payment"}
            </p>
          </div>
          <div className="od-head-right">
            <span className={`od-pill ${orderBadgeTone(o.status)}`}>{STATUS_LABEL[o.status] ?? o.status}</span>
            {(o.status === "pending_payment" || canCustomerCancel) && (
              <div className="od-actions">
                {o.status === "pending_payment" && (
                  <button type="button" className="od-btn od-btn-pri" disabled={busy} onClick={payNow}>
                    Complete payment
                  </button>
                )}
                {canCustomerCancel && (
                  <button type="button" className="od-btn od-btn-sec" disabled={busy} onClick={cancel}>
                    Cancel order
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {reConfirm && <div className="od-banner" role="status">{reConfirm}</div>}
        {o.refund_required && <div className="od-banner warn" role="status">A refund for this order is being arranged.</div>}
        {msg && <div className="od-banner bad" role="alert">{msg}</div>}

        <div className="od-card">
          <h3 className="od-card-title">Order Tracking</h3>
          {isCancelled ? (
            <div className="od-banner bad" style={{ marginBottom: 0 }}>
              <b>Order cancelled</b>
              {o.cancel_reason ? ` — ${o.cancel_reason}` : ""}
              {fmtDateTime(o.cancelled_at ?? findHistoryTime(["cancelled"])) ? (
                <div style={{ marginTop: 4, fontSize: 12 }}>
                  Cancelled on {fmtDateTime(o.cancelled_at ?? findHistoryTime(["cancelled"]))}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="od-track" aria-label="Order progress">
              <div className={`od-step ${isPlaced ? "done" : "current"}`}>
                <div className="od-step-top">
                  <span className="od-dot" aria-hidden="true">{isPlaced ? "✓" : "1"}</span>
                  <span className="od-line" aria-hidden="true" />
                </div>
                <span className="od-step-name">{o.status === "pending_payment" ? "Awaiting payment" : "Placed"}</span>
                <span className="od-step-sub">{placedTime ?? "Pending"}</span>
              </div>

              <div className={`od-step ${isDelivered ? "done" : o.status === "shipped" ? "current" : "upcoming"}`}>
                <div className="od-step-top">
                  <span className="od-dot" aria-hidden="true">{isDelivered ? "✓" : "2"}</span>
                  <span className="od-line" aria-hidden="true" />
                </div>
                <span className="od-step-name">Shipped</span>
                <span className="od-step-sub">
                  {shippedTime ?? (o.status === "processing" ? "Preparing your order" : "Not yet shipped")}
                </span>
              </div>

              <div className={`od-step ${isDelivered ? "done" : "upcoming"}`}>
                <div className="od-step-top">
                  <span className="od-dot" aria-hidden="true">{isDelivered ? "✓" : "3"}</span>
                </div>
                <span className="od-step-name">Delivered</span>
                <span className="od-step-sub">{deliveredTime ?? (isShipped ? "In transit" : "Pending delivery")}</span>
              </div>
            </div>
          )}

          {o.tracking_number && (
            <div className="od-tracking-box">
              <span>Courier: <b>{o.tracking_carrier ?? "Carrier"}</b></span>
              <span>Tracking number: <b>{o.tracking_number}</b></span>
            </div>
          )}

          {history.length > 0 && (
            <details className="od-history-acc">
              <summary>Full activity log ({history.length})</summary>
              <ol className="od-history-list">
                {history.map((h: any, idx: number) => (
                  <li key={h.id ?? idx}>
                    <b>{STATUS_LABEL[h.to_status] ?? h.to_status}</b>
                    <span style={{ color: "var(--muted)" }}> · {fmtDateTime(h.created_at)}</span>
                    {h.note ? <div style={{ color: "var(--muted)", marginTop: 2 }}>{h.note}</div> : null}
                  </li>
                ))}
              </ol>
            </details>
          )}
        </div>

        <div className="od-grid">
          <div className="od-card">
            <h3 className="od-card-title">Items ({o.items.length})</h3>
            {o.items.map((i: any) => {
              const elig = getReturnExchangeEligibility(o.status, o.delivered_at, i);
              const reStatus = i.return_exchange_status && i.return_exchange_status !== "none" ? i.return_exchange_status : null;
              const preDeliveryHint = !reStatus ? preDeliveryPolicyHint(o.status, i.policy_snapshot) : null;
              const actionLabel = elig.canReturn && elig.canExchange ? "Return / Exchange" : elig.canReturn ? "Request Return" : "Request Exchange";
              const imgRef = typeof i.image_path === "string" && i.image_path.trim()
                ? (i.image_path.startsWith("product-images/") ? i.image_path : `product-images/${i.image_path}`)
                : null;

              return (
                <div className="od-item" key={i.id}>
                  <div className="od-thumb">
                    {imgRef ? <Img name={imgRef} alt={i.product_name} /> : <span className="od-thumb-ph">RICHCO</span>}
                  </div>
                  <div>
                    <p className="od-item-name">{i.product_name}</p>
                    <p className="od-item-specs">
                      {i.color ? `${i.color} · ` : ""}Size {i.size_label} · Qty {i.quantity}
                      {i.sku ? ` · SKU ${i.sku}` : ""}
                    </p>

                    {reStatus && (
                      <div className="od-re-box">
                        <div className="od-re-top">
                          <span className={`od-pill ${reTone(reStatus)}`} style={{ padding: "3px 9px", fontSize: 10 }}>
                            {RE_STATUS_LABEL[reStatus] ?? reStatus.replace(/_/g, " ")}
                          </span>
                          {i.return_exchange_updated_at && (
                            <span style={{ color: "var(--muted)" }}>Updated {fmtDateTime(i.return_exchange_updated_at)}</span>
                          )}
                        </div>
                        {i.return_exchange_note && (
                          <div style={{ color: "var(--muted)", marginTop: 6 }}>{i.return_exchange_note}</div>
                        )}
                      </div>
                    )}

                    {!reStatus && (elig.canReturn || elig.canExchange) && (
                      <div style={{ marginTop: 10, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                        <button type="button" className="od-re-btn" onClick={() => { setReConfirm(null); setReqItem(i); }}>
                          {actionLabel}
                        </button>
                        {(elig.returnDeadline || elig.exchangeDeadline) && (
                          <span style={{ fontSize: 12, color: "var(--muted)" }}>
                            Eligible until {new Date(Math.max(elig.returnDeadline?.getTime() ?? 0, elig.exchangeDeadline?.getTime() ?? 0)).toLocaleDateString("en-IN", { dateStyle: "medium" })}
                          </span>
                        )}
                      </div>
                    )}

                    {!reStatus && !elig.canReturn && !elig.canExchange && elig.reasonText && (
                      <div style={{ marginTop: 6, fontSize: 12, color: "var(--muted)" }}>{elig.reasonText}</div>
                    )}
                    {preDeliveryHint && (
                      <div style={{ marginTop: 6, fontSize: 12, color: "var(--muted)" }}>{preDeliveryHint}</div>
                    )}
                  </div>
                  <div className="od-item-price-col">
                    <div className="od-item-price">{formatMoney(i.line_total_paise)}</div>
                    {i.quantity > 1 && i.unit_price_paise != null && (
                      <div className="od-item-unit">{formatMoney(i.unit_price_paise)} each</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="od-stack">
            <div className="od-card">
              <h3 className="od-card-title">Payment Summary</h3>
              <div className="od-sum-row muted">
                <span>Method</span>
                <span>{o.payment_method === "cod" ? "Cash on Delivery" : "Online payment"}</span>
              </div>
              <div className="od-sum-row muted">
                <span>Payment status</span>
                <span>{paymentStatusLabel(o.payment_method, o.payment_status)}</span>
              </div>
              <div className="od-sum-sep">
                <div className="od-sum-row">
                  <span>Subtotal</span>
                  <span>{formatMoney(o.subtotal_paise ?? o.total_paise)}</span>
                </div>
                <div className="od-sum-row">
                  <span>Shipping</span>
                  <span>{o.shipping_paise > 0 ? formatMoney(o.shipping_paise) : "Complimentary"}</span>
                </div>
                {typeof o.discount_paise === "number" && o.discount_paise > 0 && (
                  <div className="od-sum-row">
                    <span>Discount</span>
                    <span>−{formatMoney(o.discount_paise)}</span>
                  </div>
                )}
                <div className="od-sum-row od-sum-total">
                  <span>Total</span>
                  <span>{formatMoney(o.total_paise)}</span>
                </div>
              </div>
              {(amountPaid > 0 || outstanding > 0) && (
                <div className="od-sum-sep">
                  <div className="od-sum-row muted">
                    <span>Amount paid</span>
                    <span>{formatMoney(amountPaid)}</span>
                  </div>
                  {outstanding > 0 && (
                    <div className="od-sum-row">
                      <span>{o.payment_method === "cod" ? "Due on delivery" : "Outstanding"}</span>
                      <span><b>{formatMoney(outstanding)}</b></span>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="od-card">
              <h3 className="od-card-title">Delivery Information</h3>
              <p className="od-addr">
                <b>{a.recipient_name}</b><br />
                {a.line1}{a.line2 ? `, ${a.line2}` : ""}<br />
                {a.city}, {a.state} {a.postal_code}<br />
                {a.phone}
              </p>
              {o.customer_note && (
                <p style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--line)", fontSize: 12, color: "var(--muted)" }}>
                  <b>Order note:</b> {o.customer_note}
                </p>
              )}
            </div>
          </div>
        </div>

        {reqItem && (
          <ReturnExchangeModal
            orderId={id}
            item={reqItem}
            eligibility={getReturnExchangeEligibility(o.status, o.delivered_at, reqItem)}
            onClose={() => setReqItem(null)}
            onSubmitted={(reqType) => {
              setReqItem(null);
              setReConfirm(`Your ${reqType} request has been submitted and is pending review.`);
              toast(`${reqType === "return" ? "Return" : "Exchange"} request submitted`);
              load();
            }}
          />
        )}
      </div>
    </>
  );
}
