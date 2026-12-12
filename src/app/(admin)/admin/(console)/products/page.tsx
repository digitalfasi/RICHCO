"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { imageUrl } from "@/lib/assets";
import { adminApi, errMsg, money, useApi } from "@/components/admin/api";
import { Badge, DataTable, Empty, ErrorBox, Loading, PageHeader, Pagination, useConfirm, useDebounced, useToast } from "@/components/admin/ui";

interface Row {
  id: string;
  slug: string;
  name: string;
  status: "draft" | "published" | "archived";
  gender: string;
  price_paise: number;
  compare_at_price_paise: number | null;
  is_demo: boolean;
  version: number;
  updated_at: string;
  images?: { storage_path: string; is_hero: boolean; is_card: boolean; position: number }[];
  collections?: { collection: { name: string } | null }[];
  variants?: { is_active: boolean; inventory: { quantity: number; reserved: number; low_stock_threshold: number } | { quantity: number; reserved: number; low_stock_threshold: number }[] | null }[];
}

const DEPT: Record<string, string> = { men: "Men", women: "Women", unisex: "Unisex" };

function thumbOf(r: Row): string | null {
  const imgs = [...(r.images ?? [])].sort((a, b) => a.position - b.position);
  const pick = imgs.find((i) => i.is_card) ?? imgs.find((i) => i.is_hero) ?? imgs[0];
  return pick ? imageUrl(`product-images/${pick.storage_path}`) : null;
}

function stockSummary(r: Row) {
  const active = (r.variants ?? []).filter((v) => v.is_active);
  let total = 0, low = 0, out = 0;
  for (const v of active) {
    const inv = Array.isArray(v.inventory) ? v.inventory[0] : v.inventory;
    const avail = Math.max(0, (inv?.quantity ?? 0) - (inv?.reserved ?? 0));
    const thr = inv?.low_stock_threshold ?? 0;
    total += avail;
    if (avail <= 0) out++;
    else if (avail <= thr) low++;
  }
  return { sizes: active.length, total, low, out };
}

interface CollOption { id: string; name: string; status: string }

