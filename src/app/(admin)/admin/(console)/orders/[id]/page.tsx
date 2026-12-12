"use client";
import Link from "next/link";
import { use, useState } from "react";
import { imageUrl } from "@/lib/assets";
import { adminApi, errMsg, money, useApi, when } from "@/components/admin/api";
import { Badge, ErrorBox, Field, Loading, Modal, PageHeader, useToast, useRole } from "@/components/admin/ui";

/* eslint-disable @typescript-eslint/no-explicit-any */
const NEXT: Record<string, string[]> = {
  placed: ["confirmed", "processing", "shipped"],
  confirmed: ["processing", "shipped"],
  paid: ["processing", "shipped"],
  processing: ["shipped"],
  shipped: ["delivered"],
};

const NEXT_RETURN_EXCHANGE: Record<string, string[]> = {
  none: ["return_requested", "exchange_requested"],
  return_requested: ["return_approved", "return_rejected"],
  return_approved: ["return_in_progress", "return_rejected"],
  return_in_progress: ["returned"],
  returned: ["refund_pending", "refund_processed"],
  refund_pending: ["refund_processed"],
  exchange_requested: ["exchange_approved", "exchange_rejected"],
  exchange_approved: ["exchange_in_progress", "exchange_rejected"],
  exchange_in_progress: ["exchange_completed"],
};

function reBadgeTone(status: string): string {
  if (status.endsWith("_requested")) return "pending";
  if (status.endsWith("_rejected")) return "failed";
  if (["returned", "refund_processed", "exchange_completed"].includes(status)) return "delivered";
  return "info";
}

function allowedReturnExchangeOptions(item: any, isAdmin: boolean): string[] {
  const cur = item.return_exchange_status && item.return_exchange_status !== "none" ? item.return_exchange_status : "none";
  const nexts = NEXT_RETURN_EXCHANGE[cur] ?? [];
  const snap = item.policy_snapshot as Record<string, unknown> | null | undefined;
  return nexts.filter((opt) => {
    if (!isAdmin && opt === "refund_processed") return false;
    if (snap) {
      const isRet = opt.startsWith("return_") || opt === "returned" || opt === "refund_pending" || opt === "refund_processed";
      const isExc = opt.startsWith("exchange_");
      if (isRet && snap.returns_eligible !== true) return false;
      if (isExc && snap.exchanges_eligible !== true) return false;
    }
    return true;
  });
}

