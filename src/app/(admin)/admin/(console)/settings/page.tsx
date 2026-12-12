"use client";
import Link from "next/link";
import { useState } from "react";
import { adminApi, errMsg, fromPaise, toPaise, useApi } from "@/components/admin/api";
import { Badge, ErrorBox, Loading, PageHeader, useConfirm, useRole, useToast } from "@/components/admin/ui";

interface S { key: string; value: unknown; is_public: boolean; status: string; description: string; staff_editable: boolean }
const GROUPS: Record<string, string> = { brand: "Brand", contact: "Contact details", footer: "Footer", product: "Product pages", seo: "SEO", payments: "Payment methods", shipping: "Shipping", tax: "Tax (GST)", returns: "Returns", exchanges: "Exchanges", orders: "Orders", inventory: "Inventory", store: "Store" };
const kindOf = (k: string) => (/_paise$/.test(k) ? "money" : /_percent$/.test(k) ? "percent" : /_(days|hours|minutes)$/.test(k) ? "int" : ["returns.enabled", "exchanges.enabled", "shipping.enabled", "payments.cod_enabled", "payments.online_enabled", "payments.online_provider_ready", "tax.prices_include_tax"].includes(k) ? "bool" : "text");
const show = (s: S) => { const k = kindOf(s.key); return s.value === null || s.value === undefined ? "" : k === "money" ? fromPaise(Number(s.value)) : k === "bool" ? String(s.value) : String(s.value); };

function Row({ s, role, onSaved }: { s: S; role: "admin" | "staff"; onSaved: () => void }) {
  const [v, setV] = useState(show(s)); const [busy, setBusy] = useState(false); const toast = useToast(); const k = kindOf(s.key);
  const locked = role !== "admin" && !s.staff_editable; const changed = v !== show(s);
  async function save() {
    let value: unknown = v;
    if (v.trim() === "") value = null;
    else if (k === "money") { const p = toPaise(v); if (p === null) return toast("Enter a valid amount in rupees.", "bad"); value = p; }
    else if (k === "percent" || k === "int") { const n = Number(v); if (!Number.isFinite(n) || n < 0) return toast("Enter a valid number.", "bad"); value = n; }
    else if (k === "bool") value = v === "true";
    setBusy(true); const r = await adminApi("/api/admin/settings", { method: "PUT", json: { key: s.key, value } }); setBusy(false);
    r.ok ? (toast("Saved"), onSaved()) : toast(errMsg(r), "bad");
  }
  return (
    <div className="adm-li" style={{ display: "grid", gridTemplateColumns: "minmax(180px,1fr) minmax(220px,1.4fr) auto", gap: 12, alignItems: "center" }}>
      <div><b style={{ fontSize: 13 }}>{s.description}</b><div className="adm-hint"><code>{s.key}</code> {s.value === null && <Badge value="unconfirmed" label="not set" />} {locked && <Badge value="archived" label="🔒 admin only" />}</div></div>
      {k === "bool" ? <select aria-label={s.key} value={v} disabled={locked} onChange={(e) => setV(e.target.value)}><option value="">Not decided</option><option value="true">Yes</option><option value="false">No</option></select>
        : k === "text" && (s.key.includes("about") || s.key.includes("description") || s.key.includes("note") || s.key.includes("default")) ? <textarea aria-label={s.key} style={{ minHeight: 60 }} value={v} disabled={locked} onChange={(e) => setV(e.target.value)} />
        : <div style={{ display: "flex", alignItems: "center", gap: 6 }}>{k === "money" && <span>₹</span>}<input aria-label={s.key} type={k === "text" ? "text" : "number"} min="0" step={k === "money" ? "0.01" : "1"} value={v} disabled={locked} onChange={(e) => setV(e.target.value)} placeholder="Not decided" />{k === "percent" && <span>%</span>}</div>}
      <button className="adm-btn sm" disabled={locked || busy || !changed} onClick={save}>{busy ? "…" : "Save"}</button>
    </div>
  );
}

export default function Settings() {
  const { data, error, loading, reload } = useApi<S[]>("/api/admin/settings"); const role = useRole(); const toast = useToast(); const confirm = useConfirm();
  async function archiveDemo() {
    if (!(await confirm({ title: "Archive all demo content?", body: "Every product, collection, article and banner flagged as prototype demo data will be archived and disappear from the storefront. Nothing is deleted — you can re-publish items later.", confirm: "Archive demo data", danger: true }))) return;
    const r = await adminApi("/api/admin/demo-archive", { json: {} }); r.ok ? toast(`Archived: ${Object.entries(r.data).map(([k, n]) => `${n} ${k}`).join(", ")}`) : toast(errMsg(r), "bad");
  }
  const groups = [...new Set((data ?? []).map((s) => s.key.split(".")[0]))];
  return (
    <>
      <PageHeader title="Settings" sub="Business policies and site details. Unset values are never shown to customers.">
        <Link className="adm-btn sec" href="/admin/emails">Email delivery log</Link>
      </PageHeader>
      {role !== "admin" && <div className="adm-box info">You can edit contact, footer, brand, SEO and product-page text. Shipping, tax, returns and other policies are restricted to administrators.</div>}
      {loading ? <Loading /> : error ? <ErrorBox message={error} retry={reload} /> : groups.map((g) => (
        <div className="adm-card" key={g}><h2>{GROUPS[g] ?? g}</h2>{(data ?? []).filter((s) => s.key.startsWith(g + ".")).map((s) => <Row key={s.key + String(s.value)} s={s} role={role} onSaved={reload} />)}</div>))}
      {role === "admin" && (
        <div className="adm-card"><h2>Demo data</h2><p className="adm-hint" style={{ marginBottom: 10 }}>The initial catalogue and content came from the design prototype. When your real products and content are ready, archive the demo items in one step.</p>
          <button className="adm-btn bad" onClick={archiveDemo}>Archive all demo content…</button></div>)}
    </>
  );
}