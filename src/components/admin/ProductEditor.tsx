"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { imageUrl } from "@/lib/assets";
import { resolveProductPayment, resolveProductReturnExchange, resolveProductShipping } from "@/lib/policy";
import type { PublicSettings } from "@/lib/types";
import { adminApi, errMsg, fromPaise, slugify, toPaise, useApi } from "./api";
import { MediaPicker } from "./MediaPicker";
import { ProductSizeGuideTab } from "./ProductSizeGuideTab";
import { Badge, ErrorBox, Field, Loading, PageHeader, Tabs, useConfirm, useToast } from "./ui";

interface Img { storage_path: string; alt_text: string; is_hero: boolean; is_hover: boolean; is_card: boolean }
interface Var { size_label: string; sku: string; price_override: string; is_active: boolean; quantity: string; existing: boolean }
interface Form {
  slug: string; name: string; gender: "men" | "women" | "unisex"; style: string; color: string; badge: string; description: string; material: string; occasion: string;
  price: string; compare: string; is_featured: boolean; is_new_arrival: boolean; featured_rank: string; seo_title: string; seo_description: string; sort_order: string;
  payment_policy: "" | "both" | "online_only" | "cod_only" | "none";
  return_exchange_policy: "" | "both" | "returns_only" | "exchanges_only" | "none";
  shipping_policy: "" | "available" | "unavailable";
  collection_ids: string[]; attributes: { key: string; value: string }[]; images: Img[]; variants: Var[];
}
interface Coll { id: string; slug: string; name: string; kind: string; status: string }
const EMPTY: Form = { slug: "", name: "", gender: "men", style: "", color: "", badge: "", description: "", material: "", occasion: "", price: "", compare: "", is_featured: false, is_new_arrival: false, featured_rank: "", seo_title: "", seo_description: "", sort_order: "0", payment_policy: "", return_exchange_policy: "", shipping_policy: "", collection_ids: [], attributes: [], images: [], variants: [] };

/* eslint-disable @typescript-eslint/no-explicit-any */
function toForm(r: any): Form {
  return {
    slug: r.slug, name: r.name, gender: r.gender, style: r.style ?? "", color: r.color ?? "", badge: r.badge ?? "", description: r.description ?? "", material: r.material ?? "", occasion: r.occasion ?? "",
    price: fromPaise(r.price_paise), compare: fromPaise(r.compare_at_price_paise), is_featured: r.is_featured, is_new_arrival: r.is_new_arrival, featured_rank: r.featured_rank == null ? "" : String(r.featured_rank),
    seo_title: r.seo_title ?? "", seo_description: r.seo_description ?? "", sort_order: String(r.sort_order ?? 0),
    payment_policy: r.payment_policy ?? "", return_exchange_policy: r.return_exchange_policy ?? "", shipping_policy: r.shipping_policy ?? "",
    collection_ids: [...r.collections].sort((a: any, b: any) => a.position - b.position).map((c: any) => c.collection_id),
    attributes: [...r.attributes].sort((a: any, b: any) => a.position - b.position).map((a: any) => ({ key: a.key, value: a.value })),
    images: [...r.images].sort((a: any, b: any) => a.position - b.position).map((i: any) => ({ storage_path: i.storage_path, alt_text: i.alt_text ?? "", is_hero: i.is_hero, is_hover: i.is_hover, is_card: i.is_card })),
    variants: [...r.variants].sort((a: any, b: any) => Number(a.size_label) - Number(b.size_label)).map((v: any) => ({ size_label: v.size_label, sku: v.sku, price_override: fromPaise(v.price_override_paise), is_active: v.is_active, quantity: String((Array.isArray(v.inventory) ? v.inventory[0] : v.inventory)?.quantity ?? 0), existing: true })),
  };
}

