"use client";
import Link from "next/link";
import { useState } from "react";
import { imageUrl } from "@/lib/assets";
import { adminApi, errMsg, slugify, useApi } from "@/components/admin/api";
import { MediaField } from "@/components/admin/MediaField";
import { Badge, DataTable, Empty, ErrorBox, Field, Loading, Modal, PageHeader, useConfirm, useToast } from "@/components/admin/ui";

interface Coll {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  hero_path: string | null;
  mobile_hero_path: string | null;
  kind: "category" | "collection";
  status: "draft" | "published" | "archived";
  sort_order: number;
  seo_title: string | null;
  seo_description: string | null;
  version: number;
  is_demo: boolean;
  product_count?: number;
  tile_image?: string | null;
  mobile_tile_image?: string | null;
}

const blank = { name: "", slug: "", description: "", hero_path: "", mobile_hero_path: "", kind: "collection", sort_order: "0", seo_title: "", seo_description: "" };

function CollectionThumb({ path, name }: { path: string | null; name: string }) {
  const [broken, setBroken] = useState(false);
  if (!path) {
    return <div className="adm-thumb" style={{ display: "grid", placeItems: "center", color: "var(--a-muted)", fontSize: 11 }}>No img</div>;
  }
  if (broken) {
    return <div className="adm-thumb" style={{ display: "grid", placeItems: "center", color: "var(--a-bad)", fontSize: 10, textAlign: "center", padding: 2 }}>Broken</div>;
  }
  return <img className="adm-thumb" src={imageUrl(path)} alt={name} onError={() => setBroken(true)} />;
}

