"use client";

import { useEffect, useMemo, useState } from "react";
import { post } from "./api";

export interface PolicySnapshot {
  returns_eligible?: boolean;
  exchanges_eligible?: boolean;
  returns_window_days?: number | string | null;
  exchanges_window_days?: number | string | null;
  returns_conditions?: string | null;
  exchanges_conditions?: string | null;
}

export interface OrderItemForReturn {
  id: string;
  product_name: string;
  size_label: string;
  sku?: string;
  quantity: number;
  return_exchange_status?: string | null;
  return_exchange_note?: string | null;
  return_exchange_updated_at?: string | null;
  policy_snapshot?: PolicySnapshot | null;
}

export interface ItemEligibility {
  canReturn: boolean;
  canExchange: boolean;
  returnDeadline: Date | null;
  exchangeDeadline: Date | null;
  returnsConditions: string | null;
  exchangesConditions: string | null;
  reasonText: string | null;
}

const REASONS = [
  "Size too small",
  "Size too large",
  "Fit or comfort issue",
  "Wrong item received",
  "Damaged or defective",
  "Other",
] as const;

const ERR: Record<string, string> = {
  return_exchange_not_eligible: "This item is not eligible for the selected return or exchange option.",
  return_exchange_window_unconfigured: "Return or exchange window is not configured for this item. Please contact support.",
  return_exchange_window_expired: "The return or exchange window for this item has expired.",
  invalid_return_exchange_transition: "A return or exchange request already exists for this item.",
  order_not_delivered: "Return or exchange requests are only available after delivery.",
  conflict: "Return or exchange requests are only available after delivery.",
  too_many_requests: "Too many requests. Please wait a moment and try again.",
};

function parseDays(v: number | string | null | undefined): number | null {
  if (typeof v === "number" && Number.isFinite(v) && v >= 0) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    if (Number.isFinite(n) && n >= 0) return n;
  }
  return null;
}

function fmtDate(d: Date): string {
  return d.toLocaleDateString("en-IN", { dateStyle: "medium" });
}

export function getReturnExchangeEligibility(
  orderStatus: string,
  deliveredAt: string | null | undefined,
  item: OrderItemForReturn,
  nowMs = Date.now(),
): ItemEligibility {
  const snap = item.policy_snapshot ?? {};
  const returnsConditions = typeof snap.returns_conditions === "string" && snap.returns_conditions.trim() ? snap.returns_conditions.trim() : null;
  const exchangesConditions = typeof snap.exchanges_conditions === "string" && snap.exchanges_conditions.trim() ? snap.exchanges_conditions.trim() : null;

  if (orderStatus !== "delivered" || !deliveredAt) {
    return { canReturn: false, canExchange: false, returnDeadline: null, exchangeDeadline: null, returnsConditions, exchangesConditions, reasonText: null };
  }
  if (item.return_exchange_status && item.return_exchange_status !== "none") {
    return { canReturn: false, canExchange: false, returnDeadline: null, exchangeDeadline: null, returnsConditions, exchangesConditions, reasonText: null };
  }

  const deliveredMs = new Date(deliveredAt).getTime();
  if (!Number.isFinite(deliveredMs)) {
    return { canReturn: false, canExchange: false, returnDeadline: null, exchangeDeadline: null, returnsConditions, exchangesConditions, reasonText: "Delivery timestamp unavailable." };
  }

  const retFlag = snap.returns_eligible === true;
  const excFlag = snap.exchanges_eligible === true;
  const retDays = parseDays(snap.returns_window_days);
  const excDays = parseDays(snap.exchanges_window_days);

  const returnDeadline = retFlag && retDays !== null ? new Date(deliveredMs + retDays * 86_400_000) : null;
  const exchangeDeadline = excFlag && excDays !== null ? new Date(deliveredMs + excDays * 86_400_000) : null;

  const canReturn = !!returnDeadline && nowMs <= returnDeadline.getTime();
  const canExchange = !!exchangeDeadline && nowMs <= exchangeDeadline.getTime();

  let reasonText: string | null = null;
  if (!canReturn && !canExchange) {
    if (!retFlag && !excFlag) {
      reasonText = "Not eligible for return or exchange.";
    } else if ((retFlag && retDays === null) || (excFlag && excDays === null)) {
      reasonText = "Return/exchange window is not configured for this item.";
    } else {
      const latest = [returnDeadline, exchangeDeadline].filter((d): d is Date => d !== null).sort((a, b) => b.getTime() - a.getTime())[0];
      reasonText = latest ? `Return/exchange window closed on ${fmtDate(latest)}.` : "Return/exchange window has expired.";
    }
  }

  return { canReturn, canExchange, returnDeadline, exchangeDeadline, returnsConditions, exchangesConditions, reasonText };
}