export default function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const isAdmin = useRole() === "admin";
  const { id } = use(params);
  const { data: o, error, loading, reload } = useApi<any>(`/api/admin/orders/${id}`);
  const toast = useToast();
  const [ship, setShip] = useState<null | "shipped">(null); const [carrier, setCarrier] = useState(""); const [track, setTrack] = useState("");
  const [dlg, setDlg] = useState<null | "cancel" | "refund" | "cod">(null); const [reason, setReason] = useState(""); const [amount, setAmount] = useState(""); const [refundItemId, setRefundItemId] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const [reDlg, setReDlg] = useState<null | { itemId: string; itemName: string; status: string; note: string }>(null);

  if (loading) return <><PageHeader title="Order" /><Loading /></>;
  if (error || !o) return <><PageHeader title="Order" /><ErrorBox message={error ?? "Not found"} retry={reload} /></>;
  const pay = Array.isArray(o.payment) ? o.payment[0] : o.payment; const a = o.shipping_address as Record<string, string>;
  const refunded = (o.refunds ?? []).filter((r: any) => r.status === "processed").reduce((s: number, r: any) => s + r.amount_paise, 0);
  const amountPaid = o.amount_paid_paise ?? (["paid", "partially_refunded", "refunded"].includes(o.payment_status) ? o.total_paise : 0);
  const outstanding = Math.max(0, o.total_paise - amountPaid);

  async function advance(to: string, extra: Record<string, unknown> = {}) {
    setBusy(true); const r = await adminApi(`/api/admin/orders/${id}/status`, { json: { status: to, version: o.version, ...extra } }); setBusy(false);
    if (!r.ok) return toast(errMsg(r).replace("Request failed (409).", "That change isn’t allowed from the current status."), "bad");
    toast(`Order marked ${to}`); setShip(null); reload();
  }
  async function submitCancel() {
    if (!reason.trim()) return setErr("Please enter a reason."); setBusy(true); setErr(null);
    const r = await adminApi(`/api/admin/orders/${id}/cancel`, { json: { reason: reason.trim() } }); setBusy(false);
    if (!r.ok) return setErr(r.status === 502 ? "The payment provider could not process the refund. Nothing was changed — please try again." : r.data?.error === "cannot_cancel_after_shipping_refund_instead" ? "Shipped orders can’t be cancelled — issue a refund instead." : errMsg(r));
    toast("Order cancelled"); setDlg(null); setReason(""); reload();
  }
  async function submitRefund() {
    if (!reason.trim()) return setErr("Please enter a reason.");
    const paise = amount.trim() ? Math.round(Number(amount) * 100) : undefined;
    if (paise !== undefined && (paise <= 0 || paise > o.total_paise - refunded)) {
      return setErr(`Enter an amount between ₹1 and ${money(o.total_paise - refunded)}.`);
    }
    setBusy(true); setErr(null);
    const r = await adminApi(`/api/admin/orders/${id}/refund`, { json: { reason: reason.trim(), ...(paise ? { amount_paise: paise } : {}), ...(refundItemId ? { order_item_id: refundItemId } : {}) } }); setBusy(false);
    if (!r.ok) return setErr(r.status === 502 ? "The payment provider could not process the refund. Nothing was changed." : r.data?.error === "invalid_refund_amount" ? "That amount is more than what remains refundable." : errMsg(r));
    toast("Refund issued"); setDlg(null); setReason(""); setAmount(""); setRefundItemId(""); reload();
  }
  async function submitCod() {
    const paise = amount.trim() ? Math.round(Number(amount) * 100) : outstanding;
    if (!Number.isFinite(paise) || paise <= 0) return setErr("Enter a valid positive amount.");
    setBusy(true); setErr(null);
    const r = await adminApi(`/api/admin/orders/${id}/cod-collect`, { json: { amount_paise: paise, ...(reason.trim() ? { note: reason.trim() } : {}) } });
    setBusy(false);
    if (!r.ok) return setErr(errMsg(r));
    toast("COD collection recorded"); setDlg(null); setReason(""); setAmount(""); reload();
  }
  async function submitReturnExchange() {
    if (!reDlg) return;
    setBusy(true);
    const trimmed = reDlg.note.trim();
    const r = await adminApi(`/api/admin/orders/${id}/return-exchange`, {
      json: { order_item_id: reDlg.itemId, status: reDlg.status, ...(trimmed ? { note: trimmed } : {}) },
    });
    setBusy(false);
    if (!r.ok) return toast(errMsg(r), "bad");
    toast(`Item updated: ${reDlg.status.replace(/_/g, " ")}`);
    setReDlg(null);
    reload();
  }

  return (
    <>
      <PageHeader title={o.order_number} sub={`Placed ${when(o.created_at)} · ${o.email ?? "no email"}`}>
        <Link className="adm-btn sec no-print" href="/admin/orders">← All orders</Link>
        <button className="adm-btn sec no-print" onClick={() => window.print()}>Print packing slip</button>
        {(NEXT[o.status] ?? []).filter((s) => s !== "shipped").map((s) => <button key={s} className="adm-btn no-print" disabled={busy} onClick={() => advance(s)}>Mark {s}</button>)}
        {["paid", "placed", "confirmed", "processing"].includes(o.status) && <button className="adm-btn gold no-print" disabled={busy} onClick={() => setShip("shipped")}>Mark shipped…</button>}
      </PageHeader>
      <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
        <Badge value={o.status} />
        <Badge value={o.payment_status} />
        <Badge value={o.payment_method === "cod" ? "draft" : "info"} label={o.payment_method === "cod" ? "COD" : "Online"} />
        {o.refund_required && <Badge value="failed" label="refund required" />}
      </div>
      {o.refund_required && <div className="adm-box warn">This order was paid after it was cancelled (or otherwise needs money returned). Issue a refund below.</div>}
      {o.items.some((i: any) => i.return_exchange_status === "return_requested" || i.return_exchange_status === "exchange_requested") && (
        <div className="adm-box warn">Pending return or exchange request on this order. For exchanges, verify replacement stock manually before approving.</div>
      )}

      <div className="adm-split">
        <div className="adm-card"><h2>Items</h2>
          <table className="adm-t"><tbody>{o.items.map((i: any) => (
            <tr key={i.id}>
              <td>
                <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                  {i.image_path && <img className="adm-order-thumb" src={imageUrl(i.image_path)} alt={i.product_name} />}
                  <div>
                    <div>{i.product_name} <span className="adm-hint">· size {i.size_label} · {i.sku}</span></div>
                    {i.return_exchange_status && i.return_exchange_status !== "none" && (
                      <div style={{ marginTop: 4 }}>
                        <Badge value={reBadgeTone(i.return_exchange_status)} label={i.return_exchange_status.replace(/_/g, " ")} />
                        {i.return_exchange_updated_at && <span className="adm-hint" style={{ marginLeft: 8 }}>{when(i.return_exchange_updated_at)}</span>}
                      </div>
                    )}
                    {i.return_exchange_note && <div className="adm-hint" style={{ marginTop: 4 }}>{i.return_exchange_note}</div>}
                    {o.status === "delivered" && (() => {
                      const opts = allowedReturnExchangeOptions(i, isAdmin);
                      if (opts.length === 0) return null;
                      return (
                        <div className="no-print" style={{ marginTop: 6 }}>
                          <select
                            aria-label={`Return or exchange status for ${i.product_name}`}
                            value=""
                            disabled={busy}
                            onChange={(e) => {
                              const next = e.target.value;
                              if (next) setReDlg({ itemId: i.id, itemName: `${i.product_name} · size ${i.size_label}`, status: next, note: "" });
                            }}
                            style={{ fontSize: 12, padding: "2px 6px" }}
                          >
                            <option value="">Update return/exchange…</option>
                            {opts.map((opt) => (
                              <option key={opt} value={opt}>{opt.replace(/_/g, " ")}</option>
                            ))}
                          </select>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              </td>
              <td className="num">{i.quantity} × {money(i.unit_price_paise)}</td>
              <td className="num">{money(i.line_total_paise)}</td>
            </tr>
          ))}
            <tr><td colSpan={2}>Subtotal</td><td className="num">{money(o.subtotal_paise)}</td></tr>
            {o.shipping_paise > 0 && <tr><td colSpan={2}>Shipping</td><td className="num">{money(o.shipping_paise)}</td></tr>}
            <tr><td colSpan={2}><b>Total</b></td><td className="num"><b>{money(o.total_paise)}</b></td></tr></tbody></table>
          {o.customer_note && <p className="adm-hint" style={{ marginTop: 10 }}>Customer note: {o.customer_note}</p>}
        </div>
        <div className="adm-card"><h2>Delivery</h2>
          <p>{a.recipient_name}<br />{a.line1}{a.line2 ? `, ${a.line2}` : ""}<br />{a.city}, {a.state} {a.postal_code}<br />{a.phone}</p>
          {o.tracking_number && <p style={{ marginTop: 10 }}>Tracking: <b>{o.tracking_carrier} {o.tracking_number}</b></p>}</div>
      </div>

      <div className="adm-split no-print">
        <div className="adm-card"><h2>Payment</h2>
          <table className="adm-t" style={{ marginBottom: 10 }}><tbody>
            <tr><td>Method</td><td>{o.payment_method === "cod" ? "Cash on Delivery" : "Online"}</td></tr>
            <tr><td>Amount paid</td><td>{money(amountPaid)}</td></tr>
            <tr><td>Outstanding</td><td>{money(outstanding)}</td></tr>
          </tbody></table>
          {pay ? <table className="adm-t"><tbody>
            <tr><td>Status</td><td><Badge value={pay.status === "captured" ? "paid" : pay.status === "failed" ? "failed" : "pending"} label={pay.status} /></td></tr>
            <tr><td>Channel</td><td>{pay.method ?? "—"}</td></tr>
            {isAdmin && pay.provider_order_id && <tr><td>Provider order</td><td><code>{pay.provider_order_id}</code></td></tr>}
            {isAdmin && <tr><td>Provider payment</td><td><code>{pay.provider_payment_id ?? "—"}</code></td></tr>}
            <tr><td>Signature verified</td><td>{pay.signature_verified ? "Yes" : "No (confirmed via provider lookup / webhook)"}</td></tr>
            {pay.error_description && <tr><td>Last error</td><td>{pay.error_description}</td></tr>}</tbody></table> : <p className="adm-hint">No online payment record.</p>}
          {(o.refunds ?? []).length > 0 && <><h3 style={{ marginTop: 14 }}>Refunds</h3><table className="adm-t"><tbody>{o.refunds.map((r: any) => <tr key={r.id}><td>{when(r.created_at)}</td><td className="num">{money(r.amount_paise)}</td><td><Badge value={r.status === "processed" ? "published" : r.status === "failed" ? "failed" : "draft"} label={r.status} /></td></tr>)}</tbody></table></>}
          <div className="adm-actions" style={{ marginTop: 14 }}>
            {!isAdmin && ["paid", "processing", "partially_refunded"].includes(o.status === "pending_payment" ? o.payment_status : o.status === "cancelled" ? "x" : o.status) && <span className="adm-hint">Only an Admin can cancel a paid order or issue a refund.</span>}
            {isAdmin && o.payment_method === "cod" && o.status === "delivered" && outstanding > 0 && <button className="adm-btn gold" onClick={() => { setDlg("cod"); setErr(null); setReason(""); setAmount(String(outstanding / 100)); }}>Record COD collection…</button>}
            {isAdmin && ["paid", "partially_refunded"].includes(o.payment_status) && o.total_paise - refunded > 0 && <button className="adm-btn sec" onClick={() => { setDlg("refund"); setErr(null); setReason(""); setAmount(""); setRefundItemId(""); }}>Refund…</button>}
            {(["pending_payment", "placed", "confirmed"].includes(o.status) || (o.payment_method === "cod" && o.payment_status === "unpaid" && o.status === "processing") || (isAdmin && ["paid", "processing"].includes(o.status))) && o.payment_status !== "refunded" && <button className="adm-btn bad" onClick={() => { setDlg("cancel"); setErr(null); setReason(""); }}>Cancel order…</button>}</div>
        </div>
        <div className="adm-card"><h2>History</h2>
          <table className="adm-t"><tbody>{o.history.sort((x: any, y: any) => x.id - y.id).map((h: any) => <tr key={h.id}><td><Badge value={h.to_status} /></td><td>{h.note ?? ""}</td><td className="adm-hint">{when(h.created_at)}</td></tr>)}</tbody></table>
          <h3 style={{ marginTop: 14 }}>Emails</h3>
          {(o.emails ?? []).length === 0 ? <p className="adm-hint">None.</p> : <table className="adm-t"><tbody>{o.emails.map((m: any) => <tr key={m.id}><td>{m.template.replace(/_/g, " ")}</td><td><Badge value={m.status} label={m.status.replace("_", " ")} /></td></tr>)}</tbody></table>}
        </div>
      </div>

      {ship && (
        <Modal title="Mark as shipped" onClose={() => setShip(null)}>
          <Field label="Carrier" id="sc"><input id="sc" type="text" value={carrier} onChange={(e) => setCarrier(e.target.value)} placeholder="DTDC, Delhivery…" /></Field>
          <Field label="Tracking number" id="st"><input id="st" type="text" value={track} onChange={(e) => setTrack(e.target.value)} /></Field>
          <div className="adm-actions"><button className="adm-btn sec" onClick={() => setShip(null)}>Cancel</button><button className="adm-btn" disabled={busy} onClick={() => advance("shipped", { tracking_carrier: carrier || undefined, tracking_number: track || undefined })}>Mark shipped</button></div>
        </Modal>)}
      {dlg && (
        <Modal title={dlg === "cancel" ? "Cancel this order" : dlg === "cod" ? "Record COD collection" : "Issue a refund"} onClose={() => setDlg(null)}>
          {dlg === "cancel" && <div className="adm-box warn">{o.payment_status === "paid" ? "The customer will be refunded in full and the stock will be returned to inventory." : "The reserved stock will be released."}</div>}
          {dlg === "cod" && <div className="adm-box info">Record cash collected on delivery. Outstanding balance: <b>{money(outstanding)}</b>.</div>}
          {err && <div className="adm-box bad" role="alert">{err}</div>}
          <Field label={dlg === "cod" ? "Note (optional)" : "Reason (shown in the audit log)"} id="rr"><input id="rr" type="text" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          {dlg === "refund" && (
            <>
              <Field label="Refund scope" id="ri">
                <select id="ri" value={refundItemId} onChange={(e) => setRefundItemId(e.target.value)}>
                  <option value="">Entire order</option>
                  {o.items.map((i: any) => (
                    <option key={i.id} value={i.id}>{i.product_name} · size {i.size_label} ({money(i.line_total_paise)})</option>
                  ))}
                </select>
              </Field>
              <Field label={`Amount (₹) — leave blank for the remaining ${money(o.total_paise - refunded)}`} id="ra"><input id="ra" type="number" min="1" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
            </>
          )}
          {dlg === "cod" && <Field label="Collected amount (₹)" id="ca"><input id="ca" type="number" min="1" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>}
          <div className="adm-actions"><button className="adm-btn sec" onClick={() => setDlg(null)}>Back</button><button className={dlg === "cod" ? "adm-btn gold" : "adm-btn bad"} disabled={busy} onClick={dlg === "cancel" ? submitCancel : dlg === "cod" ? submitCod : submitRefund}>{busy ? "Working…" : dlg === "cancel" ? "Cancel order" : dlg === "cod" ? "Record collection" : "Issue refund"}</button></div>
        </Modal>)}
      {reDlg && (
        <Modal title={`Update: ${reDlg.status.replace(/_/g, " ")}`} onClose={() => setReDlg(null)}>
          <p className="adm-hint" style={{ marginBottom: 10 }}>{reDlg.itemName}</p>
          {reDlg.status === "exchange_approved" && (
            <div className="adm-box warn">Confirm you have manually verified replacement stock before approving this exchange.</div>
          )}
          <Field label="Note for customer & history (optional, max 400 chars)" id="re-note">
            <textarea
              id="re-note"
              rows={3}
              maxLength={400}
              value={reDlg.note}
              onChange={(e) => setReDlg({ ...reDlg, note: e.target.value })}
              placeholder={reDlg.status.endsWith("_rejected") ? "Explain why this request was declined…" : "Optional note or next instructions…"}
            />
          </Field>
          <div className="adm-actions">
            <button className="adm-btn sec" disabled={busy} onClick={() => setReDlg(null)}>Back</button>
            <button className={reDlg.status.endsWith("_rejected") ? "adm-btn bad" : "adm-btn"} disabled={busy} onClick={submitReturnExchange}>
              {busy ? "Saving…" : "Confirm update"}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}