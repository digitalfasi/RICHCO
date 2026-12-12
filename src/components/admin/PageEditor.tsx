"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { adminApi, errMsg, useApi } from "./api";
import { SECTION_TEMPLATES, sectionLabel } from "./sectionTemplates";
import { SectionEditor } from "./SectionEditor";
import { HERO_TITLE_MAX } from "@/lib/cms/sections";
import { Badge, ErrorBox, Field, Loading, PageHeader, useConfirm, useToast } from "./ui";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Sec = Record<string, any>;
const grouping = (s: Sec) => (!("variant" in s) ? "" : s.variant === "desktop" || s.variant === "rail" ? "desktop" : "mobile");

/** Edits a CMS page as a DRAFT (sections list: add / reorder / duplicate / remove), then publishes atomically. Used for Homepage and all pages. */
export function PageEditor({ id, home = false }: { id: string; home?: boolean }) {
  const { data, error, loading, reload } = useApi<{ row: any; draft: any }>(`/api/admin/content/pages/${id}`);
  const prods = useApi<{ products: { slug: string }[] }>("/api/admin/products?pageSize=100"); const cols = useApi<{ slug: string }[]>("/api/admin/content/collections");
  const [title, setTitle] = useState(""); const [seoT, setSeoT] = useState(""); const [seoD, setSeoD] = useState(""); const [sections, setSections] = useState<Sec[]>([]);
  const [open, setOpen] = useState<number | null>(null); const [dirty, setDirty] = useState(false); const [busy, setBusy] = useState(false); const [problem, setProblem] = useState<string | null>(null); const [add, setAdd] = useState(""); const [sameTitle, setSameTitle] = useState(false);
  const toast = useToast(); const confirm = useConfirm();

  useEffect(() => {
    if (!data) return; const src = data.draft ?? data.row;
    setTitle(src.title ?? data.row.title); setSeoT(("seo_title" in src ? src.seo_title : data.row.seo_title) ?? ""); setSeoD(("seo_description" in src ? src.seo_description : data.row.seo_description) ?? "");
    setSections(JSON.parse(JSON.stringify(src.sections ?? data.row.sections ?? []))); setDirty(false);
  }, [data]);
  useEffect(() => { const h = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); }; window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h); }, [dirty]);

  const edit = (fn: (s: Sec[]) => Sec[]) => { setSections(fn); setDirty(true); setProblem(null); };
  /** While "Use the same title for mobile" is ticked, editing the DESKTOP hero title mirrors it into the mobile hero title. Nothing else is touched. */
  const syncHeroBanner0 = (v: Sec): Sec => {
    if (v.type !== "hero" || !Array.isArray(v.banners) || v.banners.length === 0) return v;
    const b0 = { ...v.banners[0], title: v.title, kicker: v.kicker, text: v.text, alt: v.alt, buttons: v.buttons, ...(v.variant === "desktop" ? { image: v.image } : { mobile_image: v.image }) };
    return { ...v, banners: [b0, ...v.banners.slice(1)] };
  };
  const isHero = (x: Sec, v: string) => x.type === "hero" && x.variant === v;
  const syncMobile = (a: Sec[], changed: number): Sec[] => (sameTitle && isHero(a[changed], "desktop") ? a.map((x) => (isHero(x, "mobile") ? syncHeroBanner0({ ...x, title: a[changed].title }) : x)) : a);
  async function toggleSame(on: boolean) {
    if (!on) return setSameTitle(false);                       // unticking just stops mirroring; the mobile title is left exactly as it is
    const d = sections.find((x) => isHero(x, "desktop")), m = sections.find((x) => isHero(x, "mobile"));
    if (!d || !m) return toast("This page needs both a desktop and a mobile hero.", "bad");
    if (m.title && m.title !== d.title && !(await confirm({ title: "Replace the mobile hero title?", body: `The mobile title “${m.title}” will be replaced by the desktop title “${d.title}”, and will follow it while this box is ticked. Nothing else changes.`, confirm: "Replace mobile title" }))) return;
    setSameTitle(true); edit((a) => a.map((x) => (isHero(x, "mobile") ? { ...x, title: d.title } : x)));
  }
  const move = (i: number, d: number) => edit((s) => { const a = [...s]; const j = i + d; if (j < 0 || j >= a.length) return a; [a[i], a[j]] = [a[j], a[i]]; return a; });

  async function saveDraft(): Promise<boolean> {
    const bad = sections.find((x) => x.type === "hero" && (String(x.title ?? "").trim().length === 0 || String(x.title).trim().length > HERO_TITLE_MAX));
    if (bad) { setProblem(`The ${bad.variant} hero title must be 1–${HERO_TITLE_MAX} characters.`); return false; }
    setBusy(true); setProblem(null);
    const cur = await adminApi(`/api/admin/content/pages/${id}`);
    const r = await adminApi(`/api/admin/content/pages/${id}`, { method: "PUT", json: { version: cur.data?.row?.version ?? data!.row.version, draft: { title, seo_title: seoT || null, seo_description: seoD || null, sections } } });
    setBusy(false); if (!r.ok) { setProblem(errMsg(r)); return false; }
    toast("Draft saved"); setDirty(false); reload(); return true;
  }
  async function publish() {
    if (!(await saveDraft())) return; setBusy(true);
    const cur = await adminApi(`/api/admin/content/pages/${id}`);
    const r = await adminApi(`/api/admin/content/pages/${id}/publish`, { json: { version: cur.data.row.version } });
    setBusy(false); if (!r.ok) return setProblem(errMsg(r)); toast("Published — live on the storefront"); reload();
  }
  async function discard() {
    if (!(await confirm({ title: "Discard the unpublished draft?", body: "The live page stays as it is.", confirm: "Discard draft", danger: true }))) return;
    const r = await adminApi(`/api/admin/content/pages/${id}/draft`, { method: "DELETE" }); r.ok ? (toast("Draft discarded"), reload()) : toast(errMsg(r), "bad");
  }
  async function setStatus(s: "draft" | "archived") {
    if (!(await confirm({ title: s === "draft" ? "Unpublish this page?" : "Archive this page?", body: "Visitors will get a “not found” page until it is published again.", confirm: "Yes", danger: true }))) return;
    const r = await adminApi(`/api/admin/content/pages/${id}/status`, { json: { status: s, version: data!.row.version } }); r.ok ? (toast("Updated"), reload()) : toast(errMsg(r), "bad");
  }

  if (loading) return <><PageHeader title={home ? "Homepage" : "Page"} /><Loading /></>;
  if (error || !data) return <><PageHeader title="Page" /><ErrorBox message={error ?? "Not found"} retry={reload} /></>;
  const row = data.row; const hasDraft = !!data.draft;
  const slugList = prods.data?.products.map((p) => p.slug) ?? []; const colList = cols.data?.map((c) => c.slug) ?? [];

  return (
    <>
      <PageHeader title={home ? "Homepage" : title || "Page"} sub={home ? "Hero, showcases, collections and promos. Desktop and mobile versions are edited separately." : `/${row.slug}`}>
        {!home && <Link className="adm-btn sec" href="/admin/pages">← All pages</Link>}
        <a className="adm-btn sec" target="_blank" rel="noreferrer" href={`/api/preview?path=${row.slug === "home" ? "/" : "/" + row.slug}`}>Preview draft ↗</a>
        <button className="adm-btn" disabled={busy || !dirty} onClick={saveDraft}>{busy ? "Saving…" : "Save draft"}</button>
        <button className="adm-btn gold" disabled={busy || (!dirty && !hasDraft && row.status === "published")} onClick={publish}>{row.status === "published" ? "Publish changes" : "Publish page"}</button>
      </PageHeader>
      <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}><Badge value={row.status} />{hasDraft && <Badge value="draft" label="unpublished draft" />}{dirty && <Badge value="draft" label="unsaved edits" />}
        {hasDraft && <button className="adm-btn ghost sm" onClick={discard}>Discard draft</button>}
        {!home && row.status === "published" && <button className="adm-btn ghost sm" onClick={() => setStatus("draft")}>Unpublish</button>}{!home && row.status !== "archived" && <button className="adm-btn ghost sm" onClick={() => setStatus("archived")}>Archive</button>}</div>
      {problem && <div className="adm-box bad" role="alert">{problem}</div>}

      <div className="adm-card"><h2>Page details</h2>
        <Field label="Page title" id="pt"><input id="pt" type="text" value={title} onChange={(e) => { setTitle(e.target.value); setDirty(true); }} /></Field>
        <div className="adm-grid2"><Field label="SEO title" id="pst"><input id="pst" type="text" value={seoT} onChange={(e) => { setSeoT(e.target.value); setDirty(true); }} /></Field><Field label="SEO description" id="psd"><input id="psd" type="text" value={seoD} onChange={(e) => { setSeoD(e.target.value); setDirty(true); }} /></Field></div></div>

      <h2 style={{ margin: "20px 0 10px" }}>Sections ({sections.length})</h2>
      {sections.length === 0 && <div className="adm-box info">This page has no sections yet. Add one below.</div>}
      {sections.map((s, i) => {
        const g = grouping(s), prev = i > 0 ? grouping(sections[i - 1]) : "";
        return (
          <div key={i}>
            {home && g && g !== prev && <div className="adm-hint" style={{ margin: "14px 0 6px", fontWeight: 700 }}>{g === "desktop" ? "▸ DESKTOP & TABLET LAYOUT" : "▸ MOBILE LAYOUT"}</div>}
            <div className="adm-sec">
              <header>
                <button type="button" className="adm-tg" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
                  <span style={{ color: "var(--a-muted)" }} aria-hidden>{open === i ? "▾" : "▸"}</span><b>{i + 1}. {sectionLabel(s)}</b><span className="adm-hint">{String(s.heading ?? s.title ?? s.kicker ?? "").slice(0, 38)}</span></button>
                <span style={{ display: "flex", gap: 4 }}>
                  <button className="adm-btn sec sm" aria-label={`Move section ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button><button className="adm-btn sec sm" aria-label={`Move section ${i + 1} down`} disabled={i === sections.length - 1} onClick={() => move(i, 1)}>↓</button>
                  <button className="adm-btn sec sm" onClick={() => edit((a) => [...a.slice(0, i + 1), JSON.parse(JSON.stringify(s)), ...a.slice(i + 1)])}>Duplicate</button>
                  <button className="adm-btn ghost sm" style={{ color: "var(--a-bad)" }} onClick={async () => { if (await confirm({ title: `Remove section ${i + 1}?`, body: "You can still discard the draft to undo.", confirm: "Remove", danger: true })) { edit((a) => a.filter((_, j) => j !== i)); setOpen(null); } }}>Remove</button></span>
              </header>
              {open === i && <div>{home && isHero(s, "desktop") && <label className="adm-chk" style={{ marginBottom: 12 }}><input type="checkbox" checked={sameTitle} onChange={(e) => void toggleSame(e.target.checked)} />Use the same title for mobile</label>}{home && isHero(s, "mobile") && sameTitle && <div className="adm-hint" style={{ marginBottom: 10 }}>The mobile title follows the desktop title while “Use the same title for mobile” is ticked (Hero banner (desktop)).</div>}<SectionEditor value={s} path={`s${i}`} products={slugList} collections={colList} onChange={(v) => edit((a) => syncMobile(a.map((x, j) => (j === i ? syncHeroBanner0(v) : x)), i))} /></div>}
            </div>
          </div>);
      })}
      <div className="adm-card" style={{ marginTop: 14 }}><h3>Add a section</h3>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <select aria-label="Section type" value={add} onChange={(e) => setAdd(e.target.value)} style={{ maxWidth: 360 }}><option value="">Choose a section type…</option>{Object.entries(SECTION_TEMPLATES).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}</select>
          <button className="adm-btn gold" disabled={!add} onClick={() => { edit((a) => [...a, SECTION_TEMPLATES[add].make()]); setOpen(sections.length); setAdd(""); }}>+ Add section</button></div></div>
    </>
  );
}