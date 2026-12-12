"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatMoney } from "@/lib/format";

interface OrderItemSummary {
  product_name: string;
  size_label: string;
  quantity: number;
}

interface O {
  id: string;
  order_number: string;
  status: string;
  payment_status: string;
  payment_method?: string;
  total_paise: number;
  created_at?: string;
  items?: OrderItemSummary[];
}

function fmtDate(iso?: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return null;
  return d.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

const SUCCESS_CSS = `
.cs-wrap{max-width:980px;margin:0 auto;color:var(--ink,#1b1917)}
.cs-hero{background:var(--paper,#faf9f7);border:1px solid var(--line,#d9d5d0);padding:34px 36px;display:flex;align-items:flex-start;gap:20px;margin-bottom:22px}
.cs-seal{width:46px;height:46px;border-radius:50%;border:1px solid var(--dark,#171513);background:var(--dark,#171513);color:#fff;display:grid;place-items:center;font-size:18px;flex-shrink:0;margin-top:2px}
.cs-seal.pending{background:var(--white,#fff);color:var(--dark,#171513)}
.cs-kicker{font-size:10px;letter-spacing:.18em;text-transform:uppercase;color:var(--muted,#7d756e);margin-bottom:6px}
.cs-title{font-family:var(--serif,Georgia,serif);font-size:32px;font-weight:500;line-height:1.15;margin:0;color:var(--ink,#1b1917)}
.cs-lead{margin:10px 0 0;font-size:14px;line-height:1.65;color:var(--muted,#7d756e);max-width:620px}
.cs-grid{display:grid;grid-template-columns:1.15fr .85fr;gap:22px;align-items:start}
.cs-card{background:var(--white,#fff);border:1px solid var(--line,#d9d5d0);padding:26px 28px}
.cs-card-title{font-family:var(--serif,Georgia,serif);font-size:21px;font-weight:500;margin:0 0 18px;color:var(--ink,#1b1917)}
.cs-ref-box{background:var(--paper,#faf9f7);border:1px solid var(--line,#d9d5d0);padding:16px 18px;display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap;margin-bottom:18px}
.cs-ref-label{font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:var(--muted,#7d756e);display:block;margin-bottom:4px}
.cs-ref-num{font-family:var(--serif,Georgia,serif);font-size:24px;font-weight:500;color:var(--ink,#1b1917);letter-spacing:.01em}
.cs-pill{display:inline-flex;align-items:center;padding:5px 12px;font-size:10px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;border:1px solid var(--line,#d9d5d0);background:var(--white,#fff)}
.cs-pill.ok{background:#f1f6f1;border-color:#bfd4c0;color:#234e26}
.cs-pill.warn{background:#fbf6ec;border-color:#e4cfa6;color:#7a5200}
.cs-rows{border-top:1px solid var(--line,#d9d5d0);padding-top:12px}
.cs-row{display:flex;justify-content:space-between;gap:12px;font-size:13px;padding:7px 0}
.cs-row.muted{color:var(--muted,#7d756e)}
.cs-row.total{border-top:1px solid var(--line,#d9d5d0);margin-top:6px;padding-top:12px;font-size:16px;font-weight:700}
.cs-pay-note{margin-top:14px;padding:12px 14px;border:1px solid var(--line,#d9d5d0);background:var(--paper,#faf9f7);font-size:13px;line-height:1.55;color:var(--ink,#1b1917)}
.cs-items{margin-top:18px;border-top:1px solid var(--line,#d9d5d0);padding-top:16px}
.cs-items-head{font-size:10px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--muted,#7d756e);margin-bottom:10px}
.cs-item{display:flex;justify-content:space-between;gap:12px;font-size:13px;padding:6px 0;border-bottom:1px solid #f0ede8}
.cs-item:last-child{border-bottom:0;padding-bottom:0}
.cs-steps{display:flex;flex-direction:column;gap:16px}
.cs-step{display:flex;gap:14px;align-items:flex-start}
.cs-step-no{width:28px;height:28px;border:1px solid var(--line,#d9d5d0);background:var(--paper,#faf9f7);display:grid;place-items:center;font-size:10px;font-weight:700;letter-spacing:.08em;color:var(--ink,#1b1917);flex-shrink:0;margin-top:1px}
.cs-step b{display:block;font-size:13px;font-weight:600;color:var(--ink,#1b1917)}
.cs-step span{display:block;font-size:12px;line-height:1.55;color:var(--muted,#7d756e);margin-top:3px}
.cs-actions{display:flex;gap:12px;margin-top:24px;flex-wrap:wrap}
.cs-btn{display:inline-flex;align-items:center;justify-content:center;min-height:46px;padding:0 24px;font-size:11px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;border:1px solid transparent;transition:background .16s,border-color .16s}
.cs-btn-pri{background:var(--dark,#171513);color:#fff;border-color:var(--dark,#171513)}
.cs-btn-pri:hover{background:#2c2824}
.cs-btn-sec{background:var(--white,#fff);color:var(--ink,#1b1917);border-color:var(--dark,#171513)}
.cs-btn-sec:hover{background:#f5f0e8}
@media(max-width:860px){
  .cs-grid{grid-template-columns:1fr}
}
@media(max-width:560px){
  .cs-hero{padding:24px 18px;flex-direction:column;gap:14px}
  .cs-title{font-size:26px}
  .cs-card{padding:20px 18px}
  .cs-actions{flex-direction:column;align-items:stretch}
  .cs-btn{width:100%}
}
`;

/** The browser callback is only a hint: this page shows what OUR database says, polling briefly while the webhook/verification settles. */
export function OrderStatusPoller({ orderNumber }: { orderNumber: string }) {
  const [o, setO] = useState<O | null>(null);
  const [tries, setTries] = useState(0);
  const [err, setErr] = useState(false);

  useEffect(() => {
    let stop = false;
    const tick = async (n: number) => {
      try {
        const r = await fetch("/api/account/orders", { credentials: "same-origin", cache: "no-store" });
        if (r.status === 401) return setErr(true);
        const found: O | undefined = (await r.json()).orders?.find((x: O) => x.order_number === orderNumber);
        if (stop) return;
        if (found) setO(found);
        setTries(n);
        const isCodPlaced = found?.payment_method === "cod" && ["placed", "confirmed", "processing", "shipped", "delivered"].includes(found.status);
        if (!isCodPlaced && (!found || found.payment_status === "unpaid" || found.payment_status === "failed") && n < 12) {
          setTimeout(() => tick(n + 1), 2000);
        }
      } catch {
        if (!stop) setErr(true);
      }
    };
    void tick(0);
    return () => {
      stop = true;
    };
  }, [orderNumber]);

  if (err) {
    return (
      <>
        <style>{SUCCESS_CSS}</style>
        <div className="cs-wrap">
          <div className="cs-card" style={{ maxWidth: 560, margin: "0 auto", textAlign: "center" }}>
            <h2 className="cs-card-title">Please sign in to view your order</h2>
            <p className="cs-lead" style={{ margin: "0 auto 18px" }}>Sign in to your RICHCO account to view your order status and details.</p>
            <Link className="cs-btn cs-btn-pri" href="/account">Sign in</Link>
          </div>
        </div>
      </>
    );
  }

  const paid = !!(o && ["paid", "partially_refunded", "refunded"].includes(o.payment_status));
  const codPlaced = !!(o && o.payment_method === "cod" && o.status !== "cancelled");
  const confirmed = codPlaced || paid;
  const orderHref = o?.id ? `/account/orders/${o.id}` : "/account/orders";

  const heroTitle = !o
    ? "Locating your order…"
    : confirmed
      ? "Thank you. Your order is confirmed."
      : tries < 12
        ? "Confirming your payment…"
        : "We’re still confirming your payment";

  const heroLead = !o
    ? "Please wait a moment while we retrieve your order confirmation from our server."
    : codPlaced
      ? "We’ve received your Cash on Delivery order. Every pair is inspected and prepared with care before dispatch."
      : paid
        ? "Your payment has been confirmed and your order is now with our studio team for preparation."
        : tries < 12
          ? "We’re verifying your payment with our payment provider. This usually takes just a few seconds."
          : "If money left your account, our server will confirm your order automatically. You can check your order page shortly.";

  const paymentLabel = o?.payment_method === "cod" ? "Cash on Delivery" : "Online payment";
  const paymentStatusText = !o
    ? "Checking"
    : o.payment_method === "cod" && o.payment_status === "unpaid"
      ? "Due on delivery"
      : paid
        ? "Paid"
        : tries < 12
          ? "Confirming"
          : "Pending verification";

  return (
    <>
      <style>{SUCCESS_CSS}</style>
      <div className="cs-wrap" role="status">
        <div className="cs-hero">
          <div className={`cs-seal${confirmed ? "" : " pending"}`} aria-hidden="true">
            {confirmed ? "✓" : "…"}
          </div>
          <div>
            <div className="cs-kicker">{confirmed ? "Order Confirmed" : "Order Status"}</div>
            <h2 className="cs-title">{heroTitle}</h2>
            <p className="cs-lead">{heroLead}</p>
          </div>
        </div>

        <div className="cs-grid">
          <div className="cs-card">
            <h3 className="cs-card-title">Order Summary</h3>
            <div className="cs-ref-box">
              <div>
                <span className="cs-ref-label">Order number</span>
                <span className="cs-ref-num">{o?.order_number ?? (orderNumber || "—")}</span>
              </div>
              <span className={`cs-pill ${confirmed ? "ok" : "warn"}`}>
                {codPlaced ? "Order placed (COD)" : paid ? "Confirmed" : "Pending"}
              </span>
            </div>

            {o && (
              <>
                <div className="cs-rows">
                  {fmtDate(o.created_at) && (
                    <div className="cs-row muted">
                      <span>Order date</span>
                      <span>{fmtDate(o.created_at)}</span>
                    </div>
                  )}
                  <div className="cs-row muted">
                    <span>Payment method</span>
                    <span>{paymentLabel}</span>
                  </div>
                  <div className="cs-row muted">
                    <span>Payment status</span>
                    <span>{paymentStatusText}</span>
                  </div>
                  <div className="cs-row total">
                    <span>{codPlaced && o.payment_status === "unpaid" ? "Amount due on delivery" : "Order total"}</span>
                    <span>{formatMoney(o.total_paise)}</span>
                  </div>
                </div>

                {codPlaced && o.payment_status === "unpaid" && (
                  <div className="cs-pay-note">
                    <b>Pay on delivery:</b> Please keep <b>{formatMoney(o.total_paise)}</b> ready in cash when your order arrives.
                  </div>
                )}

                {paid && (
                  <div className="cs-pay-note">
                    <b>Payment received:</b> {formatMoney(o.total_paise)} confirmed via online payment.
                  </div>
                )}

                {o.items && o.items.length > 0 && (
                  <div className="cs-items">
                    <div className="cs-items-head">Purchased items ({o.items.length})</div>
                    {o.items.map((it, idx) => (
                      <div className="cs-item" key={`${it.product_name}-${it.size_label}-${idx}`}>
                        <span>{it.product_name} · Size {it.size_label}</span>
                        <span style={{ color: "var(--muted)" }}>Qty {it.quantity}</span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          <div className="cs-card">
            <h3 className="cs-card-title">What Happens Next</h3>
            <div className="cs-steps">
              <div className="cs-step">
                <span className="cs-step-no">01</span>
                <div>
                  <b>{confirmed ? "Order confirmed" : "Payment verification"}</b>
                  <span>
                    {confirmed
                      ? "Your order is recorded under your RICHCO account and queued for fulfilment."
                      : "Once payment verification completes, your order moves into preparation."}
                  </span>
                </div>
              </div>
              <div className="cs-step">
                <span className="cs-step-no">02</span>
                <div>
                  <b>Preparing your order</b>
                  <span>Our team inspects each pair, packs it in RICHCO presentation boxing, and prepares it for dispatch.</span>
                </div>
              </div>
              <div className="cs-step">
                <span className="cs-step-no">03</span>
                <div>
                  <b>Shipping &amp; delivery</b>
                  <span>Once dispatched, courier and tracking details will appear directly on your order page.</span>
                </div>
              </div>
            </div>

            <div className="cs-actions">
              <Link className="cs-btn cs-btn-pri" href={orderHref}>
                Track Your Order
              </Link>
              <Link className="cs-btn cs-btn-sec" href="/shop/all">
                Continue Shopping
              </Link>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
