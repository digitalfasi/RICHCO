"use client";
import { useState } from "react";
import { useApi, when } from "@/components/admin/api";
import { Badge, DataTable, Empty, ErrorBox, Loading, Modal, PageHeader, Pagination, useRole } from "@/components/admin/ui";

interface A { id: number; created_at: string; actor_email: string | null; action: "INSERT" | "UPDATE" | "DELETE"; table_name: string; row_key: string | null; old_data: Record<string, unknown> | null; new_data: Record<string, unknown> | null }

const TABLE_LABELS: Record<string, string> = {
  products: "Products",
  product_variants: "Size options",
  collections: "Collections",
  product_collections: "Product collections",
  pages: "Pages",
  journal_articles: "Journal articles",
  banners: "Announcement bar",
  navigation_items: "Menu links",
  settings: "Settings",
  user_roles: "Team & roles",
  media_assets: "Media library",
};

function changedKeys(a: A): string[] {
  if (!a.old_data || !a.new_data) return [];
  const keys = new Set([...Object.keys(a.old_data), ...Object.keys(a.new_data)]);
  return [...keys].filter((k) => k !== "updated_at" && k !== "version" && JSON.stringify(a.old_data?.[k]) !== JSON.stringify(a.new_data?.[k]));
}

export default function Audit() {
  const role = useRole();
  const [table, setTable] = useState("");
  const [action, setAction] = useState("");
  const [page, setPage] = useState(1);
  const [sel, setSel] = useState<A | null>(null);
  const { data, error, loading, reload } = useApi<{ items: A[]; total: number }>(
    role === "admin" ? `/api/admin/audit?page=${page}&pageSize=25${table ? `&table=${table}` : ""}${action ? `&action=${action}` : ""}` : null,
  );
  if (role !== "admin") return <><PageHeader title="Activity Log" /><div className="adm-box bad">Only administrators can view the activity log.</div></>;

  const diff = sel ? changedKeys(sel) : [];
  return (
    <>
      <PageHeader title="Activity Log" sub="Every change to catalogue, content, settings, and team roles." />
      <div className="adm-bar">
        <select aria-label="Filter area" value={table} onChange={(e) => { setTable(e.target.value); setPage(1); }}>
          <option value="">All areas</option>
          {Object.entries(TABLE_LABELS).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
        </select>
        <select aria-label="Filter action" value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }}>
          <option value="">All actions</option>
          <option value="INSERT">Created</option>
          <option value="UPDATE">Updated</option>
          <option value="DELETE">Deleted</option>
        </select>
      </div>
      {loading ? <Loading /> : error ? <ErrorBox message={error} retry={reload} /> : (
        <>
          <DataTable rows={data?.items ?? []} rowKey={(r) => String(r.id)} empty={<Empty title="No activity entries" />}
            cols={[
              { key: "t", head: "When", cell: (r) => <span className="adm-hint">{when(r.created_at)}</span> },
              { key: "a", head: "Who", cell: (r) => r.actor_email ?? <span className="adm-hint">system</span> },
              { key: "x", head: "Action", cell: (r) => <Badge value={r.action === "INSERT" ? "published" : r.action === "DELETE" ? "archived" : "draft"} label={r.action === "INSERT" ? "created" : r.action === "DELETE" ? "deleted" : "updated"} /> },
              { key: "b", head: "Area", cell: (r) => TABLE_LABELS[r.table_name] ?? r.table_name.replace(/_/g, " ") },
              { key: "k", head: "Item", cell: (r) => <span className="adm-hint">{String(r.new_data?.name ?? r.new_data?.title ?? r.new_data?.label ?? r.old_data?.name ?? r.old_data?.title ?? (r.row_key?.slice(0, 12) || "—"))}</span> },
              { key: "d", head: "", cls: "act", cell: (r) => <button className="adm-btn sec sm" onClick={() => setSel(r)}>Details</button> },
            ]} />
          <Pagination page={page} pageSize={25} total={data?.total ?? 0} onPage={setPage} />
        </>
      )}
      {sel && (
        <Modal title={`${sel.action.toLowerCase()} · ${TABLE_LABELS[sel.table_name] ?? sel.table_name}`} onClose={() => setSel(null)} wide>
          <p className="adm-hint">{when(sel.created_at)} · {sel.actor_email ?? "system"}</p>
          {diff.length > 0 && <div className="adm-box info">Changed fields: <b>{diff.join(", ")}</b></div>}
          <div className="adm-split">
            <div><h3>Before</h3><div className="adm-code">{sel.old_data ? JSON.stringify(sel.old_data, null, 2) : "—"}</div></div>
            <div><h3>After</h3><div className="adm-code">{sel.new_data ? JSON.stringify(sel.new_data, null, 2) : "—"}</div></div>
          </div>
          <div className="adm-actions"><button className="adm-btn sec" onClick={() => setSel(null)}>Close</button></div>
        </Modal>
      )}
    </>
  );
}
