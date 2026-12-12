"use client";
import { useState } from "react";
import { adminApi, errMsg, useApi } from "@/components/admin/api";
import { Badge, DataTable, Empty, ErrorBox, Field, Loading, Modal, useConfirm, useToast } from "@/components/admin/ui";

interface NavItem {
  id: string;
  menu: "header" | "mobile" | "footer";
  group_label: string | null;
  group_position: number;
  label: string;
  href: string;
  position: number;
  status: "draft" | "published" | "archived";
  version: number;
}
interface SimplePage { slug: string; title: string; status: string }
interface SimpleCollection { slug: string; name: string; status: string }

const MENUS: [NavItem["menu"], string, string][] = [
  ["header", "Header menu", "Top navigation bar links shown across the store."],
  ["mobile", "Mobile menu", "Links in the mobile slide-out drawer."],
  ["footer", "Footer columns", "Grouped links displayed in the site footer."],
];

const blank = { menu: "header" as NavItem["menu"], group_label: "", group_position: "0", label: "", href: "/", position: "0", status: "published" as NavItem["status"] };

export function NavigationManager() {
  const { data, error, loading, reload } = useApi<NavItem[]>("/api/admin/content/navigation");
  const pages = useApi<SimplePage[]>("/api/admin/content/pages");
  const collections = useApi<SimpleCollection[]>("/api/admin/content/collections");
  const [edit, setEdit] = useState<NavItem | "new" | null>(null);
  const [f, setF] = useState(blank);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const confirm = useConfirm();

  const quickLinks = Array.from(
    new Map(
      [
        { label: "Home", href: "/" },
        { label: "All Footwear", href: "/shop/all" },
        { label: "Men", href: "/shop/men" },
        { label: "Women", href: "/shop/women" },
        { label: "Journal", href: "/journal" },
        ...(collections.data ?? []).filter((c) => c.status === "published").map((c) => ({ label: `Collection: ${c.name}`, href: `/shop/${c.slug}` })),
        ...(pages.data ?? []).filter((p) => p.status === "published" && p.slug !== "home").map((p) => ({ label: `Page: ${p.title}`, href: `/${p.slug}` })),
      ].map((q) => [q.href, q]),
    ).values(),
  );

  const open = (n: NavItem | "new", menu?: NavItem["menu"]) => {
    setEdit(n); setErr(null);
    if (n === "new") {
      const m = menu ?? "header";
      const existing = (data ?? []).filter((x) => x.menu === m);
      setF({ ...blank, menu: m, position: String(existing.length) });
    } else {
      setF({ menu: n.menu, group_label: n.group_label ?? "", group_position: String(n.group_position), label: n.label, href: n.href, position: String(n.position), status: n.status });
    }
  };

  async function save() {
    if (!f.label.trim()) return setErr("Label is required.");
    if (!f.href.trim()) return setErr("Destination link is required.");
    if (f.menu === "footer" && !f.group_label.trim()) return setErr("Footer links need a column heading.");
    setBusy(true); setErr(null);
    const body = { group_label: f.menu === "footer" ? f.group_label.trim() : null, group_position: Number(f.group_position) || 0, label: f.label.trim(), href: f.href.trim(), position: Number(f.position) || 0, status: f.status };
    const r = edit === "new"
      ? await adminApi("/api/admin/content/navigation", { json: { menu: f.menu, ...body } })
      : await adminApi(`/api/admin/content/navigation/${(edit as NavItem).id}`, { method: "PUT", json: { ...body, version: (edit as NavItem).version } });
    setBusy(false);
    if (!r.ok) return setErr(errMsg(r));
    toast("Menu link saved");
    setEdit(null);
    reload();
  }

  async function swap(rows: NavItem[], i: number, dir: -1 | 1) {
    const a = rows[i], b = rows[i + dir];
    if (!a || !b) return;
    const posA = a.position, posB = b.position === a.position ? a.position + dir : b.position;
    await adminApi(`/api/admin/content/navigation/${a.id}`, { method: "PUT", json: { group_label: a.group_label, group_position: a.group_position, label: a.label, href: a.href, position: posB, status: a.status, version: a.version } });
    await adminApi(`/api/admin/content/navigation/${b.id}`, { method: "PUT", json: { group_label: b.group_label, group_position: b.group_position, label: b.label, href: b.href, position: posA, status: b.status, version: b.version } });
    toast("Order updated");
    reload();
  }

  async function del(n: NavItem) {
    if (!(await confirm({ title: `Remove “${n.label}”?`, confirm: "Remove", danger: true }))) return;
    const r = await adminApi(`/api/admin/content/navigation/${n.id}`, { method: "DELETE" });
    r.ok ? toast("Removed") : toast(errMsg(r), "bad");
    reload();
  }

  const destLabel = (href: string) => quickLinks.find((q) => q.href === href)?.label ?? href;

  return (
    <>
      {loading ? <Loading /> : error ? <ErrorBox message={error} retry={reload} /> : MENUS.map(([m, title, hint]) => {
        const rows = (data ?? []).filter((n) => n.menu === m).sort((a, b) => a.group_position - b.group_position || a.position - b.position);
        return (
          <div className="adm-card" key={m}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 10 }}>
              <div><h2 style={{ marginBottom: 2 }}>{title}</h2><p className="adm-hint" style={{ margin: 0 }}>{hint}</p></div>
              <button className="adm-btn gold sm" onClick={() => open("new", m)}>+ Add link</button>
            </div>
            <DataTable rows={rows} rowKey={(n) => n.id} empty={<Empty title="No links yet" />}
              cols={[
                { key: "l", head: "Label", cell: (n) => <b>{n.label}</b> },
                ...(m === "footer" ? [{ key: "g", head: "Column", cell: (n: NavItem) => n.group_label ?? "—" }] : []),
                { key: "h", head: "Destination", cell: (n) => <span className="adm-hint">{destLabel(n.href)}</span> },
                { key: "s", head: "Visibility", cell: (n) => <Badge value={n.status} label={n.status === "published" ? "Visible" : "Hidden"} /> },
                { key: "a", head: "", cls: "act", cell: (n) => {
                  const idx = rows.indexOf(n);
                  return (
                    <>
                      <button className="adm-btn ghost sm" aria-label="Move up" disabled={idx === 0} onClick={() => swap(rows, idx, -1)}>↑</button>
                      <button className="adm-btn ghost sm" aria-label="Move down" disabled={idx === rows.length - 1} onClick={() => swap(rows, idx, 1)}>↓</button>
                      <button className="adm-btn sec sm" onClick={() => open(n)}>Edit</button>{" "}
                      <button className="adm-btn ghost sm" style={{ color: "var(--a-bad)" }} onClick={() => del(n)}>Remove</button>
                    </>
                  );
                } },
              ]} />
          </div>
        );
      })}
      {edit && (
        <Modal title={edit === "new" ? "Add menu link" : "Edit menu link"} onClose={() => setEdit(null)}>
          {err && <div className="adm-box bad" role="alert">{err}</div>}
          <div className="adm-grid2">
            <Field label="Menu" id="nm">
              <select id="nm" value={f.menu} disabled={edit !== "new"} onChange={(e) => setF({ ...f, menu: e.target.value as NavItem["menu"] })}>
                <option value="header">Header</option><option value="mobile">Mobile</option><option value="footer">Footer</option>
              </select>
            </Field>
            <Field label="Visibility" id="ns">
              <select id="ns" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as NavItem["status"] })}>
                <option value="published">Visible</option><option value="draft">Hidden (draft)</option>
              </select>
            </Field>
          </div>
          <Field label="Label *" id="nl"><input id="nl" type="text" value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} /></Field>
          <Field label="Choose a page or collection" id="nq">
            <select id="nq" value={quickLinks.some((q) => q.href === f.href) ? f.href : ""} onChange={(e) => { if (e.target.value) setF({ ...f, href: e.target.value }); }}>
              <option value="">Custom link…</option>
              {quickLinks.map((q) => <option key={q.href} value={q.href}>{q.label} ({q.href})</option>)}
            </select>
          </Field>
          <Field label="Destination link *" id="nh" hint="Site path (e.g. /shop/men) or full https:// address">
            <input id="nh" type="text" value={f.href} onChange={(e) => setF({ ...f, href: e.target.value })} />
          </Field>
          {f.menu === "footer" && (
            <div className="adm-grid2">
              <Field label="Column heading *" id="ng"><input id="ng" type="text" value={f.group_label} onChange={(e) => setF({ ...f, group_label: e.target.value })} /></Field>
              <Field label="Column order" id="ngp"><input id="ngp" type="number" min="0" value={f.group_position} onChange={(e) => setF({ ...f, group_position: e.target.value })} /></Field>
            </div>
          )}
          <Field label="Order" id="np"><input id="np" type="number" min="0" value={f.position} onChange={(e) => setF({ ...f, position: e.target.value })} /></Field>
          <div className="adm-actions">
            <button className="adm-btn sec" onClick={() => setEdit(null)}>Cancel</button>
            <button className="adm-btn" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save"}</button>
          </div>
        </Modal>
      )}
    </>
  );
}