function toPayload(f: Form) {
  const nul = (s: string) => (s.trim() === "" ? null : s.trim());
  return {
    slug: f.slug.trim(), name: f.name.trim(), gender: f.gender, style: nul(f.style), color: nul(f.color), badge: nul(f.badge), description: nul(f.description), material: nul(f.material), occasion: nul(f.occasion),
    price_paise: toPaise(f.price) ?? 0, compare_at_price_paise: f.compare.trim() ? toPaise(f.compare) : null, is_featured: f.is_featured, is_new_arrival: f.is_new_arrival,
    featured_rank: f.featured_rank.trim() ? Number(f.featured_rank) : null, seo_title: nul(f.seo_title), seo_description: nul(f.seo_description), sort_order: Number(f.sort_order) || 0,
    payment_policy: f.payment_policy || null, return_exchange_policy: f.return_exchange_policy || null, shipping_policy: f.shipping_policy || null,
    collection_ids: f.collection_ids, attributes: f.attributes.filter((a) => a.key.trim() && a.value.trim()).map((a) => ({ key: a.key.trim(), value: a.value.trim() })),
    images: f.images.map((i) => ({ storage_path: i.storage_path, alt_text: nul(i.alt_text), is_hero: i.is_hero, is_hover: i.is_hover, is_card: i.is_card })),
    variants: f.variants.filter((v) => v.size_label.trim()).map((v) => ({ size_label: v.size_label.trim(), sku: v.sku.trim().toUpperCase(), price_override_paise: v.price_override.trim() ? toPaise(v.price_override) : null, is_active: v.is_active, quantity: v.quantity.trim() === "" ? undefined : Math.max(0, Math.floor(Number(v.quantity) || 0)) })),
  };
}

