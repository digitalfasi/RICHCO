"use client";
import { MediaField } from "./MediaField";
import { HERO_TITLE_MAX } from "@/lib/cms/sections";

type V = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const MEDIA_KEYS = new Set(["image", "cover_path", "card_path", "hero_path"]);
const LONG = new Set(["text", "intro", "description", "infoText", "welcomeText", "spaceText", "body"]);
const ENUMS: Record<string, string[]> = {
  style: ["white", "outline", "dark", "light", "gold"],
  mode: ["manual", "featured", "new", "collection"],
  policy: ["", "shipping", "returns"],
  tone: ["dark", "light"],
  focalPoint: ["center", "top", "bottom", "left", "right"],
  layout: ["image-left", "image-right"],
};
const FIXED = new Set(["type", "variant", "banners"]);
const NICE = (k: string) => k.replace(/([A-Z])/g, " $1").replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const ITEM_TEMPLATES: Record<string, V> = {
  buttons: { label: "Button", href: "/", style: "white" }, tiles: { image: "the-oxford-view-2.jpg", title: "Title", href: "/shop/all", alt: "Alt text", tone: "dToneInk", sub: "" },
  cards: { title: "Title", image: "the-oxford-view-1.jpg", text: "Text" }, items: { title: "Title", text: "Text" }, links: { label: "Link", href: "/" }, features: { tone: "light", kicker: "", heading: "", text: "", cta: { label: "Explore →", href: "/shop/all", style: "dark" } },
  notes: { title: "Note", text: "Text" }, stats: { value: "0", label: "Label" }, rows: ["", ""], slugs: "", headingLines: "", band: "",
};

function Node({ k, value, onChange, path, listId, max }: { k: string; value: V; onChange: (v: V) => void; path: string; listId?: string; max?: number }) {
  const id = `f-${path}`;
  if (typeof value === "string") {
    if (MEDIA_KEYS.has(k)) return <MediaField label={NICE(k)} value={value} onChange={onChange} />;
    if (ENUMS[k] && !(k === "tone" && /^[dm]Tone/.test(value))) return <div className="adm-field"><label htmlFor={id}>{NICE(k)}</label><select id={id} value={value} onChange={(e) => onChange(e.target.value)}>{ENUMS[k].map((o) => <option key={o} value={o}>{o || "(none)"}</option>)}</select></div>;
    const long = LONG.has(k) || value.length > 90;
    if (max) {
      const n = value.trim().length, over = n > max || n === 0;
      return <div className="adm-field"><label htmlFor={id}>{NICE(k)}</label><input id={id} type="text" value={value} maxLength={max} aria-describedby={`${id}-n`} aria-invalid={over} onChange={(e) => onChange(e.target.value)} />
        <span id={`${id}-n`} className="adm-hint" style={over ? { color: "var(--a-bad)" } : undefined} aria-live="polite">{n} / {max} characters{n === 0 ? " — required" : n > max ? " — too long" : ""}</span></div>;
    }
    return <div className="adm-field"><label htmlFor={id}>{NICE(k)}</label>{long ? <textarea id={id} value={value} onChange={(e) => onChange(e.target.value)} /> : <input id={id} type="text" value={value} list={listId} onChange={(e) => onChange(e.target.value)} />}</div>;
  }
  if (typeof value === "number") return <div className="adm-field"><label htmlFor={id}>{NICE(k)}</label><input id={id} type="number" value={value} onChange={(e) => onChange(Number(e.target.value))} /></div>;
  if (typeof value === "boolean") return <label className="adm-chk" style={{ marginBottom: 12 }}><input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />{NICE(k)}</label>;
  if (Array.isArray(value)) {
    const tpl = ITEM_TEMPLATES[k] ?? (typeof value[0] === "object" ? JSON.parse(JSON.stringify(value[0] ?? {})) : "");
    const blank = (t: V): V => (typeof t === "string" ? "" : Array.isArray(t) ? t.map(() => "") : typeof t === "object" && t ? Object.fromEntries(Object.entries(t).map(([a, b]) => [a, typeof b === "object" ? blank(b) : typeof b === "number" ? 0 : a === "style" || a === "tone" ? b : ""])) : t);
    const move = (i: number, d: number) => { const a = [...value]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; onChange(a); };
    return (
      <div className="adm-fs"><div className="adm-lbl">{NICE(k)} ({value.length})</div>
        {value.map((item, i) => (
          <div className="adm-li" key={i}>
            {typeof item === "object" && !Array.isArray(item) ? <Obj value={item} onChange={(v) => onChange(value.map((x, j) => (j === i ? v : x)))} path={`${path}-${i}`} />
              : Array.isArray(item) ? <div style={{ display: "flex", gap: 8 }}>{item.map((cell: string, c: number) => <input key={c} type="text" aria-label={`${NICE(k)} ${i + 1} column ${c + 1}`} value={cell} onChange={(e) => onChange(value.map((x, j) => (j === i ? x.map((y: string, d: number) => (d === c ? e.target.value : y)) : x)))} />)}</div>
              : <input type="text" aria-label={`${NICE(k)} ${i + 1}`} list={listId} value={item} onChange={(e) => onChange(value.map((x, j) => (j === i ? e.target.value : x)))} />}
            <div style={{ marginTop: 6, display: "flex", gap: 6 }}><button type="button" className="adm-btn sec sm" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up">↑</button><button type="button" className="adm-btn sec sm" onClick={() => move(i, 1)} disabled={i === value.length - 1} aria-label="Move down">↓</button><button type="button" className="adm-btn ghost sm" style={{ color: "var(--a-bad)" }} onClick={() => onChange(value.filter((_, j) => j !== i))}>Remove</button></div>
          </div>))}
        <button type="button" className="adm-btn sec sm" onClick={() => onChange([...value, JSON.parse(JSON.stringify(typeof tpl === "object" ? tpl : blank(tpl)))])}>+ Add</button>
      </div>
    );
  }
  if (value && typeof value === "object") return <div className="adm-fs"><div className="adm-lbl">{NICE(k)}</div><Obj value={value} onChange={onChange} path={path} /></div>;
  return null;
}

