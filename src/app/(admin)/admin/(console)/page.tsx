"use client";
import Link from "next/link";
import { useState } from "react";
import { money, useApi, when } from "@/components/admin/api";
import { Badge, ErrorBox, Loading, PageHeader } from "@/components/admin/ui";

type PeriodKey = "today" | "yesterday" | "7d" | "30d" | "month";

function istRange(p: PeriodKey): { from: string; to: string } {
  const fmt = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  const now = new Date();
  const todayStr = fmt(now);
  const [y, m, d] = todayStr.split("-").map(Number);
  const base = new Date(Date.UTC(y, m - 1, d));
  const shift = (days: number) => { const x = new Date(base); x.setUTCDate(x.getUTCDate() + days); return x.toISOString().slice(0, 10); };
  if (p === "today") return { from: todayStr, to: todayStr };
  if (p === "yesterday") { const ys = shift(-1); return { from: ys, to: ys }; }
  if (p === "7d") return { from: shift(-6), to: todayStr };
  if (p === "month") return { from: `${todayStr.slice(0, 7)}-01`, to: todayStr };
  return { from: shift(-29), to: todayStr };
}

const TABLE_LABEL: Record<string, string> = {
  products: "Product",
  product_variants: "Size option",
  product_images: "Product image",
  inventory: "Inventory",
  collections: "Collection",
  pages: "Page",
  journal_articles: "Journal article",
  banners: "Announcement bar",
  navigation_items: "Menu link",
  orders: "Order",
  settings: "Settings",
};

interface Overview {
  period: { from: string; to: string };
  orders: {
    new_orders: number;
    awaiting_payment: number;
    awaiting_prep: number;
    being_prepared: number;
    shipped: number;
    refund_required: number;
    paid_orders: number;
    collected_paise: number;
    refunded_paise: number;
    net_sales_paise: number;
    aov_paise: number;
    aov_count: number;
  };
  products: { published: number; draft: number; archived: number; demo: number };
  inventory: {
    low_stock_count: number;
    out_of_stock_count: number;
    alerts: { product_id: string; name: string; slug: string; sku: string; size_label: string; available: number; low_stock_threshold: number }[];
  };
  trend: { day: string; paid_orders: number; net_sales_paise: number }[];
}