export function ProductEditor({ id }: { id: string | null }) {
  const router = useRouter(); const toast = useToast(); const confirm = useConfirm();
  const prod = useApi<any>(id ? `/api/admin/products/${id}` : null);
  const colls = useApi<Coll[]>("/api/admin/content/collections");
  const settingsApi = useApi<{ key: string; value: unknown }[]>("/api/admin/settings");
  const globalSettings = useMemo<PublicSettings | null>(
    () => (settingsApi.data ? Object.fromEntries(settingsApi.data.map((s) => [s.key, s.value])) : null),
    [settingsApi.data],
  );
  const [form, setForm] = useState<Form>(EMPTY); const [version, setVersion] = useState(1); const [status, setStatus] = useState<"draft" | "published" | "archived">("draft");
  const [tab, setTab] = useState("details"); const [dirty, setDirty] = useState(false); const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null); const [picker, setPicker] = useState(false); const [replaceIdx, setReplaceIdx] = useState<number | null>(null);
  const [selectedImg, setSelectedImg] = useState(0);

  useEffect(() => { if (prod.data) { setForm(toForm(prod.data)); setVersion(prod.data.version); setStatus(prod.data.status); setDirty(false); setSelectedImg(0); } }, [prod.data]);
  useEffect(() => { const h = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); }; window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h); }, [dirty]);

  const set = useCallback(<K extends keyof Form>(k: K, v: Form[K]) => { setForm((f) => ({ ...f, [k]: v })); setDirty(true); setProblem(null); }, []);
  const rows = <T,>(k: "attributes" | "images" | "variants", fn: (a: T[]) => T[]) => set(k, fn(form[k] as T[]) as never);

  async function save(): Promise<boolean> {
    if (!form.name.trim() || !form.slug.trim()) { setProblem("Name and URL slug are required."); setTab("details"); return false; }
    if (toPaise(form.price) === null || toPaise(form.price) === 0) { setProblem("Enter a price greater than 0."); setTab("details"); return false; }
    setBusy(true); setProblem(null);
    const r = id ? await adminApi(`/api/admin/products/${id}`, { method: "PUT", json: { ...toPayload(form), version } }) : await adminApi("/api/admin/products", { json: toPayload(form) });
    setBusy(false);
    if (!r.ok) { setProblem(errMsg(r)); return false; }
    toast("Saved"); setDirty(false);
    if (!id) router.replace(`/admin/products/${r.data.id}`); else { setVersion(r.data.version); prod.reload(); }
    return true;
  }

  async function changeStatus(s: typeof status) {
    if (dirty && !(await save())) return;
    if (s === "archived" && !(await confirm({ title: "Archive this product?", body: "It will be removed from the storefront (can be restored).", confirm: "Archive", danger: true }))) return;
    const cur = (await adminApi(`/api/admin/products/${id}`)).data?.version ?? version;
    const r = await adminApi(`/api/admin/products/${id}/status`, { json: { status: s, version: cur } });
    if (!r.ok) return setProblem(errMsg(r));
    toast(s === "published" ? "Published — live on the storefront" : s === "draft" ? "Unpublished" : "Archived"); prod.reload();
  }

  function addUkRun() {
    const existing = new Set(form.variants.map((v) => v.size_label));
    const baseSku = (form.slug || "SHOE").replace(/^the-/, "").toUpperCase().replace(/[^A-Z0-9]/g, "") || "SHOE";
    const toAdd = ["6", "7", "8", "9", "10", "11"].filter((sz) => !existing.has(sz)).map((sz) => ({ size_label: sz, sku: `${baseSku}-${sz}`, price_override: "", is_active: true, quantity: "0", existing: false }));
    if (toAdd.length === 0) return toast("Sizes 6–11 are already added");
    rows<Var>("variants", (x) => [...x, ...toAdd]);
  }

  if (id && prod.loading) return <><PageHeader title="Product" /><Loading /></>;
  if (id && prod.error) return <><PageHeader title="Product" /><ErrorBox message={prod.error} retry={prod.reload} /></>;
  const live = status === "published";
  const collections = colls.data ?? [];
  const cardImg = form.images.find((i) => i.is_card) ?? form.images.find((i) => i.is_hero) ?? form.images[0];
  const activeImg = form.images[selectedImg] ?? form.images[0];

  return (
    <>
      <PageHeader title={id ? form.name || "Product" : "New product"} sub={id ? undefined : "Fill in the details, add images and sizes, then publish."}>
        <Link className="adm-btn sec" href="/admin/products" onClick={(e) => { if (dirty && !window.confirm("You have unsaved changes. Leave without saving?")) e.preventDefault(); }}>← All products</Link>
        {id && <a className="adm-btn sec" target="_blank" rel="noreferrer" href={live ? `/product/${form.slug}` : `/api/preview?path=/product/${form.slug}`}>{live ? "View on site ↗" : "Preview draft ↗"}</a>}
        <button className="adm-btn" onClick={save} disabled={busy}>{busy ? "Saving…" : "Save"}</button>
        {id && status !== "published" && <button className="adm-btn gold" onClick={() => changeStatus("published")} disabled={busy}>Publish</button>}
        {id && status === "published" && <button className="adm-btn sec" onClick={() => changeStatus("draft")} disabled={busy}>Unpublish</button>}
        {id && status !== "archived" && <button className="adm-btn sec" onClick={() => changeStatus("archived")} disabled={busy}>Archive</button>}
      </PageHeader>
      <div style={{ display: "flex", gap: 8, marginBottom: 14, alignItems: "center" }}>
        {id && <Badge value={status} />}{dirty && <Badge value="draft" label="unsaved changes" />}
      </div>
      {problem && <div className="adm-box bad" role="alert">{problem}</div>}

      <div className="adm-editor-grid">
        <div>
          <Tabs value={tab} onChange={setTab} tabs={[["details", "Details"], ["collections", "Collections & attributes"], ["images", `Images (${form.images.length})`], ["variants", `Sizes & stock (${form.variants.length})`], ["size_guide", "Size Guide"], ["seo", "SEO"]]} />

          {tab === "details" && (
            <div className="adm-card">
              <div className="adm-grid2">
                <Field label="Product name *" id="pn"><input id="pn" type="text" value={form.name} onChange={(e) => { set("name", e.target.value); set("slug", slugify(e.target.value)); }} /></Field>
                <Field label="URL slug *" id="ps" hint={`/product/${form.slug || "…"} — auto-updates from name`}><input id="ps" type="text" value={form.slug} disabled readOnly /></Field>
              </div>
              <div className="adm-grid3">
                <Field label="Department" id="pg"><select id="pg" value={form.gender} onChange={(e) => set("gender", e.target.value as Form["gender"])}><option value="men">Men</option><option value="women">Women</option><option value="unisex">Unisex</option></select></Field>
                <Field label="Style" id="pst"><input id="pst" type="text" value={form.style} onChange={(e) => set("style", e.target.value)} placeholder="Oxford, Derby…" /></Field>
                <Field label="Colour" id="pc"><input id="pc" type="text" value={form.color} onChange={(e) => set("color", e.target.value)} /></Field>
              </div>
              <div className="adm-grid3">
                <Field label="Price (₹) *" id="pp" hint="Tax-inclusive selling price"><input id="pp" type="number" min="0" step="0.01" value={form.price} onChange={(e) => set("price", e.target.value)} /></Field>
                <Field label="Compare-at price (₹)" id="pcp" hint="Optional struck-through price"><input id="pcp" type="number" min="0" step="0.01" value={form.compare} onChange={(e) => set("compare", e.target.value)} /></Field>
                <Field label="Badge" id="pb" hint="e.g. NEW, LIMITED"><input id="pb" type="text" maxLength={30} value={form.badge} onChange={(e) => set("badge", e.target.value)} /></Field>
              </div>
              <Field label="Description" id="pd"><textarea id="pd" value={form.description} onChange={(e) => set("description", e.target.value)} /></Field>
              <div className="adm-grid2">
                <Field label="Material" id="pm"><input id="pm" type="text" value={form.material} onChange={(e) => set("material", e.target.value)} /></Field>
                <Field label="Occasion" id="po"><input id="po" type="text" value={form.occasion} onChange={(e) => set("occasion", e.target.value)} /></Field>
              </div>
              <div className="adm-grid2">
                <div style={{ display: "flex", gap: 18, alignItems: "center", paddingTop: 10 }}>
                  <label className="adm-chk"><input type="checkbox" checked={form.is_featured} onChange={(e) => set("is_featured", e.target.checked)} />Featured product</label>
                  <label className="adm-chk"><input type="checkbox" checked={form.is_new_arrival} onChange={(e) => set("is_new_arrival", e.target.checked)} />New arrival</label>
                </div>
                <div className="adm-grid2">
                  <Field label="Featured rank" id="pfr" hint="Lower = first"><input id="pfr" type="number" min="0" value={form.featured_rank} onChange={(e) => set("featured_rank", e.target.value)} placeholder="Auto" /></Field>
                  <Field label="Sort order" id="pso"><input id="pso" type="number" min="0" value={form.sort_order} onChange={(e) => set("sort_order", e.target.value)} /></Field>
                </div>
              </div>
              <div style={{ marginTop: 18, paddingTop: 16, borderTop: "1px solid var(--a-line)" }}>
                <h3 style={{ margin: "0 0 6px", fontSize: 15 }}>Commerce policy overrides</h3>
                <p className="adm-hint" style={{ marginBottom: 12 }}>Leave on &ldquo;Use store default&rdquo; to follow global Settings, or set a product-specific restriction.</p>
                <div className="adm-grid3">
                  <Field label="Payment policy" id="ppay">
                    <select id="ppay" value={form.payment_policy} onChange={(e) => set("payment_policy", e.target.value as Form["payment_policy"])}>
                      <option value="">Use store default</option>
                      <option value="both">Online + Cash on Delivery</option>
                      <option value="online_only">Online payment only</option>
                      <option value="cod_only">Cash on Delivery only</option>
                      <option value="none">Payment disabled</option>
                    </select>
                  </Field>
                  <Field label="Return & exchange policy" id="pret">
                    <select id="pret" value={form.return_exchange_policy} onChange={(e) => set("return_exchange_policy", e.target.value as Form["return_exchange_policy"])}>
                      <option value="">Use store default</option>
                      <option value="both">Returns &amp; exchanges allowed</option>
                      <option value="returns_only">Returns only</option>
                      <option value="exchanges_only">Exchanges only</option>
                      <option value="none">Final sale (no return or exchange)</option>
                    </select>
                  </Field>
                  <Field label="Shipping policy" id="pship" hint="Special per-product shipping fee modes are not implemented; only store default or unavailable is supported.">
                    <select id="pship" value={form.shipping_policy} onChange={(e) => set("shipping_policy", e.target.value as Form["shipping_policy"])}>
                      <option value="">Use store default</option>
                      <option value="available">Available (follows store shipping)</option>
                      <option value="unavailable">Not shippable (blocks checkout)</option>
                    </select>
                  </Field>
                </div>
                <div className="adm-box info" style={{ marginTop: 8 }}>
                  <b>Effective policy preview:</b>{" "}
                  {!globalSettings ? (
                    "Loading global store defaults…"
                  ) : (() => {
                    const onlineReady = globalSettings["payments.online_provider_ready"] === true && Boolean(globalSettings["payments.online_provider"]);
                    const effPay = resolveProductPayment(globalSettings, form.payment_policy || null, onlineReady);
                    const effRe = resolveProductReturnExchange(globalSettings, form.return_exchange_policy || null);
                    const effShip = resolveProductShipping(globalSettings, form.shipping_policy || null);
                    const payText = effPay.cod && effPay.online ? "Online + Cash on Delivery" : effPay.cod ? "Cash on Delivery only" : effPay.online ? "Online only" : "Unavailable";
                    const reText = effRe.returns && effRe.exchanges ? "Both (returns & exchanges)" : effRe.returns ? "Returns only" : effRe.exchanges ? "Exchanges only" : "Neither (unavailable)";
                    const shipText = effShip.available ? "Available" : "Unavailable";
                    return (
                      <>
                        Payment: {payText} · Returns/Exchanges: {reText} · Shipping: {shipText}
                        {(form.return_exchange_policy === "exchanges_only" || form.return_exchange_policy === "both") && !effRe.exchanges && (
                          <span className="adm-hint" style={{ display: "block", marginTop: 4 }}>
                            Global Exchanges is disabled in Settings, so exchanges are currently unavailable.
                          </span>
                        )}
                        {(form.return_exchange_policy === "returns_only" || form.return_exchange_policy === "both") && !effRe.returns && (
                          <span className="adm-hint" style={{ display: "block", marginTop: 4 }}>
                            Global Returns is disabled in Settings, so returns are currently unavailable.
                          </span>
                        )}
                      </>
                    );
                  })()}
                </div>
              </div>
            </div>
          )}

          {tab === "collections" && (
            <>
              <div className="adm-card"><h2>Collections</h2>
                <p className="adm-hint" style={{ marginBottom: 10 }}>A product can belong to several collections. It must be in at least one to be published.</p>
                {colls.loading ? <Loading /> : collections.length === 0 ? <div className="adm-box warn">No collections yet. <Link href="/admin/collections" style={{ textDecoration: "underline" }}>Create one first</Link>.</div> : (
                  <div className="adm-grid3">{collections.map((c) => (
                    <label className="adm-chk" key={c.id} style={{ marginBottom: 8 }}><input type="checkbox" checked={form.collection_ids.includes(c.id)}
                      onChange={(e) => set("collection_ids", e.target.checked ? [...form.collection_ids, c.id] : form.collection_ids.filter((x) => x !== c.id))} />{c.name} <Badge value={c.status} /></label>))}</div>)}
              </div>
              <div className="adm-card"><h2>Extra attributes</h2><p className="adm-hint" style={{ marginBottom: 10 }}>Shown as extra accordions on the product page (e.g. <code>care</code>, <code>fit</code>).</p>
                {form.attributes.map((a, i) => (
                  <div className="adm-li" key={i}><div className="adm-grid2"><Field label="Key (lowercase)"><input type="text" value={a.key} onChange={(e) => rows<{ key: string; value: string }>("attributes", (x) => x.map((y, j) => (j === i ? { ...y, key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_") } : y)))} /></Field>
                    <Field label="Value"><textarea style={{ minHeight: 60 }} value={a.value} onChange={(e) => rows<{ key: string; value: string }>("attributes", (x) => x.map((y, j) => (j === i ? { ...y, value: e.target.value } : y)))} /></Field></div>
                    <button className="adm-btn ghost sm" onClick={() => rows("attributes", (x) => x.filter((_, j) => j !== i))}>Remove</button></div>))}
                <button className="adm-btn sec sm" onClick={() => rows<{ key: string; value: string }>("attributes", (x) => [...x, { key: "", value: "" }])}>+ Add attribute</button>
              </div>
            </>
          )}

          {tab === "images" && (
            <div className="adm-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
                <div>
                  <h2 style={{ marginBottom: 2 }}>Product gallery</h2>
                  <p className="adm-hint" style={{ margin: 0 }}>Select a thumbnail to preview, reorder, or assign Main / Hover / Hero roles.</p>
                </div>
                <button className="adm-btn gold" onClick={() => { setReplaceIdx(null); setPicker(true); }}>+ Add image</button>
              </div>

              {form.images.length === 0 ? (
                <div className="adm-box info">No images attached yet. Click <b>+ Add image</b> to upload or choose from your library.</div>
              ) : (
                <>
                  {activeImg && (
                    <div style={{ display: "grid", gridTemplateColumns: "minmax(180px,240px) 1fr", gap: 16, alignItems: "start", padding: 14, background: "#faf8f5", border: "1px solid var(--a-line)", borderRadius: 8, marginBottom: 14 }}>
                      <img className="adm-thumb-lg" src={imageUrl(`product-images/${activeImg.storage_path}`)} alt={activeImg.alt_text || "Selected product image"} />
                      <div>
                        <div className="adm-hint" style={{ marginBottom: 8 }}>Image #{selectedImg + 1} of {form.images.length}</div>
                        <Field label="Alt text (accessibility description)" id="active-alt">
                          <input id="active-alt" type="text" placeholder="Describe the footwear angle or colour" value={activeImg.alt_text}
                            onChange={(e) => rows<Img>("images", (x) => x.map((y, j) => (j === selectedImg ? { ...y, alt_text: e.target.value } : y)))} />
                        </Field>
                        <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginBottom: 12 }}>
                          {(["is_card", "is_hover", "is_hero"] as const).map((k) => (
                            <label className="adm-chk" key={k}>
                              <input type="radio" name={`active_${k}`} checked={activeImg[k]} onChange={() => rows<Img>("images", (x) => x.map((y, j) => ({ ...y, [k]: j === selectedImg })))} />
                              {k === "is_card" ? "Main / card" : k === "is_hover" ? "Hover" : "Hero"}
                            </label>
                          ))}
                        </div>
                        <div className="adm-actions">
                          <button className="adm-btn sec sm" onClick={() => { setReplaceIdx(selectedImg); setPicker(true); }}>Replace image</button>
                          <button className="adm-btn sec sm" disabled={selectedImg === 0} onClick={() => { rows<Img>("images", (x) => { const y = [...x]; [y[selectedImg - 1], y[selectedImg]] = [y[selectedImg], y[selectedImg - 1]]; return y; }); setSelectedImg(selectedImg - 1); }}>Move ←</button>
                          <button className="adm-btn sec sm" disabled={selectedImg === form.images.length - 1} onClick={() => { rows<Img>("images", (x) => { const y = [...x]; [y[selectedImg + 1], y[selectedImg]] = [y[selectedImg], y[selectedImg + 1]]; return y; }); setSelectedImg(selectedImg + 1); }}>Move →</button>
                        </div>
                      </div>
                    </div>
                  )}

                  {form.images.map((im, i) => (
                    <div className="adm-li" key={im.storage_path} style={{ display: "grid", gridTemplateColumns: "64px 1fr auto", gap: 12, alignItems: "center", borderColor: i === selectedImg ? "var(--a-gold)" : undefined, cursor: "pointer" }} onClick={() => setSelectedImg(i)}>
                      <img className="adm-thumb" style={{ width: 64, height: 64 }} src={imageUrl(`product-images/${im.storage_path}`)} alt={im.alt_text || "product image"} />
                      <div>
                        <div className="adm-hint" style={{ wordBreak: "break-all" }}>#{i + 1} · {im.storage_path}</div>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
                          {im.is_card && <Badge value="gold" label="Main card" />}
                          {im.is_hover && <Badge value="info" label="Hover" />}
                          {im.is_hero && <Badge value="ok" label="Hero" />}
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: 4 }} onClick={(e) => e.stopPropagation()}>
                        <button className="adm-btn sec sm" disabled={i === 0} aria-label="Move up" onClick={() => rows<Img>("images", (x) => { const y = [...x]; [y[i - 1], y[i]] = [y[i], y[i - 1]]; return y; })}>↑</button>
                        <button className="adm-btn sec sm" disabled={i === form.images.length - 1} aria-label="Move down" onClick={() => rows<Img>("images", (x) => { const y = [...x]; [y[i + 1], y[i]] = [y[i], y[i + 1]]; return y; })}>↓</button>
                        <button className="adm-btn ghost sm" style={{ color: "var(--a-bad)" }} aria-label="Remove image" onClick={() => { rows<Img>("images", (x) => x.filter((_, j) => j !== i)); setSelectedImg(0); }}>✕</button>
                      </div>
                    </div>
                  ))}
                </>
              )}
              {picker && <MediaPicker bucket="product-images" onClose={() => { setPicker(false); setReplaceIdx(null); }} onPick={(m) => {
                setPicker(false);
                if (replaceIdx !== null) {
                  if (form.images.some((i, j) => j !== replaceIdx && i.storage_path === m.path)) return toast("That image is already attached", "bad");
                  rows<Img>("images", (x) => x.map((y, j) => (j === replaceIdx ? { ...y, storage_path: m.path, alt_text: y.alt_text || m.alt || form.name } : y)));
                  setReplaceIdx(null);
                  return;
                }
                if (form.images.some((i) => i.storage_path === m.path)) return toast("That image is already attached", "bad");
                rows<Img>("images", (x) => [...x, { storage_path: m.path, alt_text: m.alt ?? form.name, is_hero: x.length === 0, is_hover: x.length === 0, is_card: x.length === 0 }]);
                setSelectedImg(form.images.length);
              }} />}
            </div>
          )}

          {tab === "variants" && (
            <div className="adm-card"><h2>Sizes, SKUs &amp; stock</h2>
              <p className="adm-hint" style={{ marginBottom: 12 }}>Each size needs a unique SKU. Changing a quantity here is recorded as a stock adjustment. Untick “Active” to hide a size without losing history.</p>
              <div className="adm-tw"><table className="adm-t"><thead><tr><th>Size</th><th>SKU</th><th>Price override (₹)</th><th>Stock</th><th>Active</th><th /></tr></thead>
                <tbody>{form.variants.map((v, i) => {
                  const upd = (p: Partial<Var>) => rows<Var>("variants", (x) => x.map((y, j) => (j === i ? { ...y, ...p } : y)));
                  return (<tr key={i}>
                    <td style={{ width: 90 }}><input type="text" aria-label={`Size ${i + 1}`} value={v.size_label} disabled={v.existing} onChange={(e) => upd({ size_label: e.target.value, sku: v.sku || `${form.slug.replace(/^the-/, "").toUpperCase().replace(/[^A-Z0-9]/g, "")}-${e.target.value}` })} /></td>
                    <td><input type="text" aria-label={`SKU ${i + 1}`} value={v.sku} onChange={(e) => upd({ sku: e.target.value.toUpperCase() })} /></td>
                    <td style={{ width: 150 }}><input type="number" min="0" step="0.01" aria-label={`Price override ${i + 1}`} value={v.price_override} onChange={(e) => upd({ price_override: e.target.value })} placeholder="same as product" /></td>
                    <td style={{ width: 100 }}><input type="number" min="0" aria-label={`Stock ${i + 1}`} value={v.quantity} onChange={(e) => upd({ quantity: e.target.value })} /></td>
                    <td><input type="checkbox" aria-label={`Active ${i + 1}`} checked={v.is_active} onChange={(e) => upd({ is_active: e.target.checked })} /></td>
                    <td className="act">{!v.existing && <button className="adm-btn ghost sm" onClick={() => rows("variants", (x) => x.filter((_, j) => j !== i))}>Remove</button>}</td></tr>);
                })}</tbody></table></div>
              <div className="adm-actions" style={{ marginTop: 12 }}>
                <button className="adm-btn gold sm" onClick={() => rows<Var>("variants", (x) => [...x, { size_label: "", sku: "", price_override: "", is_active: true, quantity: "0", existing: false }])}>+ Add size</button>
                <button className="adm-btn sec sm" onClick={addUkRun}>+ Quick-add UK 6–11</button>
              </div>
            </div>
          )}

          {tab === "size_guide" && (
            id ? (
              <ProductSizeGuideTab productId={id} productName={form.name} />
            ) : (
              <div className="adm-card">
                <h2>Product-specific Size Guide</h2>
                <p className="adm-hint" style={{ margin: 0 }}>Save this product first to configure its dedicated Size Guide.</p>
              </div>
            )
          )}

          {tab === "seo" && (
            <div className="adm-card"><h2>Search engine listing</h2>
              <Field label="SEO title" id="st" hint={`${form.seo_title.length}/70 · defaults to the product name`}><input id="st" type="text" maxLength={200} value={form.seo_title} onChange={(e) => set("seo_title", e.target.value)} /></Field>
              <Field label="Meta description" id="sd" hint={`${form.seo_description.length}/160 · defaults to the product description`}><textarea id="sd" maxLength={400} value={form.seo_description} onChange={(e) => set("seo_description", e.target.value)} /></Field>
              <div className="adm-box info"><b>{form.seo_title || form.name || "Product title"} — RICHCO</b><br />/product/{form.slug || "slug"}<br />{form.seo_description || form.description || "Description shown in search results."}</div>
            </div>
          )}
        </div>

        <div>
          <div className="adm-card">
            <h2 style={{ marginBottom: 10 }}>Storefront card preview</h2>
            <div style={{ border: "1px solid var(--a-line)", borderRadius: 8, overflow: "hidden", background: "#fff" }}>
              <div style={{ aspectRatio: "4/3", background: "#f4f1ec", display: "grid", placeItems: "center", position: "relative" }}>
                {cardImg ? <img src={imageUrl(`product-images/${cardImg.storage_path}`)} alt={form.name || "Preview"} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <span className="adm-hint">Add an image to preview</span>}
                {form.badge && <span style={{ position: "absolute", top: 10, left: 10, background: "var(--a-dark)", color: "#fff", fontSize: 10, fontWeight: 700, padding: "3px 8px", borderRadius: 4, letterSpacing: ".08em" }}>{form.badge}</span>}
              </div>
              <div style={{ padding: 12 }}>
                <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: ".08em", color: "var(--a-muted)" }}>{form.gender} {form.style ? `· ${form.style}` : ""}</div>
                <div style={{ fontFamily: "var(--a-serif)", fontSize: 17, margin: "2px 0 4px" }}>{form.name || "Product name"}</div>
                <div style={{ display: "flex", gap: 8, alignItems: "baseline" }}>
                  <b>{form.price ? `₹${Number(form.price).toLocaleString("en-IN")}` : "₹0"}</b>
                  {form.compare && <span className="adm-hint" style={{ textDecoration: "line-through" }}>₹{Number(form.compare).toLocaleString("en-IN")}</span>}
                </div>
              </div>
            </div>
            <p className="adm-hint" style={{ marginTop: 10, marginBottom: 0 }}>
              {form.variants.filter((v) => v.is_active).length} active size(s) · {form.collection_ids.length} collection(s)
            </p>
          </div>
        </div>
      </div>
    </>
  );
}
