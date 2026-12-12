"use client";
import { useState } from "react";
import { adminApi, errMsg, useApi, when } from "@/components/admin/api";
import { Badge, DataTable, Empty, ErrorBox, Loading, PageHeader, Pagination, useRole, useToast } from "@/components/admin/ui";

interface E { id: string; to_email: string; template: string; subject: string; status: "pending" | "sent" | "failed" | "not_sent"; attempts: number; last_error: string | null; created_at: string; sent_at: string | null }

export default function Emails() {
  const [status, setStatus] = useState(""); const [page, setPage] = useState(1); const role = useRole(); const toast = useToast();
  const { data, error, loading, reload } = useApi<{ emails: E[]; total: number; provider: { mode: string; live: boolean } }>(`/api/admin/emails?page=${page}&pageSize=25${status ? `&status=${status}` : ""}`);
  async function retry(e: E) { const r = await adminApi(`/api/admin/emails/${e.id}/retry`, { json: {} }); r.ok ? toast(r.data.result === "sent" ? "Sent" : r.data.result === "not_sent" ? "Still not sent — no email provider configured" : "Failed — will retry later", r.data.result === "sent" ? "ok" : "bad") : toast(errMsg(r), "bad"); reload(); }
  async function maintenance() { const r = await adminApi("/api/admin/maintenance", { json: {} }); r.ok ? toast(`Expired ${r.data.expired} unpaid order(s); ${r.data.emails.sent} email(s) sent`) : toast(errMsg(r), "bad"); reload(); }
  return (
    <>
      <PageHeader title="Emails" sub="Every transactional email is recorded here before delivery.">{role === "admin" && <button className="adm-btn sec" onClick={maintenance}>Run maintenance</button>}</PageHeader>
      {data && (data.provider.live ? <div className="adm-box ok">Email provider: <b>Resend</b> (live). Failed messages are retried automatically with back-off.</div>
        : <div className="adm-box warn"><b>No email provider is active</b> (mode: {data.provider.mode}). Messages are recorded as <b>not sent</b> and are never delivered. Set <code>EMAIL_MODE=resend</code>, <code>RESEND_API_KEY</code> and a verified sender in the environment to enable sending.</div>)}
      <div className="adm-bar"><select aria-label="Filter status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">All</option><option value="sent">Sent</option><option value="not_sent">Not sent</option><option value="failed">Failed</option><option value="pending">Pending</option></select></div>
      {loading ? <Loading /> : error ? <ErrorBox message={error} retry={reload} /> : (
        <>
          <DataTable rows={data?.emails ?? []} rowKey={(e) => e.id} empty={<Empty title="No emails yet" body="Order emails appear here." />}
            cols={[
              { key: "t", head: "Template", cell: (e) => <><b>{e.template.replace(/_/g, " ")}</b><div className="adm-hint">{e.subject}</div></> }, { key: "to", head: "To", cell: (e) => e.to_email },
              { key: "s", head: "Status", cell: (e) => <><Badge value={e.status} label={e.status.replace("_", " ")} />{e.last_error && <div className="adm-hint">{e.last_error}</div>}</> },
              { key: "a", head: "Attempts", cls: "num", cell: (e) => e.attempts }, { key: "c", head: "Created", cell: (e) => <span className="adm-hint">{when(e.created_at)}</span> },
              { key: "r", head: "", cls: "act", cell: (e) => e.status !== "sent" && <button className="adm-btn sec sm" onClick={() => retry(e)}>Retry</button> },
            ]} />
          <Pagination page={page} pageSize={25} total={data?.total ?? 0} onPage={setPage} />
        </>
      )}
    </>
  );
}