const MODAL_CSS = `
.rx-backdrop{position:fixed;inset:0;z-index:120;background:rgba(23,21,19,.52);backdrop-filter:blur(2px);display:flex;align-items:center;justify-content:center;padding:20px}
.rx-dialog{width:min(620px,100%);max-height:min(90vh,780px);background:var(--white,#fff);border:1px solid var(--line,#d9d5d0);box-shadow:0 24px 64px rgba(23,21,19,.2);display:flex;flex-direction:column;overflow:hidden;color:var(--ink,#1b1917);font-family:var(--sans,Arial,sans-serif)}
.rx-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding:24px 28px 20px;background:var(--paper,#faf9f7);border-bottom:1px solid var(--line,#d9d5d0);flex-shrink:0}
.rx-title{font-family:var(--serif,Georgia,serif);font-weight:500;font-size:26px;line-height:1.15;margin:0;letter-spacing:-.01em;color:var(--ink,#1b1917)}
.rx-sub{margin:6px 0 0;font-size:13px;line-height:1.45;color:var(--muted,#7d756e)}
.rx-close{width:38px;height:38px;flex-shrink:0;border:1px solid var(--line,#d9d5d0);background:var(--white,#fff);color:var(--ink,#1b1917);display:grid;place-items:center;transition:background .16s,border-color .16s}
.rx-close:hover:not(:disabled){background:#f2eee8;border-color:var(--ink,#1b1917)}
.rx-close:disabled{opacity:.45;cursor:not-allowed}
.rx-form{display:flex;flex-direction:column;min-height:0;flex:1}
.rx-body{padding:24px 28px;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:20px;flex:1;min-height:0}
.rx-group{display:flex;flex-direction:column;gap:8px}
.rx-label{font-size:10px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--muted,#7d756e)}
.rx-types{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.rx-card{position:relative;display:flex;align-items:flex-start;gap:11px;padding:14px 16px;border:1px solid var(--line,#d9d5d0);background:var(--white,#fff);transition:border-color .16s,background .16s,box-shadow .16s;cursor:pointer;text-align:left}
.rx-card:hover:not(.disabled){border-color:#9e978f;background:#fcfbf9}
.rx-card.active{border-color:var(--dark,#171513);background:#f6f1ea;box-shadow:inset 0 0 0 1px var(--dark,#171513)}
.rx-card.disabled{opacity:.48;background:#f8f7f5;cursor:not-allowed}
.rx-card input[type=radio]{margin:3px 0 0;accent-color:var(--dark,#171513);flex-shrink:0}
.rx-card-title{display:block;font-size:14px;font-weight:600;color:var(--ink,#1b1917);line-height:1.25}
.rx-card-meta{display:block;font-size:12px;color:var(--muted,#7d756e);margin-top:4px;line-height:1.4}
.rx-input,.rx-select,.rx-textarea{width:100%;border:1px solid var(--line,#d9d5d0);background:var(--white,#fff);color:var(--ink,#1b1917);font-size:14px;line-height:1.5;padding:11px 14px;transition:border-color .16s,box-shadow .16s}
.rx-input:focus,.rx-select:focus,.rx-textarea:focus{outline:none;border-color:var(--dark,#171513)}
.rx-input:disabled,.rx-select:disabled,.rx-textarea:disabled{background:#f8f7f5;color:var(--muted,#7d756e);cursor:not-allowed}
.rx-textarea{min-height:96px;resize:vertical;display:block}
.rx-hint{font-size:12px;line-height:1.5;color:var(--muted,#7d756e);margin:0}
.rx-count{font-size:11px;color:var(--muted,#7d756e);text-align:right}
.rx-policy{border:1px solid var(--line,#d9d5d0);background:var(--paper,#faf9f7);padding:16px 18px;display:flex;flex-direction:column;gap:12px}
.rx-policy-title{font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--ink,#1b1917);margin:0}
.rx-policy-text{font-size:13px;line-height:1.65;color:#4a443e;margin:0;white-space:pre-line}
.rx-ack{display:flex;align-items:flex-start;gap:10px;padding-top:10px;border-top:1px solid #e7e3de;font-size:13px;line-height:1.45;color:var(--ink,#1b1917);cursor:pointer}
.rx-ack input[type=checkbox]{width:16px;height:16px;margin:2px 0 0;accent-color:var(--dark,#171513);flex-shrink:0}
.rx-alert{border:1px solid #b3261e;background:#fff6f5;color:#931f18;padding:12px 14px;font-size:13px;line-height:1.5;margin:0}
.rx-foot{display:flex;align-items:center;justify-content:flex-end;gap:10px;padding:18px 28px;background:var(--paper,#faf9f7);border-top:1px solid var(--line,#d9d5d0);flex-shrink:0}
.rx-btn{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 20px;font-size:11px;font-weight:600;letter-spacing:.13em;text-transform:uppercase;border:1px solid transparent;transition:background .16s,border-color .16s,opacity .16s}
.rx-btn-sec{background:var(--white,#fff);color:var(--ink,#1b1917);border-color:var(--line,#d9d5d0)}
.rx-btn-sec:hover:not(:disabled){border-color:var(--ink,#1b1917);background:#f7f4ef}
.rx-btn-pri{background:var(--dark,#171513);color:#fff;border-color:var(--dark,#171513)}
.rx-btn-pri:hover:not(:disabled){background:#2c2824;border-color:#2c2824}
.rx-btn:disabled{opacity:.42;cursor:not-allowed}
@media(max-width:560px){
  .rx-backdrop{padding:10px;align-items:flex-end}
  .rx-dialog{max-height:92vh}
  .rx-head{padding:18px 18px 16px}
  .rx-title{font-size:22px}
  .rx-body{padding:18px;gap:16px}
  .rx-types{grid-template-columns:1fr;gap:10px}
  .rx-foot{padding:14px 18px;flex-direction:column-reverse;align-items:stretch}
  .rx-btn{width:100%}
}
`;