function Obj({ value, onChange, path, limits }: { value: Record<string, V>; onChange: (v: V) => void; path: string; limits?: Record<string, number> }) {
  return <>{Object.entries(value).filter(([k]) => !FIXED.has(k)).map(([k, v]) => (
    <Node key={k} k={k} value={v} path={`${path}-${k}`} max={limits?.[k]} listId={k === "slugs" || k === "priceProductSlug" ? "adm-products" : k === "collection" ? "adm-collections" : undefined} onChange={(nv) => onChange({ ...value, [k]: nv })} />))}</>;
}

/** Schema-less editor: renders whatever fields a section has (text, media, lists, nested objects). Server + DB validate on save. */
export function SectionEditor({ value, onChange, path, products, collections }: { value: Record<string, V>; onChange: (v: Record<string, V>) => void; path: string; products: string[]; collections: string[] }) {
  // Ensure mobile product showcase ("tiles") exposes the same optional Kicker and Heading fields as desktop ("rail").
  let editorValue = value;
  if (value.type === "product_rail" && value.variant === "tiles" && (value.kicker === undefined || value.heading === undefined)) {
    const entries = Object.entries(value).filter(([k]) => k !== "kicker" && k !== "heading");
    const srcIdx = entries.findIndex(([k]) => k === "source");
    const insertAt = srcIdx >= 0 ? srcIdx : entries.length;
    const withFields = [...entries];
    withFields.splice(
      insertAt,
      0,
      ["kicker", typeof value.kicker === "string" ? value.kicker : ""],
      ["heading", typeof value.heading === "string" ? value.heading : ""],
    );
    editorValue = Object.fromEntries(withFields);
  }
  if (typeof value.type === "string" && (value.type.startsWith("about_") || value.type === "card_grid" || value.type === "process" || value.type === "feature_split")) {
    const next = { ...editorValue };
    if (next.hidden === undefined) next.hidden = false;
    if ((value.type === "about_hero" || value.type === "about_feature" || value.type === "about_banner") && next.focalPoint === undefined) {
      next.focalPoint = "center";
    }
    if (value.type === "about_feature" && next.layout === undefined) {
      next.layout = "image-left";
    }
    editorValue = next;
  }
  const limits: Record<string, number> | undefined = value.type === "hero" ? { title: HERO_TITLE_MAX } : value.type === "product_rail" ? { kicker: 80, heading: 120 } : undefined;
  return (
    <>
      <datalist id="adm-products">{products.map((p) => <option key={p} value={p} />)}</datalist>
      <datalist id="adm-collections">{collections.map((p) => <option key={p} value={p} />)}</datalist>
      <Obj value={editorValue} onChange={onChange} path={path} limits={limits} />
    </>
  );
}