export default function Collections() {
  const { data, error, loading, reload } = useApi<Coll[]>("/api/admin/content/collections");
  const [edit, setEdit] = useState<(Coll | null) | "new">(null);
  const [f, setF] = useState(blank);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const confirm = useConfirm();

  const open = (c: Coll | "new") => {
    setEdit(c);
    setErr(null);
    setF(c === "new" ? blank : {
      name: c.name, slug: c.slug, description: c.description ?? "", hero_path: c.hero_path ?? c.tile_image ?? "",
      mobile_hero_path: c.mobile_hero_path ?? (c.mobile_tile_image && c.mobile_tile_image !== (c.hero_path ?? c.tile_image) ? c.mobile_tile_image : ""),
      kind: c.kind, sort_order: String(c.sort_order), seo_title: c.seo_title ?? "", seo_description: c.seo_description ?? "",
    });
  };

  async function save() {
    if (!f.name.trim()) return setErr("Name is required.");
    setBusy(true); setErr(null);
    const body = {
      slug: f.slug.trim() || slugify(f.name),
      name: f.name.trim(), description: f.description.trim() || null, hero_path: f.hero_path.trim() || null,
      mobile_hero_path: f.mobile_hero_path.trim() || null,
      kind: f.kind, sort_order: Number(f.sort_order) || 0, seo_title: f.seo_title.trim() || null, seo_description: f.seo_description.trim() || null,
    };
    const r = edit === "new"
      ? await adminApi("/api/admin/content/collections", { json: body })
      : await adminApi(`/api/admin/content/collections/${(edit as Coll).id}`, { method: "PUT", json: { ...body, version: (edit as Coll).version } });
    setBusy(false);
    if (!r.ok) return setErr(errMsg(r));
    toast("Collection saved");
    setEdit(null);
    reload();
  }

  async function status(c: Coll, s: Coll["status"]) {
    if (s !== "published" && c.status === "published" && !(await confirm({ title: `${s === "archived" ? "Archive" : "Unpublish"} “${c.name}”?`, body: "Its shop page will disappear and products stay assigned.", confirm: "Yes" }))) return;
    const r = await adminApi(`/api/admin/content/collections/${c.id}/status`, { json: { status: s, version: c.version } });
    r.ok ? toast("Updated") : toast(errMsg(r), "bad");
    reload();
  }

  async function del(c: Coll) {
    if (!(await confirm({ title: `Delete “${c.name}”?`, body: "Only empty, unpublished collections can be deleted.", confirm: "Delete", danger: true }))) return;
    const r = await adminApi(`/api/admin/content/collections/${c.id}`, { method: "DELETE" });
    r.ok ? toast("Deleted") : toast(errMsg(r), "bad");
    reload();
  }

  return (
    <>
      <PageHeader title="Collections" sub="Group products for the shop. A product can belong to several collections.">
        <button className="adm-btn" onClick={() => open("new")}>+ New collection</button>
      </PageHeader>
      {loading ? <Loading /> : error ? <ErrorBox message={error} retry={reload} /> : (
        <DataTable rows={data ?? []} rowKey={(c) => c.id} empty={<Empty title="No collections" body="Create your first collection." action={<button className="adm-btn" onClick={() => open("new")}>+ New collection</button>} />}
          cols={[
            {
              key: "n",
              head: "Collection",
              cell: (c) => (
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <CollectionThumb path={c.hero_path ?? c.tile_image ?? null} name={c.name} />
                  <div>
                    <b>{c.name}</b>
                    <div className="adm-hint">/shop/{c.slug}</div>
                  </div>
                </div>
              ),
            },
            { key: "k", head: "Type", cell: (c) => c.kind === "category" ? "Category" : "Collection" },
            {
              key: "pc",
              head: "Products",
              cls: "num",
              cell: (c) => <Link href={`/admin/products?collection=${c.id}`} style={{ fontWeight: 600 }}>{c.product_count ?? 0}</Link>,
            },
            { key: "s", head: "Status", cell: (c) => <Badge value={c.status} /> },
            { key: "o", head: "Order", cls: "num", cell: (c) => c.sort_order },
            {
              key: "a",
              head: "",
              cls: "act",
              cell: (c) => (
                <>
                  <button className="adm-btn sec sm" onClick={() => open(c)}>Edit</button>{" "}
                  {c.status !== "published" ? <button className="adm-btn gold sm" onClick={() => status(c, "published")}>Publish</button> : <button className="adm-btn sec sm" onClick={() => status(c, "draft")}>Unpublish</button>}
                  {c.status !== "archived" && <button className="adm-btn ghost sm" onClick={() => status(c, "archived")}>Archive</button>}
                  {c.status !== "published" && <button className="adm-btn ghost sm" style={{ color: "var(--a-bad)" }} onClick={() => del(c)}>Delete</button>}
                </>
              ),
            },
          ]} />
      )}
      {edit && (
        <Modal title={edit === "new" ? "New collection" : `Edit “${(edit as Coll).name}”`} onClose={() => setEdit(null)}>
          {err && <div className="adm-box bad" role="alert">{err}</div>}
          <Field label="Name *" id="cn"><input id="cn" type="text" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value, slug: slugify(e.target.value) })} /></Field>
          <div className="adm-grid2">
            <Field label="URL slug" id="cs" hint={`/shop/${f.slug || "…"} — auto-updates from name`}><input id="cs" type="text" value={f.slug} disabled readOnly /></Field>
            <Field label="Type" id="ck">
              <select id="ck" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
                <option value="category">Category</option>
                <option value="collection">Collection</option>
              </select>
            </Field>
          </div>
          <Field label="Description" id="cd" hint="Shown at the top of the shop page"><textarea id="cd" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
          <div className="adm-grid2">
            <MediaField label="Desktop cover image" hint="Shown on desktop homepage tiles and collection headers" value={f.hero_path} allowAnyBucket onChange={(v) => setF({ ...f, hero_path: v })} />
            <MediaField label="Mobile cover image (optional)" hint="Shown on mobile homepage tiles; uses desktop image if unset" value={f.mobile_hero_path} allowAnyBucket onChange={(v) => setF({ ...f, mobile_hero_path: v })} />
          </div>
          <div className="adm-grid2">
            <Field label="Sort order" id="co"><input id="co" type="number" min="0" value={f.sort_order} onChange={(e) => setF({ ...f, sort_order: e.target.value })} /></Field>
            <Field label="SEO title" id="ct"><input id="ct" type="text" value={f.seo_title} onChange={(e) => setF({ ...f, seo_title: e.target.value })} /></Field>
          </div>
          <Field label="SEO description" id="cx"><textarea id="cx" style={{ minHeight: 60 }} value={f.seo_description} onChange={(e) => setF({ ...f, seo_description: e.target.value })} /></Field>
          <div className="adm-actions"><button className="adm-btn sec" onClick={() => setEdit(null)}>Cancel</button><button className="adm-btn" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save"}</button></div>
        </Modal>
      )}
    </>
  );
}