function ProductsInner() {
  const sp = useSearchParams();
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const [status, setStatus] = useState(sp.get("status") ?? "");
  const [collection, setCollection] = useState(sp.get("collection") ?? "");
  const [page, setPage] = useState(1);
  const cols = useApi<CollOption[]>("/api/admin/content/collections");
  const qs = new URLSearchParams({ page: String(page), pageSize: "25" });
  if (dq) qs.set("q", dq);
  if (status) qs.set("status", status);
  if (collection) qs.set("collection", collection);
  const { data, error, loading, reload } = useApi<{ products: Row[]; total: number }>(
    `/api/admin/products?${qs.toString()}`,
  );
  const toast = useToast();
  const confirm = useConfirm();
  const hasFilters = !!(q || status || collection);

  async function setStatusOf(r: Row, s: Row["status"]) {
    if (s === "archived" && !(await confirm({ title: `Archive “${r.name}”?`, body: "It will disappear from the storefront. You can restore it later.", confirm: "Archive", danger: true }))) return;
    const res = await adminApi(`/api/admin/products/${r.id}/status`, { json: { status: s, version: r.version } });
    res.ok ? toast(`${r.name}: ${s}`) : toast(errMsg(res), "bad");
    reload();
  }
  async function del(r: Row) {
    if (!(await confirm({ title: `Delete draft “${r.name}”?`, body: "This permanently removes the draft, its sizes and image links.", confirm: "Delete", danger: true }))) return;
    const res = await adminApi(`/api/admin/products/${r.id}`, { method: "DELETE" });
    res.ok ? toast("Draft deleted") : toast(errMsg(res), "bad");
    reload();
  }

  return (
    <>
      <PageHeader title="Products" sub="Manage your footwear catalogue, images, pricing, and stock.">
        <Link className="adm-btn" href="/admin/products/new">+ New product</Link>
      </PageHeader>
      <div className="adm-bar">
        <input type="search" placeholder="Search by product name…" aria-label="Search products" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <select aria-label="Filter by status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">All statuses</option>
          <option value="published">Published</option>
          <option value="draft">Draft</option>
          <option value="archived">Archived</option>
        </select>
        <select aria-label="Filter by collection" value={collection} onChange={(e) => { setCollection(e.target.value); setPage(1); }}>
          <option value="">All collections</option>
          {(cols.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        {hasFilters && (
          <button className="adm-btn ghost sm" onClick={() => { setQ(""); setStatus(""); setCollection(""); setPage(1); }}>Clear filters</button>
        )}
      </div>
      {loading ? <Loading /> : error ? <ErrorBox message={error} retry={reload} /> : (
        <>
          <DataTable rows={data?.products ?? []} rowKey={(r) => r.id} empty={<Empty title="No products found" body="Try a different search, or create your first product." action={<Link className="adm-btn" href="/admin/products/new">+ New product</Link>} />}
            cols={[
              {
                key: "n",
                head: "Product",
                cell: (r) => {
                  const thumb = thumbOf(r);
                  return (
                    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                      {thumb ? <img className="adm-thumb" src={thumb} alt={r.name} /> : <div className="adm-thumb" style={{ display: "grid", placeItems: "center", color: "var(--a-muted)", fontSize: 11 }}>No img</div>}
                      <div>
                        <Link href={`/admin/products/${r.id}`} style={{ fontWeight: 700 }}>{r.name}</Link>
                        <div className="adm-hint">/{r.slug}</div>
                      </div>
                    </div>
                  );
                },
              },
              { key: "s", head: "Status", cell: (r) => <Badge value={r.status} /> },
              { key: "g", head: "Department", cell: (r) => DEPT[r.gender] ?? r.gender },
              {
                key: "c",
                head: "Collections",
                cell: (r) => {
                  const names = (r.collections ?? []).map((x) => x.collection?.name).filter(Boolean) as string[];
                  return names.length ? <span className="adm-hint">{names.join(", ")}</span> : <span className="adm-hint">—</span>;
                },
              },
              {
                key: "p",
                head: "Price",
                cls: "num",
                cell: (r) => (
                  <>
                    <b>{money(r.price_paise)}</b>
                    {r.compare_at_price_paise ? <div className="adm-hint" style={{ textDecoration: "line-through" }}>{money(r.compare_at_price_paise)}</div> : null}
                  </>
                ),
              },
              {
                key: "st",
                head: "Stock",
                cell: (r) => {
                  const st = stockSummary(r);
                  if (st.sizes === 0) return <Badge value="draft" label="No sizes" />;
                  if (st.total === 0) return <Badge value="archived" label="Sold out" />;
                  return (
                    <div>
                      <span style={{ fontWeight: 600 }}>{st.total}</span> <span className="adm-hint">across {st.sizes} size(s)</span>
                      {st.out > 0 && <div className="adm-hint" style={{ color: "var(--a-bad)" }}>{st.out} size(s) sold out</div>}
                      {st.low > 0 && <div className="adm-hint" style={{ color: "var(--a-warn)" }}>{st.low} size(s) low</div>}
                    </div>
                  );
                },
              },
              {
                key: "a",
                head: "",
                cls: "act",
                cell: (r) => (
                  <>
                    <Link className="adm-btn sec sm" href={`/admin/products/${r.id}`}>Edit</Link>{" "}
                    {r.status !== "published" && <button className="adm-btn gold sm" onClick={() => setStatusOf(r, "published")}>Publish</button>}
                    {r.status === "published" && <button className="adm-btn sec sm" onClick={() => setStatusOf(r, "draft")}>Unpublish</button>}{" "}
                    {r.status !== "archived" && <button className="adm-btn ghost sm" onClick={() => setStatusOf(r, "archived")}>Archive</button>}
                    {r.status === "draft" && <button className="adm-btn ghost sm" style={{ color: "var(--a-bad)" }} onClick={() => del(r)}>Delete</button>}
                  </>
                ),
              },
            ]} />
          <Pagination page={page} pageSize={25} total={data?.total ?? 0} onPage={setPage} />
        </>
      )}
    </>
  );
}
export default function Products() { return <Suspense fallback={<Loading />}><ProductsInner /></Suspense>; }