export default function Dashboard() {
  const [period, setPeriod] = useState<PeriodKey>("30d");
  const range = istRange(period);
  const { data, error, loading, reload } = useApi<{ role: "admin" | "staff"; overview: Overview; recent: { id: number; created_at: string; action: string; table_name: string }[] }>(
    `/api/admin/dashboard?from=${range.from}&to=${range.to}`,
  );

  if (loading) return <><PageHeader title="Dashboard" /><Loading /></>;
  if (error || !data?.overview) return <><PageHeader title="Dashboard" /><ErrorBox message={error ?? "Could not load dashboard"} retry={reload} /></>;

  const o = data.overview;
  const maxSale = Math.max(1, ...o.trend.map((t) => Math.max(0, t.net_sales_paise)));

  return (
    <>
      <PageHeader title="Dashboard" sub="What is happening in your store and what needs attention.">
        <select aria-label="Reporting period" value={period} onChange={(e) => setPeriod(e.target.value as PeriodKey)} style={{ width: "auto" }}>
          <option value="today">Today (IST)</option>
          <option value="yesterday">Yesterday (IST)</option>
          <option value="7d">Last 7 days</option>
          <option value="30d">Last 30 days</option>
          <option value="month">This month</option>
        </select>
        <Link className="adm-btn sec" href="/admin/homepage">Manage banners</Link>
        <Link className="adm-btn" href="/admin/products/new">+ Add product</Link>
      </PageHeader>

      <div className="adm-stats adm-stats-5">
        <Link href={`/admin/orders?created_from=${o.period.from}&created_to=${o.period.to}`} className="adm-stat">
          <span>New orders</span><b>{o.orders.new_orders}</b><small>Placed in period →</small>
        </Link>
        <Link href="/admin/orders?status=pending_payment" className="adm-stat">
          <span>Awaiting payment</span><b>{o.orders.awaiting_payment}</b><small>View pending →</small>
        </Link>
        <Link href="/admin/orders?status=paid" className="adm-stat">
          <span>Awaiting preparation</span><b>{o.orders.awaiting_prep}</b><small>Paid · not started →</small>
        </Link>
        <Link href="/admin/orders?status=processing" className="adm-stat">
          <span>Being prepared</span><b>{o.orders.being_prepared}</b><small>Currently packing →</small>
        </Link>
        <Link href="/admin/orders?status=shipped" className="adm-stat">
          <span>Shipped</span><b>{o.orders.shipped}</b><small>In transit →</small>
        </Link>
      </div>

      <div className={`adm-stats ${data.role === "admin" ? "adm-stats-6" : "adm-stats-5"}`}>
        <Link href={`/admin/orders?paid_from=${o.period.from}&paid_to=${o.period.to}`} className="adm-stat">
          <span>Net sales (cash basis)</span>
          <b>{money(o.orders.net_sales_paise)}</b>
          <span>Collected {money(o.orders.collected_paise)} − Refunded {money(o.orders.refunded_paise)}</span>
        </Link>
        <Link href={`/admin/orders?created_from=${o.period.from}&created_to=${o.period.to}&paid=1`} className="adm-stat">
          <span>Average order value</span>
          <b>{money(o.orders.aov_paise)}</b>
          <span>Across {o.orders.aov_count} paid order(s)</span>
        </Link>
        <Link href="/admin/products?status=published" className="adm-stat">
          <span>Published products</span>
          <b>{o.products.published}</b>
          <span>{o.products.draft} draft(s)</span>
        </Link>
        <Link href="/admin/inventory?stock=low" className="adm-stat">
          <span>Low-stock sizes</span>
          <b>{o.inventory.low_stock_count}</b>
          <small>Review stock →</small>
        </Link>
        <Link href="/admin/inventory?stock=out" className="adm-stat">
          <span>Out-of-stock sizes</span>
          <b>{o.inventory.out_of_stock_count}</b>
          <small>Restock →</small>
        </Link>
        {data.role === "admin" && (
          <Link href="/admin/orders?refund=1" className="adm-stat">
            <span>Refunds to issue</span>
            <b>{o.orders.refund_required}</b>
            <small>Review refunds →</small>
          </Link>
        )}
      </div>

      {o.products.demo > 0 && (
        <div className="adm-box info">
          {o.products.demo} products are <b>demo data</b> from the prototype. Replace them with real products, then archive demo items{data.role === "admin" ? " in Settings" : ""}.
        </div>
      )}

      <div className={data.role === "admin" ? "adm-editor-grid" : undefined}>
        <div>
          <div className="adm-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, marginBottom: 12 }}>
              <h2 style={{ margin: 0 }}>Sales overview</h2>
              <span className="adm-hint">{o.orders.paid_orders} paid order(s) · {o.period.from} to {o.period.to}</span>
            </div>
            <div style={{ display: "flex", alignItems: "flex-end", gap: 4, height: 96, padding: "8px 4px 0", borderBottom: "1px solid var(--a-line)" }}>
              {o.trend.map((t) => {
                const h = Math.max(3, Math.round((Math.max(0, t.net_sales_paise) / maxSale) * 80));
                return (
                  <div key={t.day} title={`${t.day}: ${money(t.net_sales_paise)} (${t.paid_orders} paid)`}
                    style={{ flex: 1, height: h, background: t.net_sales_paise > 0 ? "var(--a-gold)" : "#ede8df", borderRadius: "3px 3px 0 0" }} />
                );
              })}
            </div>
          </div>

          <div className="adm-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <h2 style={{ margin: 0 }}>Stock alerts</h2>
              <Link href="/admin/inventory" className="adm-btn sec sm">Manage inventory</Link>
            </div>
            {o.inventory.alerts.length === 0 ? (
              <p style={{ color: "var(--a-muted)", margin: 0 }}>All published sizes are above their low-stock alert threshold.</p>
            ) : (
              <table className="adm-t">
                <tbody>
                  {o.inventory.alerts.map((x) => (
                    <tr key={x.sku}>
                      <td>
                        <Link href={`/admin/products/${x.product_id}`} style={{ fontWeight: 600 }}>{x.name}</Link>
                        <span className="adm-hint"> · Size {x.size_label}</span>
                      </td>
                      <td className="num">
                        <Badge value={x.available <= 0 ? "archived" : "draft"} label={x.available <= 0 ? "Sold out" : `${x.available} left`} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {data.role === "admin" && (
          <div>
            <div className="adm-card">
              <h2>Recent activity</h2>
              {data.recent.length === 0 ? (
                <p style={{ color: "var(--a-muted)", margin: 0 }}>No activity recorded yet.</p>
              ) : (
                <table className="adm-t">
                  <tbody>
                    {data.recent.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <span style={{ textTransform: "capitalize" }}>{r.action.toLowerCase()}</span>{" "}
                          <span className="adm-hint">{TABLE_LABEL[r.table_name] ?? r.table_name.replace(/_/g, " ")}</span>
                        </td>
                        <td className="num adm-hint">{when(r.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <p style={{ marginTop: 12, marginBottom: 0 }}><Link href="/admin/audit" className="adm-btn sec sm">Open activity log</Link></p>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
