"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { adminApi, errMsg, useApi } from "@/components/admin/api";
import { Badge, DataTable, Empty, ErrorBox, Field, Loading, Modal, PageHeader, Pagination, useDebounced, useToast } from "@/components/admin/ui";

interface Item { variant_id: string; quantity: number; reserved: number; low_stock_threshold: number; variant: { id: string; sku: string; size_label: string; is_active: boolean; product: { id: string; name: string; slug: string; status: string } } }

function InventoryInner() {
  const sp = useSearchParams();
  const [q, setQ] = useState(sp.get("q") ?? "");
  const dq = useDebounced(q);
  const [stock, setStock] = useState<"" | "low" | "out">((sp.get("stock") as "" | "low" | "out") ?? (sp.get("low") === "1" ? "low" : ""));
  const [page, setPage] = useState(1);
  useEffect(() => {
    const next = (sp.get("stock") as "" | "low" | "out") ?? (sp.get("low") === "1" ? "low" : "");
    setStock(next);
    setPage(1);
  }, [sp]);
  const qs = new URLSearchParams({ page: String(page), pageSize: "25" });
  if (dq) qs.set("q", dq);
  if (stock) qs.set("stock", stock);
  const { data, error, loading, reload } = useApi<{ items: Item[]; total: number }>(`/api/admin/inventory?${qs.toString()}`);
  const [sel, setSel] = useState<Item | null>(null);
  const [delta, setDelta] = useState("0");
  const [reason, setReason] = useState("");
  const [thr, setThr] = useState("0");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const toast = useToast();

  async function apply() {
    if (!sel) return;
    setBusy(true); setErr(null);
    const d = Math.trunc(Number(delta));
    if (d !== 0) {
      if (!reason.trim()) { setBusy(false); return setErr("Please give a reason for the stock change."); }
      const r = await adminApi("/api/admin/inventory", { json: { variantId: sel.variant_id, delta: d, reason: reason.trim() } });
      if (!r.ok) { setBusy(false); return setErr(r.status === 422 ? "That would take stock below zero or below reserved units." : errMsg(r)); }
    }
    if (Number(thr) !== sel.low_stock_threshold) {
      const r = await adminApi(`/api/admin/inventory/${sel.variant_id}`, { method: "PUT", json: { low_stock_threshold: Math.max(0, Math.trunc(Number(thr))) } });
      if (!r.ok) { setBusy(false); return setErr(errMsg(r)); }
    }
    setBusy(false); setSel(null); toast("Inventory updated"); reload();
  }

  return (
    <>
      <PageHeader title="Inventory" sub="Stock per size option. Every adjustment is logged." />
      <div className="adm-bar">
        <input type="search" aria-label="Search inventory" placeholder="Search product or SKU…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <select aria-label="Filter stock level" value={stock} onChange={(e) => { setStock(e.target.value as "" | "low" | "out"); setPage(1); }}>
          <option value="">All stock levels</option>
          <option value="low">Low stock only</option>
          <option value="out">Out of stock only</option>
        </select>
      </div>
      {loading ? <Loading /> : error ? <ErrorBox message={error} retry={reload} /> : (
        <>
          <DataTable rows={data?.items ?? []} rowKey={(r) => r.variant_id} empty={<Empty title="No inventory rows" body="Try another search or filter." />}
            cols={[
              { key: "p", head: "Product", cell: (r) => <><Link href={`/admin/products/${r.variant.product.id}`} style={{ fontWeight: 600 }}>{r.variant.product.name}</Link> <Badge value={r.variant.product.status} /></> },
              { key: "s", head: "Size", cell: (r) => r.variant.size_label },
              { key: "k", head: "SKU", cell: (r) => <code>{r.variant.sku}</code> },
              { key: "a", head: "Available", cls: "num", cell: (r) => { const a = r.quantity - r.reserved; return <Badge value={a <= 0 ? "archived" : a <= r.low_stock_threshold ? "draft" : "published"} label={String(a)} />; } },
              { key: "q", head: "On hand", cls: "num", cell: (r) => r.quantity },
              { key: "r", head: "Held for unpaid", cls: "num", cell: (r) => r.reserved },
              { key: "t", head: "Alert at", cls: "num", cell: (r) => r.low_stock_threshold },
              { key: "x", head: "", cls: "act", cell: (r) => <button className="adm-btn sec sm" onClick={() => { setSel(r); setDelta("0"); setReason(""); setThr(String(r.low_stock_threshold)); setErr(null); }}>Adjust</button> },
            ]} />
          <Pagination page={page} pageSize={25} total={data?.total ?? 0} onPage={setPage} />
        </>
      )}
      {sel && (
        <Modal title={`Adjust stock — ${sel.variant.product.name} (${sel.variant.size_label})`} onClose={() => setSel(null)}>
          {err && <div className="adm-box bad" role="alert">{err}</div>}
          <p className="adm-hint">On hand {sel.quantity} · held for unpaid orders {sel.reserved} · SKU {sel.variant.sku}</p>
          <Field label="Change (+ add / − remove)" id="dl"><input id="dl" type="number" value={delta} onChange={(e) => setDelta(e.target.value)} /></Field>
          <Field label="Reason" id="rs" hint="e.g. New delivery, Stock count correction"><input id="rs" type="text" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <Field label="Low-stock alert threshold" id="th"><input id="th" type="number" min="0" value={thr} onChange={(e) => setThr(e.target.value)} /></Field>
          <div className="adm-actions"><button className="adm-btn sec" onClick={() => setSel(null)}>Cancel</button><button className="adm-btn" disabled={busy} onClick={apply}>{busy ? "Saving…" : "Apply"}</button></div>
        </Modal>
      )}
    </>
  );
}
export default function Inventory() { return <Suspense fallback={<Loading />}><InventoryInner /></Suspense>; }
