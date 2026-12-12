"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { formatMoney } from "@/lib/format";
import type { CollectionData, ProductCardData } from "@/lib/types";
import type { ShopFacets } from "@/server/services/catalog";
import { ProductCard } from "./ProductCard";

type Kind = "genders" | "collections" | "styles" | "colors";
interface Filters { genders: string[]; collections: string[]; styles: string[]; colors: string[]; max: number; sort: "featured" | "low" | "high" }

const SORTS = { featured: "Featured", low: "Price low → high", high: "Price high → low" } as const;
const GENDER_LABEL: Record<string, string> = { men: "Men", women: "Women", unisex: "Unisex" };

function initial(scope: string, collections: CollectionData[], ceiling: number): Filters {
  return {
    genders: scope === "men" || scope === "women" ? [scope] : [],
    collections: collections.some((c) => c.slug === scope) ? [scope] : [],
    styles: [], colors: [], max: ceiling, sort: "featured",
  };
}

const PAGE_SIZE = 24;

function toQuery(f: Filters, scope: string, ceiling: number, page: number) {
  const p = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (f.genders.length) p.set("genders", f.genders.join(","));
  if (f.collections.length) p.set("collections", f.collections.join(","));
  if (f.styles.length) p.set("styles", f.styles.join(","));
  if (f.colors.length) p.set("colors", f.colors.join(","));
  if (f.max < ceiling) p.set("max", String(f.max));
  if (f.sort !== "featured") p.set("sort", f.sort);
  if (scope === "new") p.set("isNew", "1");
  return p.toString();
}

/** Filtering, sorting and paging run in the database (/api/products); the server renders the first page for the initial scope. */
export function ShopBrowser({ initialProducts, initialTotal, facets, collections, scope }: { initialProducts: ProductCardData[]; initialTotal: number; facets: ShopFacets; collections: CollectionData[]; scope: string }) {
  // V23 slider range: 5,000–15,000 rupees. Widened automatically only if the catalogue exceeds it.
  const ceilingPaise = Math.max(1_500_000, Math.ceil(facets.maxPricePaise / 25_000) * 25_000);
  const [f, setF] = useState<Filters>(() => initial(scope, collections, ceilingPaise));
  const [panelOpen, setPanelOpen] = useState(false);
  const [shown, setShown] = useState(initialProducts);
  const [total, setTotal] = useState(initialTotal);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const first = useRef(true);
  const seq = useRef(0);

  const genders = facets.genders;
  const styles = scope === "new" ? facets.newStyles : facets.styles;
  const colors = scope === "new" ? facets.newColors : facets.colors;

  const load = async (filters: Filters, page: number, append: boolean) => {
    const mine = ++seq.current;
    setLoading(true); setFailed(false);
    try {
      const res = await fetch(`/api/products?${toQuery(filters, scope, ceilingPaise, page)}`);
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { products: ProductCardData[]; total: number };
      if (mine !== seq.current) return;   // a newer request superseded this one
      setShown((cur) => (append ? [...cur, ...data.products.filter((p) => !cur.some((c) => c.id === p.id))] : data.products));
      setTotal(data.total);
    } catch {
      if (mine === seq.current) setFailed(true);
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  };

  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const t = setTimeout(() => { void load(f, 1, false); }, 150);   // debounce the price slider
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f]);

  const toggle = (kind: Kind, v: string) =>
    setF((s) => ({ ...s, [kind]: s[kind].includes(v) ? s[kind].filter((x) => x !== v) : [...s[kind], v] }));
  const reset = () => setF(initial("all", collections, ceilingPaise));

  const group = (title: string, kind: Kind, opts: [value: string, label: string][]) => opts.length === 0 ? null : (
    <div className="filterGroup">
      <div className="filterTitle">{title}</div>
      <div className="filterOptions">
        {opts.map(([value, label]) => (
          <label className="check" key={value}>
            <input type="checkbox" checked={f[kind].includes(value)} onChange={() => toggle(kind, value)} /> {label}
          </label>
        ))}
      </div>
    </div>
  );

  const panelStyle: CSSProperties | undefined = panelOpen
    ? { display: "block", position: "fixed", left: 0, top: 0, bottom: 0, width: 305, background: "#fff", zIndex: 120, padding: "75px 20px 20px", overflow: "auto" }
    : undefined;
  const opts = (kind: "category" | "collection"): [string, string][] => collections.filter((c) => c.kind === kind).map((c) => [c.slug, c.name]);

  return (
    <section className="shopLayout">
      <aside id="filters" className="filters" style={panelStyle}>
        {panelOpen && <button className="close" style={{ float: "right" }} aria-label="Close filters" onClick={() => setPanelOpen(false)}>✕</button>}
        {group("Gender", "genders", genders.map((g) => [g, GENDER_LABEL[g] ?? g]))}
        {group("Category", "collections", opts("category"))}
        {group("Collection", "collections", opts("collection"))}
        {group("Style", "styles", styles.map((s) => [s, s]))}
        {group("Color", "colors", colors.map((c) => [c, c]))}
        <div className="filterGroup">
          <div className="filterTitle">Max price</div>
          <input type="range" aria-label="Maximum price" min={500_000} max={ceilingPaise} step={25_000} value={f.max}
            onChange={(e) => setF((s) => ({ ...s, max: Number(e.target.value) }))} />
          <div style={{ fontSize: 9, color: "var(--muted)", marginTop: 5 }}>{formatMoney(f.max)}</div>
        </div>
        <button className="sort" onClick={reset} style={{ marginTop: 12 }}>Reset filters</button>
      </aside>
      <div>
        <div className="results">
          <button className="sort mobileFilter" onClick={() => setPanelOpen(true)}>Filters</button>
          <span style={{ fontSize: 9, color: "var(--muted)" }} aria-live="polite">{total} {total === 1 ? "piece" : "pieces"} · RICHCO</span>
          <select className="sort" aria-label="Sort" value={f.sort} onChange={(e) => setF((s) => ({ ...s, sort: e.target.value as Filters["sort"] }))}>
            {Object.entries(SORTS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        <div className="gridShop">
          {shown.length
            ? shown.map((p) => <ProductCard key={p.id} p={p} />)
            : <div className="empty" style={{ gridColumn: "1/-1" }}><h2>Nothing quite there.</h2><p>Try another filter or reset the collection.</p><button className="btn btnDark" onClick={reset}>Reset filters</button></div>}
        </div>
        {failed && <p role="alert" style={{ textAlign: "center", margin: "24px 0", fontSize: 12 }}>We couldn’t load the pieces. <button className="sort" onClick={() => void load(f, 1, false)}>Try again</button></p>}
        {shown.length < total && (
          <div style={{ textAlign: "center", margin: "36px 0" }}>
            <button className="btn btnDark" disabled={loading} onClick={() => void load(f, Math.floor(shown.length / PAGE_SIZE) + 1, true)}>{loading ? "LOADING…" : "LOAD MORE"}</button>
          </div>
        )}
      </div>
    </section>
  );
}