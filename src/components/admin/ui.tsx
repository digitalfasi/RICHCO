"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

// ---------- toasts ----------
type Toast = { id: number; text: string; kind: "ok" | "bad" };
const ToastCtx = createContext<(text: string, kind?: "ok" | "bad") => void>(() => undefined);
const ConfirmCtx = createContext<(o: { title: string; body?: string; confirm?: string; danger?: boolean }) => Promise<boolean>>(async () => false);
export const RoleCtx = createContext<"admin" | "staff">("staff");
export const useRole = () => useContext(RoleCtx);
export const useToast = () => useContext(ToastCtx);
export const useConfirm = () => useContext(ConfirmCtx);

export function UiProvider({ children, role = "staff" }: { children: React.ReactNode; role?: "admin" | "staff" }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [dlg, setDlg] = useState<{ title: string; body?: string; confirm?: string; danger?: boolean; resolve: (v: boolean) => void } | null>(null);
  const n = useRef(0);
  const toast = useCallback((text: string, kind: "ok" | "bad" = "ok") => {
    const id = ++n.current; setToasts((t) => [...t, { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "bad" ? 6000 : 3200);
  }, []);
  const confirm = useCallback((o: { title: string; body?: string; confirm?: string; danger?: boolean }) => new Promise<boolean>((resolve) => setDlg({ ...o, resolve })), []);
  return (
    <RoleCtx.Provider value={role}><ToastCtx.Provider value={toast}><ConfirmCtx.Provider value={confirm}>
      {children}
      <div className="adm-toasts" aria-live="polite">{toasts.map((t) => <div key={t.id} className={`adm-toast ${t.kind}`} role="status">{t.text}</div>)}</div>
      {dlg && (
        <Modal title={dlg.title} onClose={() => { dlg.resolve(false); setDlg(null); }}>
          {dlg.body && <p>{dlg.body}</p>}
          <div className="adm-actions">
            <button className="adm-btn sec" onClick={() => { dlg.resolve(false); setDlg(null); }}>Cancel</button>
            <button className={`adm-btn ${dlg.danger ? "bad" : ""}`} autoFocus onClick={() => { dlg.resolve(true); setDlg(null); }}>{dlg.confirm ?? "Confirm"}</button>
          </div>
        </Modal>
      )}
    </ConfirmCtx.Provider></ToastCtx.Provider></RoleCtx.Provider>
  );
}

// ---------- primitives ----------
export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  return (
    <div className="adm-modal-b" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`adm-modal ${wide ? "wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}><h2>{title}</h2>{children}</div>
    </div>
  );
}

const BADGE: Record<string, string> = { published: "ok", draft: "warn", archived: "", paid: "ok", processing: "info", shipped: "info", delivered: "ok", cancelled: "", pending_payment: "warn", unpaid: "warn", failed: "bad", rejected: "bad", hidden: "", refunded: "", partially_refunded: "warn", sent: "ok", not_sent: "warn", pending: "warn", admin: "gold", staff: "info", customer: "", unconfirmed: "warn", confirmed: "ok", from_prototype: "info" };
export const Badge = ({ value, label }: { value: string; label?: string }) => <span className={`adm-badge ${BADGE[value] ?? ""}`}>{label ?? value.replace("_", " ")}</span>;
export const Spinner = () => <span className="adm-spin" role="status" aria-label="Loading" />;
export const Loading = () => <div aria-busy="true"><div className="adm-sk" style={{ width: "40%" }} /><div className="adm-sk" /><div className="adm-sk" /><div className="adm-sk" style={{ width: "70%" }} /></div>;
export const ErrorBox = ({ message, retry }: { message: string; retry?: () => void }) => <div className="adm-box bad" role="alert">{message} {retry && <button className="adm-btn sm sec" style={{ marginLeft: 8 }} onClick={retry}>Retry</button>}</div>;
export const Empty = ({ title, body, action }: { title: string; body?: string; action?: React.ReactNode }) => <div className="adm-empty"><h2>{title}</h2>{body && <p>{body}</p>}{action}</div>;

export function PageHeader({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return <div className="adm-head"><div><h1>{title}</h1>{sub && <p>{sub}</p>}</div><div className="adm-actions">{children}</div></div>;
}

export function Field({ label, hint, error, children, id }: { label: string; hint?: string; error?: string | null; children: React.ReactNode; id?: string }) {
  return <div className="adm-field"><label htmlFor={id}>{label}</label>{children}{hint && <span className="adm-hint">{hint}</span>}{error && <span className="adm-err" role="alert">{error}</span>}</div>;
}

export function Tabs({ tabs, value, onChange }: { tabs: [string, string][]; value: string; onChange: (v: string) => void }) {
  return <div className="adm-tabs" role="tablist">{tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={value === k} className={value === k ? "on" : ""} onClick={() => onChange(k)}>{l}</button>)}</div>;
}

export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize) return <div className="adm-pg"><span>{total} {total === 1 ? "item" : "items"}</span></div>;
  return (
    <div className="adm-pg"><span>{(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}</span>
      <div><button className="adm-btn sec sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>← Prev</button><span style={{ alignSelf: "center" }}>Page {page} / {pages}</span><button className="adm-btn sec sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next →</button></div></div>
  );
}

export interface Col<T> { key: string; head: string; cell: (row: T) => React.ReactNode; cls?: string }
export function DataTable<T>({ cols, rows, rowKey, empty }: { cols: Col<T>[]; rows: T[]; rowKey: (r: T) => string; empty?: React.ReactNode }) {
  if (rows.length === 0) return <div className="adm-tw">{empty ?? <Empty title="Nothing here yet" />}</div>;
  return (
    <div className="adm-tw"><table className="adm-t"><thead><tr>{cols.map((c) => <th key={c.key} className={c.cls}>{c.head || <span className="adm-sr">Actions</span>}</th>)}</tr></thead>
      <tbody>{rows.map((r) => <tr key={rowKey(r)}>{cols.map((c) => <td key={c.key} className={c.cls}>{c.cell(r)}</td>)}</tr>)}</tbody></table></div>
  );
}

export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}