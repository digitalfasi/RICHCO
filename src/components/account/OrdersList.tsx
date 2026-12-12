"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { formatMoney } from "@/lib/format";
import { Img } from "../Img";

interface OrderItem {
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
  created_at: string;
  items: OrderItem[];
}

export const STATUS_LABEL: Record<string, string> = {
  pending_payment: "Awaiting payment",
  placed: "Order placed (COD)",
  confirmed: "Confirmed",
  paid: "Paid",
  processing: "Preparing",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

type FilterKey = "all" | "active" | "delivered" | "cancelled";

const ACTIVE_STATUSES = new Set(["pending_payment", "placed", "confirmed", "paid", "processing", "shipped"]);

function statusTone(status: string): "ok" | "bad" | "warn" | "info" {
  if (status === "delivered") return "ok";
  if (status === "cancelled") return "bad";
  if (status === "pending_payment") return "warn";
  return "info";
}

function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return iso;
  return d.toLocaleDateString("en-IN", { dateStyle: "medium" });
}

const ORDERS_CSS = `
.ol-wrap{max-width:960px;margin:0 auto;color:var(--ink,#1b1917)}
.ol-bar{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-bottom:22px;padding-bottom:14px;border-bottom:1px solid var(--line,#d9d5d0)}
.ol-count{font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:var(--muted,#7d756e)}
.ol-filters{display:flex;gap:8px;flex-wrap:wrap}
.ol-tab{min-height:34px;padding:0 14px;border:1px solid var(--line,#d9d5d0);background:var(--white,#fff);color:var(--ink,#1b1917);font-size:11px;letter-spacing:.08em;text-transform:uppercase;transition:background .16s,border-color .16s,color .16s}
.ol-tab:hover{border-color:var(--dark,#171513)}
.ol-tab.on{background:var(--dark,#171513);border-color:var(--dark,#171513);color:#fff}
.ol-list{display:flex;flex-direction:column;gap:18px}
.ol-card{background:var(--white,#fff);border:1px solid var(--line,#d9d5d0);transition:border-color .18s,box-shadow .18s}
.ol-card:hover{border-color:#a59e96;box-shadow:0 10px 28px rgba(23,21,19,.05)}
.ol-card-head{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;padding:16px 22px;background:var(--paper,#faf9f7);border-bottom:1px solid var(--line,#d9d5d0)}
.ol-head-left{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap}
.ol-num{font-family:var(--serif,Georgia,serif);font-size:20px;font-weight:500;color:var(--ink,#1b1917)}
.ol-date{font-size:12px;color:var(--muted,#7d756e)}
.ol-head-right{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.ol-method{font-size:11px;color:var(--muted,#7d756e);letter-spacing:.04em}
.ol-pill{display:inline-flex;align-items:center;padding:4px 11px;font-size:10px;font-weight:700;letter-spacing:.11em;text-transform:uppercase;border:1px solid var(--line,#d9d5d0);background:var(--white,#fff);color:var(--ink,#1b1917)}
.ol-pill.ok{background:#f1f6f1;border-color:#bfd4c0;color:#234e26}
.ol-pill.warn{background:#fbf6ec;border-color:#e4cfa6;color:#7a5200}
.ol-pill.bad{background:#fdf3f2;border-color:#ecc6c3;color:#931f18}
.ol-pill.info{background:#f3f5f8;border-color:#cfd7e3;color:#243b53}
.ol-card-body{display:grid;grid-template-columns:84px 1fr auto;gap:18px;padding:20px 22px;align-items:center}
.ol-thumb{width:84px;height:96px;background:#f4f3f1;border:1px solid var(--line,#d9d5d0);display:grid;place-items:center;overflow:hidden;flex-shrink:0}
.ol-thumb img{width:100%;height:100%;object-fit:contain;padding:8px}
.ol-thumb-ph{font-family:var(--serif,Georgia,serif);font-size:11px;letter-spacing:.14em;color:var(--muted,#7d756e)}
.ol-items{display:flex;flex-direction:column;gap:6px;min-width:0}
.ol-item-main{font-size:15px;font-weight:600;color:var(--ink,#1b1917);margin:0}
.ol-item-meta{font-size:13px;color:var(--muted,#7d756e);margin:0;line-height:1.45}
.ol-item-more{font-size:12px;color:var(--muted,#7d756e);margin:2px 0 0}
.ol-aside{display:flex;flex-direction:column;align-items:flex-end;gap:10px;text-align:right}
.ol-total{font-size:17px;font-weight:700;color:var(--ink,#1b1917)}
.ol-pay-sub{font-size:11px;color:var(--muted,#7d756e);margin-top:2px}
.ol-cta{display:inline-flex;align-items:center;justify-content:center;min-height:38px;padding:0 16px;border:1px solid var(--dark,#171513);background:var(--white,#fff);color:var(--ink,#1b1917);font-size:10px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;transition:background .16s,color .16s}
.ol-cta:hover{background:var(--dark,#171513);color:#fff}
.ol-empty{max-width:560px;margin:16px auto;padding:42px 28px;border:1px solid var(--line,#d9d5d0);background:var(--paper,#faf9f7);text-align:center}
.ol-empty h2{font-family:var(--serif,Georgia,serif);font-size:28px;font-weight:500;margin:0 0 10px}
.ol-empty p{font-size:14px;color:var(--muted,#7d756e);line-height:1.6;margin:0 0 22px}
.ol-btn-pri{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 24px;background:var(--dark,#171513);color:#fff;border:1px solid var(--dark,#171513);font-size:11px;font-weight:600;letter-spacing:.14em;text-transform:uppercase}
.ol-btn-pri:hover{background:#2c2824}
@media(max-width:680px){
  .ol-card-head{padding:14px 16px}
  .ol-card-body{grid-template-columns:68px 1fr;gap:14px;padding:16px;align-items:start}
  .ol-thumb{width:68px;height:80px}
  .ol-aside{grid-column:1 / -1;flex-direction:row;justify-content:space-between;align-items:center;text-align:left;border-top:1px solid #f0ede8;padding-top:12px;margin-top:2px}
}
`;

