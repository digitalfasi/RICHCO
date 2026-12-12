"use client";
import { useState } from "react";
import { adminApi, errMsg, useApi, when } from "@/components/admin/api";
import { Badge, DataTable, Empty, ErrorBox, Loading, PageHeader, Pagination, useConfirm, useDebounced, useRole, useToast } from "@/components/admin/ui";

interface U { id: string; email: string | null; phone: string | null; phone_verified: boolean; full_name: string | null; role: "admin" | "staff" | "customer"; verified: boolean; created_at: string; last_sign_in_at: string | null }

export default function Users() {
  const role = useRole(); const [q, setQ] = useState(""); const dq = useDebounced(q); const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useApi<{ users: U[]; total: number }>(role === "admin" ? `/api/admin/users?page=${page}&pageSize=25&q=${encodeURIComponent(dq)}` : null);
  const toast = useToast(); const confirm = useConfirm(); const [pending, setPending] = useState<Record<string, string>>({});
  if (role !== "admin") return <><PageHeader title="Users & Roles" /><div className="adm-box bad">Only administrators can manage users and roles.</div></>;

  async function apply(u: U) {
    const to = pending[u.id]; if (!to || to === u.role) return;
    if (!(await confirm({ title: `Change role for ${u.email ?? u.phone ?? u.id}?`, body: `${u.role} → ${to}. ${to === "admin" ? "Admins have full access, including user management." : to === "staff" ? "Staff can manage products, content and inventory, but not users or restricted settings." : "They will lose all admin/staff access immediately."}`, confirm: "Change role", danger: to === "admin" }))) return;
    const r = await adminApi(`/api/admin/users/${u.id}/role`, { method: "PUT", json: { role: to } });
    r.ok ? toast("Role updated") : toast(errMsg(r), "bad"); setPending((p) => { const n = { ...p }; delete n[u.id]; return n; }); reload();
  }
  return (
    <>
      <PageHeader title="Users & Roles" sub="Customers register themselves; promote trusted people to Staff or Admin here." />
      <div className="adm-box info"><b>Admin</b>: everything, including users and restricted settings. <b>Staff</b>: products, images, collections, inventory, content and orders — not roles, security or shipping/GST/returns settings. Changes are enforced by the database and recorded in the audit log.</div>
      <div className="adm-bar"><input type="search" aria-label="Search users" placeholder="Search by email or mobile…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></div>
      {loading ? <Loading /> : error ? <ErrorBox message={error} retry={reload} /> : (
        <>
          <DataTable rows={data?.users ?? []} rowKey={(u) => u.id} empty={<Empty title="No users found" />}
            cols={[
              { key: "e", head: "User", cell: (u) => <><b>{u.email ?? u.phone ?? "—"}</b><div className="adm-hint">{u.full_name ?? "—"}{u.email && u.phone ? ` · ${u.phone}` : ""} {u.phone_verified && <Badge value="paid" label="mobile verified" />} {!u.verified && <Badge value="draft" label="unverified" />}</div></> },
              { key: "r", head: "Role", cell: (u) => <Badge value={u.role} /> },
              { key: "l", head: "Last sign-in", cell: (u) => <span className="adm-hint">{when(u.last_sign_in_at)}</span> },
              { key: "c", head: "Joined", cell: (u) => <span className="adm-hint">{when(u.created_at)}</span> },
              { key: "a", head: "Change role", cls: "act", cell: (u) => (<><select aria-label={`Role for ${u.email ?? u.phone ?? u.id}`} style={{ width: "auto" }} value={pending[u.id] ?? u.role} onChange={(e) => setPending({ ...pending, [u.id]: e.target.value })}><option value="customer">Customer</option><option value="staff">Staff</option><option value="admin">Admin</option></select>{" "}
                <button className="adm-btn sm" disabled={!pending[u.id] || pending[u.id] === u.role} onClick={() => apply(u)}>Apply</button></>) },
            ]} />
          <Pagination page={page} pageSize={25} total={data?.total ?? 0} onPage={setPage} />
        </>
      )}
    </>
  );
}