"use client";
import { useState } from "react";
import { adminApi, errMsg, useApi, when } from "@/components/admin/api";
import { HeroBannerManager } from "@/components/admin/HeroBannerManager";
import { PageEditor } from "@/components/admin/PageEditor";
import { Badge, ErrorBox, Field, Loading, Modal, PageHeader, Tabs, useConfirm, useToast } from "@/components/admin/ui";

interface B { id: string; placement: string; message: string; link_href: string | null; status: "draft" | "published" | "archived"; position: number; starts_at: string | null; ends_at: string | null; version: number }
const PLACEMENTS: Record<string, string> = { topbar_left: "Top bar — left message", topbar_right: "Top bar — right message" };

function AnnouncementBar() {
  const { data, error, loading, reload } = useApi<B[]>("/api/admin/content/banners");
  const toast = useToast();
  const confirm = useConfirm();
  const [edit, setEdit] = useState<B | "new" | null>(null);
  const [f, setF] = useState({ placement: "topbar_left", message: "", link_href: "", position: "0", status: "published", starts_at: "", ends_at: "" });
  const [err, setErr] = useState<string | null>(null);

  const open = (b: B | "new") => {
    setEdit(b); setErr(null);
    setF(b === "new"
      ? { placement: "topbar_left", message: "", link_href: "", position: "0", status: "published", starts_at: "", ends_at: "" }
      : { placement: b.placement, message: b.message, link_href: b.link_href ?? "", position: String(b.position), status: b.status, starts_at: b.starts_at?.slice(0, 16) ?? "", ends_at: b.ends_at?.slice(0, 16) ?? "" });
  };
  async function save() {
    if (!f.message.trim()) return setErr("Message is required.");
    const body = { placement: f.placement, message: f.message.trim(), link_href: f.link_href.trim() || null, position: Number(f.position) || 0, status: f.status, starts_at: f.starts_at ? new Date(f.starts_at).toISOString() : null, ends_at: f.ends_at ? new Date(f.ends_at).toISOString() : null };
    const r = edit === "new" ? await adminApi("/api/admin/content/banners", { json: body }) : await adminApi(`/api/admin/content/banners/${(edit as B).id}`, { method: "PUT", json: { ...body, version: (edit as B).version } });
    if (!r.ok) return setErr(errMsg(r));
    toast("Announcement saved"); setEdit(null); reload();
  }
  async function del(b: B) {
    if (!(await confirm({ title: "Delete this announcement?", confirm: "Delete", danger: true }))) return;
    const r = await adminApi(`/api/admin/content/banners/${b.id}`, { method: "DELETE" });
    r.ok ? toast("Deleted") : toast(errMsg(r), "bad"); reload();
  }
  const rows = (data ?? []).filter((b) => b.placement === "topbar_left" || b.placement === "topbar_right");

  return (
    <div className="adm-card">
      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 10 }}>
        <div>
          <h2 style={{ marginBottom: 2 }}>Announcement bar</h2>
          <p className="adm-hint" style={{ margin: 0 }}>The thin bar above the store header. With no left message, the free-shipping offer from Settings is shown automatically when configured.</p>
        </div>
        <button className="adm-btn gold sm" onClick={() => open("new")}>+ Add message</button>
      </div>
      {loading ? <Loading /> : error ? <ErrorBox message={error} retry={reload} /> : rows.length === 0 ? <div className="adm-hint">No announcement messages.</div> : (
        <table className="adm-t"><tbody>{rows.map((b) => (
          <tr key={b.id}>
            <td><b>{PLACEMENTS[b.placement] ?? b.placement}</b><div>{b.message}</div><div className="adm-hint">{b.starts_at ? `from ${when(b.starts_at)} ` : ""}{b.ends_at ? `until ${when(b.ends_at)}` : ""}</div></td>
            <td><Badge value={b.status} /></td>
            <td className="act"><button className="adm-btn sec sm" onClick={() => open(b)}>Edit</button> <button className="adm-btn ghost sm" style={{ color: "var(--a-bad)" }} onClick={() => del(b)}>Delete</button></td>
          </tr>
        ))}</tbody></table>
      )}
      {edit && (
        <Modal title={edit === "new" ? "Add announcement" : "Edit announcement"} onClose={() => setEdit(null)}>
          {err && <div className="adm-box bad" role="alert">{err}</div>}
          <div className="adm-grid2">
            <Field label="Placement" id="bp"><select id="bp" value={f.placement} onChange={(e) => setF({ ...f, placement: e.target.value })}>{Object.entries(PLACEMENTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
            <Field label="Status" id="bs"><select id="bs" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="published">Published</option><option value="draft">Draft</option><option value="archived">Archived</option></select></Field>
          </div>
          <Field label="Message *" id="bm"><input id="bm" type="text" maxLength={300} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /></Field>
          <Field label="Link (optional)" id="bl"><input id="bl" type="text" value={f.link_href} onChange={(e) => setF({ ...f, link_href: e.target.value })} placeholder="/shop/all" /></Field>
          <div className="adm-grid3">
            <Field label="Starts" id="b1"><input id="b1" type="datetime-local" value={f.starts_at} onChange={(e) => setF({ ...f, starts_at: e.target.value })} /></Field>
            <Field label="Ends" id="b2"><input id="b2" type="datetime-local" value={f.ends_at} onChange={(e) => setF({ ...f, ends_at: e.target.value })} /></Field>
            <Field label="Order" id="b3"><input id="b3" type="number" min="0" value={f.position} onChange={(e) => setF({ ...f, position: e.target.value })} /></Field>
          </div>
          <div className="adm-actions"><button className="adm-btn sec" onClick={() => setEdit(null)}>Cancel</button><button className="adm-btn" onClick={save}>Save</button></div>
        </Modal>
      )}
    </div>
  );
}

export default function Homepage() {
  const [tab, setTab] = useState<"banners" | "announcement" | "sections">("banners");
  const { data, error, loading, reload } = useApi<{ id: string; slug: string }[]>("/api/admin/content/pages");
  if (loading) return <Loading />;
  if (error) return <ErrorBox message={error} retry={reload} />;
  const home = data?.find((p) => p.slug === "home");
  if (!home) return <div className="adm-box warn">The homepage record does not exist yet. Create a page with the URL “home” in Pages.</div>;
  return (
    <>
      <PageHeader title="Homepage & Banners" sub="Manage up to 7 storefront hero banners, the announcement bar, and homepage sections." />
      <Tabs tabs={[["banners", "Homepage Banners (up to 7)"], ["announcement", "Announcement Bar"], ["sections", "All Sections"]]} value={tab} onChange={(k) => setTab(k as typeof tab)} />
      {tab === "banners" && <HeroBannerManager homeId={home.id} />}
      {tab === "announcement" && <AnnouncementBar />}
      {tab === "sections" && <PageEditor id={home.id} home />}
    </>
  );
}