export function ReturnExchangeModal({
  orderId,
  item,
  eligibility,
  onClose,
  onSubmitted,
}: {
  orderId: string;
  item: OrderItemForReturn;
  eligibility: ItemEligibility;
  onClose: () => void;
  onSubmitted: (type: "return" | "exchange") => void;
}) {
  const initialType: "return" | "exchange" = eligibility.canReturn ? "return" : "exchange";
  const [type, setType] = useState<"return" | "exchange">(initialType);
  const [reason, setReason] = useState<string>(REASONS[0]);
  const [preferredSize, setPreferredSize] = useState("");
  const [details, setDetails] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    document.body.classList.add("lock");
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.classList.remove("lock");
      window.removeEventListener("keydown", onKey);
    };
  }, [busy, onClose]);

  const activeConditions = type === "return" ? eligibility.returnsConditions : eligibility.exchangesConditions;
  const missingConditions = !activeConditions;

  const prefix = useMemo(() => {
    const base = `Reason: ${reason}`;
    if (type === "exchange" && preferredSize.trim()) return `${base} | Preferred size: ${preferredSize.trim()}`;
    return base;
  }, [reason, type, preferredSize]);

  const detailJoiner = " | Details: ";
  const maxDetailsLen = Math.max(0, 400 - prefix.length - detailJoiner.length);
  const composedNote = details.trim() ? `${prefix}${detailJoiner}${details.trim()}` : prefix;

  const canSubmit =
    !busy &&
    !missingConditions &&
    accepted &&
    ((type === "return" && eligibility.canReturn) || (type === "exchange" && eligibility.canExchange)) &&
    (type !== "exchange" || preferredSize.trim().length > 0) &&
    composedNote.length <= 400;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setErr(null);
    const r = await post(`/api/account/orders/${orderId}/return-exchange`, {
      order_item_id: item.id,
      type,
      note: composedNote,
    });
    setBusy(false);
    if (!r.ok) {
      setErr(ERR[r.data.error ?? ""] ?? "We couldn’t submit your request right now. Please try again.");
      return;
    }
    onSubmitted(type);
  }

  return (
    <>
      <style>{MODAL_CSS}</style>
      <div
        className="rx-backdrop"
        role="dialog"
        aria-modal="true"
        aria-labelledby="rx-modal-title"
        onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}
      >
        <div className="rx-dialog">
          <div className="rx-head">
            <div>
              <h3 id="rx-modal-title" className="rx-title">Return or Exchange</h3>
              <p className="rx-sub">
                {item.product_name} · Size {item.size_label}{item.quantity > 1 ? ` × ${item.quantity}` : ""}
              </p>
            </div>
            <button type="button" className="rx-close" disabled={busy} onClick={onClose} aria-label="Close modal">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <path d="M3.5 3.5L12.5 12.5M12.5 3.5L3.5 12.5" />
              </svg>
            </button>
          </div>

          <form className="rx-form" onSubmit={submit}>
            <div className="rx-body">
              <div className="rx-group">
                <div className="rx-label">Request type</div>
                <div className="rx-types">
                  <label className={`rx-card${type === "return" && eligibility.canReturn ? " active" : ""}${!eligibility.canReturn ? " disabled" : ""}`}>
                    <input
                      type="radio"
                      name="re-type"
                      disabled={!eligibility.canReturn || busy}
                      checked={type === "return"}
                      onChange={() => { setType("return"); setAccepted(false); setErr(null); }}
                    />
                    <span>
                      <span className="rx-card-title">Return</span>
                      <span className="rx-card-meta">
                        {eligibility.canReturn && eligibility.returnDeadline ? `Eligible until ${fmtDate(eligibility.returnDeadline)}` : "Unavailable for this item"}
                      </span>
                    </span>
                  </label>

                  <label className={`rx-card${type === "exchange" && eligibility.canExchange ? " active" : ""}${!eligibility.canExchange ? " disabled" : ""}`}>
                    <input
                      type="radio"
                      name="re-type"
                      disabled={!eligibility.canExchange || busy}
                      checked={type === "exchange"}
                      onChange={() => { setType("exchange"); setAccepted(false); setErr(null); }}
                    />
                    <span>
                      <span className="rx-card-title">Exchange</span>
                      <span className="rx-card-meta">
                        {eligibility.canExchange && eligibility.exchangeDeadline ? `Eligible until ${fmtDate(eligibility.exchangeDeadline)}` : "Unavailable for this item"}
                      </span>
                    </span>
                  </label>
                </div>
              </div>

              <div className="rx-group">
                <label className="rx-label" htmlFor="re-reason">Reason</label>
                <select id="re-reason" className="rx-select" value={reason} disabled={busy} onChange={(e) => setReason(e.target.value)}>
                  {REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>

              {type === "exchange" && (
                <div className="rx-group">
                  <label className="rx-label" htmlFor="re-size">Preferred replacement size</label>
                  <input
                    id="re-size"
                    className="rx-input"
                    type="text"
                    required
                    maxLength={30}
                    disabled={busy}
                    value={preferredSize}
                    onChange={(e) => setPreferredSize(e.target.value)}
                    placeholder={`e.g. UK 9 (purchased: ${item.size_label})`}
                  />
                  <p className="rx-hint">
                    Preferred size is a request only. Replacement stock availability is manually checked by RICHCO staff before approval.
                  </p>
                </div>
              )}

              <div className="rx-group">
                <label className="rx-label" htmlFor="re-details">Additional details (optional)</label>
                <textarea
                  id="re-details"
                  className="rx-textarea"
                  rows={3}
                  maxLength={maxDetailsLen}
                  disabled={busy}
                  value={details}
                  onChange={(e) => setDetails(e.target.value.slice(0, maxDetailsLen))}
                  placeholder="Share fit notes, condition details, or anything helpful for our team…"
                />
                <span className="rx-count">{Math.max(0, 400 - composedNote.length)} characters remaining</span>
              </div>

              {missingConditions ? (
                <div className="rx-alert" role="alert">
                  Policy conditions for {type}s are not configured on this order. Please contact support for assistance.
                </div>
              ) : (
                <div className="rx-policy">
                  <p className="rx-policy-title">{type === "return" ? "Return conditions" : "Exchange conditions"}</p>
                  <p className="rx-policy-text">{activeConditions}</p>
                  <label className="rx-ack">
                    <input
                      type="checkbox"
                      checked={accepted}
                      disabled={busy}
                      onChange={(e) => setAccepted(e.target.checked)}
                    />
                    <span>I confirm the item meets the conditions above.</span>
                  </label>
                </div>
              )}

              {err && <p className="rx-alert" role="alert">{err}</p>}
            </div>

            <div className="rx-foot">
              <button type="button" className="rx-btn rx-btn-sec" disabled={busy} onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="rx-btn rx-btn-pri" disabled={!canSubmit}>
                {busy ? "Submitting…" : `Submit ${type} request`}
              </button>
            </div>
          </form>
        </div>
      </div>
    </>
  );
}
