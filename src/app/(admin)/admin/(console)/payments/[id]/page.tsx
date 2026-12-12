"use client";
import Link from "next/link";
import { use } from "react";
import { money, useApi, when } from "@/components/admin/api";
import { Badge, ErrorBox, Loading, PageHeader, useRole } from "@/components/admin/ui";

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function PaymentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const role = useRole();
  const { id } = use(params);
  const { data, error, loading, reload } = useApi<{ mode: "test" | "live"; payment: any; refunds: any[] }>(
    role === "admin" ? `/api/admin/payments/${id}` : null,
  );

  if (role !== "admin") {
    return (
      <>
        <PageHeader title="Payment detail" />
        <div className="adm-box bad">Only administrators can view payment transaction details.</div>
      </>
    );
  }
  if (loading) return <><PageHeader title="Payment detail" /><Loading /></>;
  if (error || !data?.payment) return <><PageHeader title="Payment detail" /><ErrorBox message={error ?? "Not found"} retry={reload} /></>;

  const p = data.payment;
  const o = p.order;
  return (
    <>
      <PageHeader title={p.provider_payment_id ?? p.provider_order_id} sub={`Created ${when(p.created_at)} · ${p.currency}`}>
        <Link className="adm-btn sec" href="/admin/payments">← All payments</Link>
        <Link className="adm-btn" href={`/admin/orders/${p.order_id}`}>Open order {o?.order_number}</Link>
      </PageHeader>

      <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
        <Badge value={p.status === "captured" ? "paid" : p.status === "failed" ? "failed" : p.status === "refunded" ? "refunded" : "pending"} label={p.status} />
        <Badge value={data.mode === "live" ? "published" : "draft"} label={data.mode === "live" ? "Live mode" : "Test mode"} />
      </div>

      <div className="adm-split">
        <div className="adm-card">
          <h2>Transaction details</h2>
          <table className="adm-t">
            <tbody>
              <tr><td>Amount</td><td><b>{money(p.amount_paise)}</b> ({p.currency})</td></tr>
              <tr><td>Gateway</td><td>{p.provider}</td></tr>
              <tr><td>Method</td><td>{p.method ?? "Not recorded"}</td></tr>
              <tr><td>Gateway order ID</td><td><code>{p.provider_order_id}</code></td></tr>
              <tr><td>Gateway payment ID</td><td><code>{p.provider_payment_id ?? "—"}</code></td></tr>
              <tr><td>Signature verified</td><td>{p.signature_verified ? "Yes" : "No (server lookup / webhook)"}</td></tr>
              <tr><td>Created</td><td>{when(p.created_at)}</td></tr>
              <tr><td>Last updated</td><td>{when(p.updated_at)}</td></tr>
              {p.error_description && <tr><td>Failure reason</td><td style={{ color: "var(--a-bad)" }}>{p.error_code ? `${p.error_code}: ` : ""}{p.error_description}</td></tr>}
            </tbody>
          </table>
        </div>

        <div className="adm-card">
          <h2>Related order &amp; customer</h2>
          <table className="adm-t">
            <tbody>
              <tr><td>Order number</td><td><Link href={`/admin/orders/${p.order_id}`} style={{ fontWeight: 700 }}>{o?.order_number ?? "—"}</Link></td></tr>
              <tr><td>Customer</td><td>{o?.shipping_address?.recipient_name ?? "—"}</td></tr>
              <tr><td>Email</td><td>{o?.email ?? "—"}</td></tr>
              <tr><td>Order status</td><td><Badge value={o?.status ?? "draft"} /></td></tr>
              <tr><td>Order total</td><td>{o ? money(o.total_paise) : "—"}</td></tr>
              <tr><td>Paid at</td><td>{o?.paid_at ? when(o.paid_at) : "Not paid"}</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="adm-card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <h2 style={{ margin: 0 }}>Refund history</h2>
          <Link className="adm-btn sec sm" href={`/admin/orders/${p.order_id}`}>Manage refunds on order →</Link>
        </div>
        {data.refunds.length === 0 ? (
          <p className="adm-hint" style={{ margin: 0 }}>No refunds recorded for this payment.</p>
        ) : (
          <table className="adm-t">
            <thead><tr><th>Refund ID</th><th>Reason</th><th>Status</th><th className="num">Amount</th><th>Created</th></tr></thead>
            <tbody>
              {data.refunds.map((r) => (
                <tr key={r.id}>
                  <td><code>{r.provider_refund_id}</code></td>
                  <td>{r.reason ?? "—"}</td>
                  <td><Badge value={r.status === "processed" ? "published" : r.status === "failed" ? "failed" : "draft"} label={r.status} /></td>
                  <td className="num"><b>{money(r.amount_paise)}</b></td>
                  <td className="adm-hint">{when(r.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