export function OrdersList({ productImages = {} }: { productImages?: Record<string, string> }) {
  const [orders, setOrders] = useState<O[] | null>(null);
  const [err, setErr] = useState(false);
  const [filter, setFilter] = useState<FilterKey>("all");

  useEffect(() => {
    fetch("/api/account/orders", { credentials: "same-origin", cache: "no-store" })
      .then(async (r) => (r.ok ? setOrders((await r.json()).orders) : setErr(true)))
      .catch(() => setErr(true));
  }, []);

  const counts = useMemo(() => {
    if (!orders) return { all: 0, active: 0, delivered: 0, cancelled: 0 };
    return {
      all: orders.length,
      active: orders.filter((o) => ACTIVE_STATUSES.has(o.status)).length,
      delivered: orders.filter((o) => o.status === "delivered").length,
      cancelled: orders.filter((o) => o.status === "cancelled").length,
    };
  }, [orders]);

  const filtered = useMemo(() => {
    if (!orders) return [];
    if (filter === "active") return orders.filter((o) => ACTIVE_STATUSES.has(o.status));
    if (filter === "delivered") return orders.filter((o) => o.status === "delivered");
    if (filter === "cancelled") return orders.filter((o) => o.status === "cancelled");
    return orders;
  }, [orders, filter]);

  if (err) {
    return (
      <>
        <style>{ORDERS_CSS}</style>
        <div className="ol-empty">
          <h2>We couldn’t load your orders.</h2>
          <p>Please refresh the page to try again.</p>
        </div>
      </>
    );
  }

  if (!orders) {
    return (
      <>
        <style>{ORDERS_CSS}</style>
        <div className="ol-empty" style={{ background: "#fff" }}>
          <p style={{ margin: 0 }}>Loading your orders…</p>
        </div>
      </>
    );
  }

  if (orders.length === 0) {
    return (
      <>
        <style>{ORDERS_CSS}</style>
        <div className="ol-empty">
          <h2>No orders yet.</h2>
          <p>Once you place an order with RICHCO, it will appear here with tracking and delivery updates.</p>
          <Link className="ol-btn-pri" href="/shop/all">Continue Shopping</Link>
        </div>
      </>
    );
  }

  return (
    <>
      <style>{ORDERS_CSS}</style>
      <div className="ol-wrap">
        <div className="ol-bar">
          <div className="ol-count">
            {orders.length} {orders.length === 1 ? "order" : "orders"}
          </div>
          <div className="ol-filters" role="tablist" aria-label="Filter orders">
            {([
              ["all", `All (${counts.all})`],
              ["active", `Active (${counts.active})`],
              ["delivered", `Delivered (${counts.delivered})`],
              ["cancelled", `Cancelled (${counts.cancelled})`],
            ] as [FilterKey, string][]).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={filter === key}
                className={`ol-tab${filter === key ? " on" : ""}`}
                onClick={() => setFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="ol-empty">
            <h2>No orders in this view.</h2>
            <p>There are no orders matching the selected filter.</p>
            <button type="button" className="ol-btn-pri" onClick={() => setFilter("all")}>
              Show All Orders
            </button>
          </div>
        ) : (
          <div className="ol-list">
            {filtered.map((o) => {
              const first = o.items[0];
              const thumb = first ? productImages[first.product_name] : undefined;
              const refundSuffix =
                o.payment_status === "refunded"
                  ? " · Refunded"
                  : o.payment_status === "partially_refunded"
                    ? " · Partly refunded"
                    : "";
              const methodLabel = o.payment_method === "cod" ? "Cash on Delivery" : o.payment_method === "online" ? "Online payment" : null;
              const paySub = o.payment_method === "cod" && o.payment_status === "unpaid" && o.status !== "cancelled"
                ? "Due on delivery"
                : ["paid", "partially_refunded", "refunded"].includes(o.payment_status)
                  ? "Paid"
                  : null;

              return (
                <article key={o.id} className="ol-card" aria-label={`Order ${o.order_number}`}>
                  <div className="ol-card-head">
                    <div className="ol-head-left">
                      <span className="ol-num">{o.order_number}</span>
                      <span className="ol-date">Placed {fmtDate(o.created_at)}</span>
                    </div>
                    <div className="ol-head-right">
                      {methodLabel && <span className="ol-method">{methodLabel}</span>}
                      <span className={`ol-pill ${statusTone(o.status)}`}>
                        {(STATUS_LABEL[o.status] ?? o.status) + refundSuffix}
                      </span>
                    </div>
                  </div>

                  <div className="ol-card-body">
                    <div className="ol-thumb">
                      {thumb ? <Img name={thumb} alt={first.product_name} /> : <span className="ol-thumb-ph">RICHCO</span>}
                    </div>

                    <div className="ol-items">
                      {first ? (
                        <>
                          <p className="ol-item-main">{first.product_name}</p>
                          <p className="ol-item-meta">Size {first.size_label} · Qty {first.quantity}</p>
                          {o.items.length > 1 && (
                            <p className="ol-item-more">
                              + {o.items.length - 1} more {o.items.length - 1 === 1 ? "item" : "items"}:{" "}
                              {o.items.slice(1).map((i) => `${i.product_name} (${i.size_label}) × ${i.quantity}`).join(", ")}
                            </p>
                          )}
                        </>
                      ) : (
                        <p className="ol-item-meta">Order items</p>
                      )}
                    </div>

                    <div className="ol-aside">
                      <div>
                        <div className="ol-total">{formatMoney(o.total_paise)}</div>
                        {paySub && <div className="ol-pay-sub">{paySub}</div>}
                      </div>
                      <Link href={`/account/orders/${o.id}`} className="ol-cta">
                        View Order Details →
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
