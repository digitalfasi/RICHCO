"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { money, useApi, when } from "@/components/admin/api";
import { Badge, DataTable, Empty, ErrorBox, Loading, PageHeader, Pagination, useDebounced } from "@/components/admin/ui";

interface O { id: string; order_number: string; email: string | null; status: string; payment_status: string; total_paise: number; refund_required: boolean; created_at: string; shipping_address: { recipient_name?: string; city?: string } }

const STATUS_LABEL: Record<string, string> = {
  pending_payment: "Awaiting payment",
  placed: "COD placed",
  confirmed: "Confirmed (COD)",
  paid: "Awaiting preparation",
  processing: "Being prepared",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

const PAY_LABEL: Record<string, string> = {
  unpaid: "Unpaid",
  paid: "Paid",
  failed: "Failed",
  refunded: "Refunded",
  partially_refunded: "Partially refunded",
};

function Orders() {
  const sp = useSearchParams();
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const [status, setStatus] = useState(sp.get("status") ?? "");
  const [pay, setPay] = useState(sp.get("payment") ?? "");
  const [refund, setRefund] = useState(sp.get("refund") === "1");
  const [paidOnly, setPaidOnly] = useState(sp.get("paid") === "1");
  const [createdFrom, setCreatedFrom] = useState(sp.get("created_from") ?? "");
  const [createdTo, setCreatedTo] = useState(sp.get("created_to") ?? "");
  const [paidFrom, setPaidFrom] = useState(sp.get("paid_from") ?? "");
  const [paidTo, setPaidTo] = useState(sp.get("paid_to") ?? "");
  const [page, setPage] = useState(1);

  const qs = new URLSearchParams({ page: String(page), pageSize: "25" });
  if (dq) qs.set("q", dq);
  if (status) qs.set("status", status);
  if (pay) qs.set("payment", pay);
  if (refund) qs.set("refund_required", "1");
  if (paidOnly) qs.set("paid", "1");
  if (createdFrom) qs.set("created_from", createdFrom);
  if (createdTo) qs.set("created_to", createdTo);
  if (paidFrom) qs.set("paid_from", paidFrom);
  if (paidTo) qs.set("paid_to", paidTo);

  const { data, error, loading, reload } = useApi<{ orders: O[]; total: number }>(`/api/admin/orders?${qs.toString()}`);

  const hasFilters = !!(q || status || pay || refund || paidOnly || createdFrom || createdTo || paidFrom || paidTo);
  function clearFilters() {
    setQ(""); setStatus(""); setPay(""); setRefund(false); setPaidOnly(false);
    setCreatedFrom(""); setCreatedTo(""); setPaidFrom(""); setPaidTo(""); setPage(1);
  }

  return (
    <>
      <PageHeader title="Orders" sub="Track, prepare, ship, and manage customer orders.">
        <Link className="adm-btn sec" href="/admin/emails">Email delivery log</Link>
      </PageHeader>
      <div className="adm-bar">
        <input type="search" aria-label="Search orders" placeholder="Order number or email…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <select aria-label="Filter by order status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">All statuses</option>
          {Object.entries(STATUS_LABEL).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
        </select>
        <select aria-label="Filter by payment" value={pay} onChange={(e) => { setPay(e.target.value); setPage(1); }}>
          <option value="">Any payment</option>
          {Object.entries(PAY_LABEL).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
        </select>
        <label className="adm-chk"><input type="checkbox" checked={refund} onChange={(e) => { setRefund(e.target.checked); setPage(1); }} />Refund due</label>
        <label className="adm-chk"><input type="checkbox" checked={paidOnly} onChange={(e) => { setPaidOnly(e.target.checked); setPage(1); }} />Paid only</label>
        {hasFilters && <button className="adm-btn ghost sm" onClick={clearFilters}>Clear filters</button>}
      </div>
      {(createdFrom || createdTo || paidFrom || paidTo) && (
        <div className="adm-box info">
          {createdFrom || createdTo ? <>Placed (IST): <b>{createdFrom || "…"}</b> to <b>{createdTo || "…"}</b>. </> : null}
          {paidFrom || paidTo ? <>Paid (IST): <b>{paidFrom || "…"}</b> to <b>{paidTo || "…"}</b>.</> : null}
        </div>
      )}
      {loading ? <Loading /> : error ? <ErrorBox message={error} retry={reload} /> : (
        <>
          <DataTable rows={data?.orders ?? []} rowKey={(o) => o.id} empty={<Empty title="No orders found" body="Matching orders will appear here." />}
            cols={[
              { key: "n", head: "Order", cell: (o) => <><Link href={`/admin/orders/${o.id}`} style={{ fontWeight: 700 }}>{o.order_number}</Link> {o.refund_required && <Badge value="failed" label="refund due" />}<div className="adm-hint">{when(o.created_at)}</div></> },
              { key: "c", head: "Customer", cell: (o) => <>{o.shipping_address?.recipient_name ?? "—"}<div className="adm-hint">{o.email}</div></> },
              { key: "s", head: "Status", cell: (o) => <Badge value={o.status} label={STATUS_LABEL[o.status] ?? o.status} /> },
              { key: "p", head: "Payment", cell: (o) => <Badge value={o.payment_status} label={PAY_LABEL[o.payment_status] ?? o.payment_status} /> },
              { key: "t", head: "Total", cls: "num", cell: (o) => money(o.total_paise) },
              { key: "a", head: "", cls: "act", cell: (o) => <Link className="adm-btn sec sm" href={`/admin/orders/${o.id}`}>Open</Link> },
            ]} />
          <Pagination page={page} pageSize={25} total={data?.total ?? 0} onPage={setPage} />
        </>
      )}
    </>
  );
}
export default function OrdersPage() { return <Suspense fallback={<Loading />}><Orders /></Suspense>; }
