"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { adminApi, errMsg, slugify, useApi, when } from "@/components/admin/api";
import { NavigationManager } from "@/components/admin/NavigationManager";
import { Badge, DataTable, Empty, ErrorBox, Field, Loading, Modal, PageHeader, Tabs, useConfirm, useToast } from "@/components/admin/ui";

interface P { id: string; slug: string; title: string; status: "draft" | "published" | "archived"; is_demo: boolean; updated_at: string; version: number }

export default function Pages() {
  const router = useRouter();
  const { data, error, loading, reload } = useApi<P[]>("/api/admin/content/pages");
  const toast = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useState<"pages" | "menus">("pages");
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function create() {
    if (!title.trim() || !slug) return setErr("Title and URL are required.");
    setBusy(true); setErr(null);
    const r = await adminApi("/api/admin/content/pages", { json: { slug, title: title.trim(), sections: [{ type: "title_block", kicker: "RICHCO", title: title.trim(), text: "Write an introduction." }] } });
    setBusy(false);
    if (!r.ok) return setErr(errMsg(r));
    router.push(`/admin/pages/${r.data.id}`);
  }
  async function del(p: P) {
    if (!(await confirm({ title: `Delete “${p.title}”?`, body: "Only unpublished pages can be deleted.", confirm: "Delete", danger: true }))) return;
    const r = await adminApi(`/api/admin/content/pages/${p.id}`, { method: "DELETE" });
    r.ok ? toast("Page deleted") : toast(errMsg(r), "bad");
    reload();
  }
  const edit = (p: P) => (p.slug === "home" ? "/admin/homepage" : `/admin/pages/${p.id}`);

  return (
    <>
      <PageHeader title="Pages & Menus" sub="Manage storefront pages and header, mobile, and footer links.">
        {tab === "pages" && <button className="adm-btn" onClick={() => { setCreating(true); setTitle(""); setSlug(""); setErr(null); }}>+ New page</button>}
      </PageHeader>
      <Tabs tabs={[["pages", "Pages"], ["menus", "Header, Mobile & Footer Menus"]]} value={tab} onChange={(k) => setTab(k as "pages" | "menus")} />
      {tab === "menus" ? <NavigationManager /> : loading ? <Loading /> : error ? <ErrorBox message={error} retry={reload} /> : (
        <DataTable rows={data ?? []} rowKey={(p) => p.id} empty={<Empty title="No pages" />}
          cols={[
            { key: "t", head: "Page", cell: (p) => <><Link href={edit(p)} style={{ fontWeight: 700 }}>{p.title}</Link><div className="adm-hint">/{p.slug === "home" ? "" : p.slug}</div></> },
            { key: "s", head: "Status", cell: (p) => <Badge value={p.status} /> },
            { key: "u", head: "Updated", cell: (p) => <span className="adm-hint">{when(p.updated_at)}</span> },
            { key: "a", head: "", cls: "act", cell: (p) => <><Link className="adm-btn sec sm" href={edit(p)}>Edit</Link>{p.status !== "published" && p.slug !== "home" && <button className="adm-btn ghost sm" style={{ color: "var(--a-bad)" }} onClick={() => del(p)}>Delete</button>}</> },
          ]} />
      )}
      {creating && (
        <Modal title="New page" onClose={() => setCreating(false)}>
          {err && <div className="adm-box bad" role="alert">{err}</div>}
          <Field label="Title" id="npt"><input id="npt" type="text" value={title} onChange={(e) => { setTitle(e.target.value); setSlug(slugify(e.target.value)); }} /></Field>
          <Field label="URL" id="nps" hint={`https://your-site/${slug || "…"} — auto-updates from title`}><input id="nps" type="text" value={slug} disabled readOnly /></Field>
          <div className="adm-actions"><button className="adm-btn sec" onClick={() => setCreating(false)}>Cancel</button><button className="adm-btn" disabled={busy} onClick={create}>{busy ? "Creating…" : "Create & edit"}</button></div>
        </Modal>
      )}
    </>
  );
}
