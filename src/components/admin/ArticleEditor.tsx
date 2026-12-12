"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import Markdown from "react-markdown";
import { adminApi, errMsg, useApi } from "./api";
import { MediaField } from "./MediaField";
import { Badge, ErrorBox, Field, Loading, PageHeader, useConfirm, useToast } from "./ui";

/* eslint-disable @typescript-eslint/no-explicit-any */
const FIELDS = ["title", "excerpt", "body_md", "cover_path", "card_path", "cover_alt", "author", "kicker", "published_at", "seo_title", "seo_description"] as const;
type F = Record<(typeof FIELDS)[number], string>;
const safeUrl = (u: string) => (/^(https?:|mailto:|\/(?!\/)|#)/i.test(u) ? u : "");

/** Markdown journal editor: draft/publish workflow, live (sanitised) preview identical to the storefront renderer's rules. */
export function ArticleEditor({ id }: { id: string }) {
  const { data, error, loading, reload } = useApi<{ row: any; draft: any }>(`/api/admin/content/articles/${id}`);
  const [f, setF] = useState<F | null>(null); const [dirty, setDirty] = useState(false); const [busy, setBusy] = useState(false); const [problem, setProblem] = useState<string | null>(null);
  const toast = useToast(); const confirm = useConfirm();
  useEffect(() => { if (!data) return; const src = { ...data.row, ...(data.draft ?? {}) }; setF(Object.fromEntries(FIELDS.map((k) => [k, k === "published_at" && typeof src[k] === "string" ? src[k].slice(0, 10) : (src[k] ?? "")])) as F); setDirty(false); }, [data]);
  useEffect(() => { const h = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); }; window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h); }, [dirty]);
  const set = (k: keyof F, v: string) => { setF((x) => (x ? { ...x, [k]: v } : x)); setDirty(true); setProblem(null); };

  async function save(): Promise<boolean> {
    if (!f) return false; setBusy(true); setProblem(null);
    const cur = await adminApi(`/api/admin/content/articles/${id}`);
    const nul = (s: string) => (s.trim() === "" ? null : s);
    const r = await adminApi(`/api/admin/content/articles/${id}`, { method: "PUT", json: { version: cur.data?.row?.version ?? data!.row.version, draft: { title: f.title, excerpt: nul(f.excerpt), body_md: f.body_md, cover_path: nul(f.cover_path), card_path: nul(f.card_path), cover_alt: nul(f.cover_alt), author: nul(f.author), kicker: nul(f.kicker), published_at: f.published_at.trim() ? `${f.published_at.trim()}T00:00:00.000Z` : null, seo_title: nul(f.seo_title), seo_description: nul(f.seo_description) } } });
    setBusy(false); if (!r.ok) { setProblem(errMsg(r)); return false; } toast("Draft saved"); setDirty(false); reload(); return true;
  }
  async function publish() {
    if (!(await save())) return; setBusy(true);
    const cur = await adminApi(`/api/admin/content/articles/${id}`);
    const r = await adminApi(`/api/admin/content/articles/${id}/publish`, { json: { version: cur.data.row.version } }); setBusy(false);
    r.ok ? (toast("Published — live on The Vault"), reload()) : setProblem(errMsg(r));
  }
  async function status(s: "draft" | "archived") {
    if (!(await confirm({ title: s === "draft" ? "Unpublish this article?" : "Archive this article?", confirm: "Yes", danger: true }))) return;
    const r = await adminApi(`/api/admin/content/articles/${id}/status`, { json: { status: s, version: data!.row.version } }); r.ok ? (toast("Updated"), reload()) : toast(errMsg(r), "bad");
  }
  async function discard() {
    if (!(await confirm({ title: "Discard the unpublished draft?", confirm: "Discard", danger: true }))) return;
    const r = await adminApi(`/api/admin/content/articles/${id}/draft`, { method: "DELETE" }); r.ok ? (toast("Draft discarded"), reload()) : toast(errMsg(r), "bad");
  }

  if (loading || !f) return error ? <ErrorBox message={error} retry={reload} /> : <><PageHeader title="Article" /><Loading /></>;
  const row = data!.row; const hasDraft = !!data!.draft;
  return (
    <>
      <PageHeader title={f.title || "Article"} sub={`/article/${row.slug}`}>
        <Link className="adm-btn sec" href="/admin/journal">← All articles</Link>
        <a className="adm-btn sec" target="_blank" rel="noreferrer" href={`/api/preview?path=/article/${row.slug}`}>Preview ↗</a>
        <button className="adm-btn" disabled={busy || !dirty} onClick={save}>Save draft</button><button className="adm-btn gold" disabled={busy} onClick={publish}>{row.status === "published" ? "Publish changes" : "Publish"}</button>
      </PageHeader>
      <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}><Badge value={row.status} />{hasDraft && <Badge value="draft" label="unpublished draft" />}{dirty && <Badge value="draft" label="unsaved" />}
        {hasDraft && <button className="adm-btn ghost sm" onClick={discard}>Discard draft</button>}{row.status === "published" && <button className="adm-btn ghost sm" onClick={() => status("draft")}>Unpublish</button>}{row.status !== "archived" && <button className="adm-btn ghost sm" onClick={() => status("archived")}>Archive</button>}</div>
      {problem && <div className="adm-box bad" role="alert">{problem}</div>}
      <div className="adm-card">
        <div className="adm-grid2"><Field label="Title" id="t"><input id="t" type="text" value={f.title} onChange={(e) => set("title", e.target.value)} /></Field><Field label="Kicker" id="k" hint="Small label, e.g. GUIDE"><input id="k" type="text" value={f.kicker} onChange={(e) => set("kicker", e.target.value)} /></Field></div>
        <Field label="Listing headline" id="e" hint="Shown on The Vault cards; defaults to the title"><input id="e" type="text" value={f.excerpt} onChange={(e) => set("excerpt", e.target.value)} /></Field>
        <div className="adm-grid2">
          <MediaField label="Main article image" hint="Shown at the top of the article page" value={f.cover_path} onChange={(v) => set("cover_path", v)} large />
          <MediaField label="Listing card image (optional)" hint="Shown on The Vault grid; defaults to main image" value={f.card_path} onChange={(v) => set("card_path", v)} large />
        </div>
        <div className="adm-grid3">
          <Field label="Image description (alt text)" id="ca"><input id="ca" type="text" value={f.cover_alt} onChange={(e) => set("cover_alt", e.target.value)} /></Field>
          <Field label="Author" id="au"><input id="au" type="text" value={f.author} onChange={(e) => set("author", e.target.value)} /></Field>
          <Field label="Publication date" id="pd" hint="Shown on The Vault & article page"><input id="pd" type="date" value={f.published_at} onChange={(e) => set("published_at", e.target.value)} /></Field>
        </div>
      </div>
      <div className="adm-split">
        <div className="adm-card"><h2>Body (Markdown)</h2><textarea aria-label="Article body" style={{ minHeight: 360, fontFamily: "ui-monospace,Consolas,monospace", fontSize: 13 }} value={f.body_md} onChange={(e) => set("body_md", e.target.value)} />
          <p className="adm-hint">Use # headings, **bold**, *italic*, - lists and [links](https://…). Raw HTML, scripts and images are not allowed.</p></div>
        <div className="adm-card"><h2>Preview</h2><div style={{ lineHeight: 1.7 }} data-testid="md-preview"><Markdown urlTransform={safeUrl} skipHtml disallowedElements={["img", "iframe", "script"]}>{f.body_md}</Markdown></div></div>
      </div>
      <div className="adm-card"><h2>SEO</h2><div className="adm-grid2"><Field label="SEO title" id="st"><input id="st" type="text" value={f.seo_title} onChange={(e) => set("seo_title", e.target.value)} /></Field><Field label="Meta description" id="sd"><input id="sd" type="text" value={f.seo_description} onChange={(e) => set("seo_description", e.target.value)} /></Field></div></div>
    </>
  );
}