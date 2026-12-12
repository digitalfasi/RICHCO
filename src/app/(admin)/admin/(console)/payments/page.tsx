"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { money, useApi, when } from "@/components/admin/api";
import { Badge, DataTable, Empty, ErrorBox, Loading, PageHeader, Pagination, Tabs, useDebounced, useRole } from "@/components/admin/ui";

/* eslint-disable @typescript-eslint/no-explicit-any */
interface Kpis {
  successful_count: number;
  successful_paise: number;
  pending_count: number;
  pending_paise: number;
  failed_count: number;
  failed_paise: number;
  refunded_count: number;
  refunded_paise: number;
  refunds_pending_count: number;
  refunds_pending_paise: number;
}

const PAY_STATE_LABEL: Record<string, string> = {
  created: "Pending (created)",
  authorized: "Pending (authorized)",
  captured: "Captured",
  failed: "Failed",
  refunded: "Refunded",
};

const REFUND_STATE_LABEL: Record<string, string> = {
  pending: "Pending",
  processed: "Processed",
  failed: "Failed",
};

function PaymentsInner() {
  const role = useRole();
  const sp = useSearchParams();
  const [tab, setTab] = useState<"transactions" | "refunds">((sp.get("tab") as "transactions" | "refunds") ?? "transactions");
  const [status, setStatus] = useState(sp.get("status") ?? "");
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sort, setSort] = useState<"newest" | "oldest" | "amount_desc" | "amount_asc">("newest");
  const [page, setPage] = useState(1);

  const qs = new URLSearchParams({ tab, sort, page: String(page), pageSize: "25" });
  if (status) qs.set("status", status);
  if (dq) qs.set("q", dq);
  if (from) qs.set("from", from);
  if (to) qs.set("to", to);

  const { data, error, loading, reload } = useApi<{ mode: "test" | "live"; kpis: Kpis; items: any[]; total: number }>(
    role === "admin" ? `/api/admin/payments?${qs.toString()}` : null,
  );

  if (role !== "admin") {
    return (
      <>
        <PageHeader title="Payments" />
        <div className="adm-box bad">Only administrators can view payment transactions and refunds.</div>
      </>
    );
  }

  const k = data?.kpis;
  const hasFilters = !!(status || q || from || to || sort !== "newest");

  return (
    <>
      <PageHeader title="Payments" sub="Operational payment activity, gateway status, and refund records.">
        {data && <Badge value={data.mode === "live" ? "published" : "draft"} label={data.mode === "live" ? "Razorpay · Live" : "Razorpay · Test Mode"} />}
      </PageHeader>

      {data?.mode === "test" && (
        <div className="adm-box info">
          Payments are currently running in <b>Razorpay Test Mode</b>. Only real persisted payment and refund records from your database are shown here.
        </div>
      )}

      {k && (
        <div className="adm-stats">
          <button type="button" className="adm-stat" style={{ textAlign: "left", cursor: "pointer" }} onClick={() => { setTab("transactions"); setStatus("successful"); setPage(1); }}>
            <span>Successful payments</span>
            <b>{money(k.successful_paise)}</b>
            <span>{k.successful_count} captured transaction(s)</span>
          </button>
          <button type="button" className="adm-stat" style={{ textAlign: "left", cursor: "pointer" }} onClick={() => { setTab("transactions"); setStatus("pending"); setPage(1); }}>
            <span>Pending payments</span>
            <b>{k.pending_count}</b>
            <span>{money(k.pending_paise)} awaiting confirmation</span>
          </button>
          <button type="button" className="adm-stat" style={{ textAlign: "left", cursor: "pointer" }} onClick={() => { setTab("transactions"); setStatus("failed"); setPage(1); }}>
            <span>Failed payments</span>
            <b>{k.failed_count}</b>
            <span>{money(k.failed_paise)} failed attempts</span>
          </button>
          <button type="button" className="adm-stat" style={{ textAlign: "left", cursor: "pointer" }} onClick={() => { setTab("refunds"); setStatus("processed"); setPage(1); }}>
            <span>Refunds processed</span>
            <b>{money(k.refunded_paise)}</b>
            <span>{k.refunded_count} completed refund(s)</span>
          </button>
          <button type="button" className="adm-stat" style={{ textAlign: "left", cursor: "pointer" }} onClick={() => { setTab("refunds"); setStatus("pending_or_failed"); setPage(1); }}>
            <span>Refunds awaiting / failed</span>
            <b>{k.refunds_pending_count}</b>
            <span>{money(k.refunds_pending_paise)} pending or retry</span>
          </button>
        </div>
      )}

      <Tabs
        tabs={[["transactions", "Transactions"], ["refunds", "Refunds"]]}
        value={tab}
        onChange={(next) => { setTab(next as "transactions" | "refunds"); setStatus(""); setPage(1); }}
      />

      <div className="adm-bar">
        <input type="search" aria-label="Search payments" placeholder="Order #, email, or reference ID…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <select aria-label="Filter status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">All statuses</option>
          {tab === "transactions" ? (
            <>
              <option value="successful">Successful (captured)</option>
              <option value="pending">Pending (created / authorized)</option>
              <option value="captured">Captured</option>
              <option value="created">Created</option>
              <option value="authorized">Authorized</option>
              <option value="failed">Failed</option>
            </>
          ) : (
            <>
              <option value="processed">Processed</option>
              <option value="pending">Pending</option>
              <option value="failed">Failed</option>
              <option value="pending_or_failed">Pending or failed</option>
            </>
          )}
        </select>
        <input type="date" aria-label="From date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} />
        <input type="date" aria-label="To date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} />
        <select aria-label="Sort payments" value={sort} onChange={(e) => { setSort(e.target.value as typeof sort); setPage(1); }}>
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="amount_desc">Highest amount</option>
          <option value="amount_asc">Lowest amount</option>
        </select>
        {hasFilters && (
          <button className="adm-btn ghost sm" onClick={() => { setStatus(""); setQ(""); setFrom(""); setTo(""); setSort("newest"); setPage(1); }}>Clear filters</button>
        )}
      </div>

      {loading ? <Loading /> : error ? <ErrorBox message={error} retry={reload} /> : tab === "transactions" ? (
        <>
          <DataTable
            rows={data?.items ?? []}
            rowKey={(r) => r.id}
            empty={<Empty title="No payment transactions yet" body="Persisted payment transactions from checkout will appear here." />}
            cols={[
              {
                key: "ref",
                head: "Reference",
                cell: (r) => (
                  <>
                    <Link href={`/admin/payments/${r.id}`} style={{ fontWeight: 700 }}>{r.provider_payment_id ?? r.provider_order_id}</Link>
                    <div className="adm-hint">{when(r.created_at)}</div>
                  </>
                ),
              },
              {
                key: "ord",
                head: "Order",
                cell: (r) => <Link href={`/admin/orders/${r.order_id}`} style={{ fontWeight: 600 }}>{r.order?.order_number ?? "—"}</Link>,
              },
              {
                key: "cust",
                head: "Customer",
                cell: (r) => (
                  <>
                    {r.order?.shipping_address?.recipient_name ?? "—"}
                    <div className="adm-hint">{r.order?.email ?? "—"}</div>
                  </>
                ),
              },
              { key: "gw", head: "Gateway / Method", cell: (r) => <>{r.provider}{r.method ? ` · ${r.method}` : ""}</> },
              { key: "st", head: "Status", cell: (r) => <Badge value={r.status === "captured" ? "paid" : r.status === "failed" ? "failed" : r.status === "refunded" ? "refunded" : "pending"} label={PAY_STATE_LABEL[r.status] ?? r.status} /> },
              { key: "amt", head: "Amount", cls: "num", cell: (r) => <b>{money(r.amount_paise)}</b> },
              { key: "act", head: "", cls: "act", cell: (r) => <Link className="adm-btn sec sm" href={`/admin/payments/${r.id}`}>View</Link> },
            ]}
          />
          <Pagination page={page} pageSize={25} total={data?.total ?? 0} onPage={setPage} />
        </>
      ) : (
        <>
          <DataTable
            rows={data?.items ?? []}
            rowKey={(r) => r.id}
            empty={<Empty title="No refunds recorded yet" body="Refunds issued on orders will appear here." />}
            cols={[
              { key: "ref", head: "Refund reference", cell: (r) => <><b>{r.provider_refund_id}</b><div className="adm-hint">{when(r.created_at)}</div></> },
              { key: "ord", head: "Order", cell: (r) => <Link href={`/admin/orders/${r.order_id}`} style={{ fontWeight: 600 }}>{r.order?.order_number ?? "—"}</Link> },
              { key: "cust", head: "Customer", cell: (r) => <>{r.order?.shipping_address?.recipient_name ?? "—"}<div className="adm-hint">{r.order?.email ?? "—"}</div></> },
              { key: "rsn", head: "Reason", cell: (r) => <span className="adm-hint">{r.reason ?? "—"}</span> },
              { key: "st", head: "Status", cell: (r) => <Badge value={r.status === "processed" ? "published" : r.status === "failed" ? "failed" : "draft"} label={REFUND_STATE_LABEL[r.status] ?? r.status} /> },
              { key: "amt", head: "Amount", cls: "num", cell: (r) => <b>{money(r.amount_paise)}</b> },
              { key: "act", head: "", cls: "act", cell: (r) => <Link className="adm-btn sec sm" href={`/admin/payments/${r.payment_id}`}>Payment</Link> },
            ]}
          />
          <Pagination page={page} pageSize={25} total={data?.total ?? 0} onPage={setPage} />
        </>
      )}
    </>
  );
}

export default function PaymentsPage() {
  return <Suspense fallback={<Loading />}><PaymentsInner /></Suspense>;
}
