import type { Db } from "./db";
import { must } from "./db";

export const CARD_SELECT =
  "id, slug, name, gender, style, color, badge, price_paise, compare_at_price_paise, is_featured, is_new_arrival, status, sort_order, " +
  "collections:product_collections(position, collection:collections(slug)), " +
  "images:product_images(storage_path, position, is_hero, is_hover, is_card)";

export interface ProductRow {
  id: string; slug: string; name: string; gender: "men" | "women" | "unisex"; style: string | null; color: string | null; badge: string | null;
  price_paise: number; compare_at_price_paise: number | null; is_featured: boolean; is_new_arrival: boolean;
  status: "draft" | "published" | "archived"; sort_order: number;
  collections: { position: number; collection: { slug: string } | null }[];
  images: { storage_path: string; position: number; is_hero: boolean; is_hover: boolean; is_card: boolean }[];
}
export interface ProductDetailRow extends ProductRow {
  description: string | null; material: string | null; occasion: string | null; seo_title: string | null; seo_description: string | null; version: number;
  payment_policy: "both" | "cod_only" | "online_only" | "none" | null;
  return_exchange_policy: "both" | "returns_only" | "exchanges_only" | "none" | null;
  shipping_policy: "available" | "unavailable" | null;
  attributes: { key: string; value: string; position: number }[];
}

export interface ListOptions {
  limit?: number; offset?: number; gender?: string; collection?: string; statusIn?: string[]; featuredOnly?: boolean; newOnly?: boolean;
  /** multi-value filters (OR within a group, AND across groups) */
  genders?: string[]; collections?: string[]; styles?: string[]; colors?: string[]; maxPaise?: number; sort?: "featured" | "low" | "high";
}

/** RLS decides visibility: anon sees published only; staff sessions also see drafts/archived. */
export async function listProducts(db: Db, o: ListOptions = {}): Promise<{ rows: ProductRow[]; total: number }> {
  const cols = [...(o.collection ? [o.collection] : []), ...(o.collections ?? [])];
  const inner = cols.length ? "collections:product_collections!inner(position, collection:collections!inner(slug))" : null;
  const select = inner ? CARD_SELECT.replace(/collections:product_collections\(position, collection:collections\(slug\)\)/, inner) : CARD_SELECT;
  let q = db.from("products").select(select, { count: "exact" });
  if (o.gender) q = q.eq("gender", o.gender as "men");
  if (cols.length) q = q.in("collections.collection.slug", cols);
  if (o.genders?.length) q = q.in("gender", o.genders as ("men")[]);
  if (o.styles?.length) q = q.in("style", o.styles);
  if (o.colors?.length) q = q.in("color", o.colors);
  if (o.maxPaise !== undefined) q = q.lte("price_paise", o.maxPaise);
  if (o.statusIn) q = q.in("status", o.statusIn as ("published")[]);
  if (o.featuredOnly) q = q.eq("is_featured", true);
  if (o.newOnly) q = q.eq("is_new_arrival", true);
  const limit = Math.min(o.limit ?? 500, 500), offset = o.offset ?? 0;
  const ordered = o.sort === "low" ? q.order("price_paise", { ascending: true }) : o.sort === "high" ? q.order("price_paise", { ascending: false }) : q.order("sort_order");
  const res = await ordered.order("name").range(offset, offset + limit - 1).returns<ProductRow[]>();
  return { rows: must(res, "products"), total: res.count ?? 0 };
}

export async function getProductBySlug(db: Db, slug: string): Promise<ProductDetailRow | null> {
  const res = await db.from("products")
    .select(`${CARD_SELECT}, description, material, occasion, seo_title, seo_description, version, payment_policy, return_exchange_policy, shipping_policy, attributes:product_attributes(key, value, position)`)
    .eq("slug", slug).maybeSingle<ProductDetailRow>();
  return must(res, "product");
}

export async function getVariants(db: Db, productId: string) {
  const vs = must(await db.from("product_variants").select("id, size_label, is_active").eq("product_id", productId), "variants");
  const av = must(await db.from("variant_availability").select("variant_id, in_stock").eq("product_id", productId), "availability");
  const stock = new Map((av ?? []).map((a) => [a.variant_id, !!a.in_stock]));
  return (vs ?? []).filter((v) => v.is_active).map((v) => ({ id: v.id, size: v.size_label, inStock: stock.get(v.id) ?? false }));
}

export async function listCollections(db: Db) {
  return must(await db.from("collections").select("id, slug, name, description, kind, sort_order").order("sort_order"), "collections") ?? [];
}

export interface FacetRow { gender: "men" | "women" | "unisex"; style: string | null; color: string | null; price_paise: number; is_new_arrival: boolean }
/** Lightweight rows (5 narrow columns) used to build filter options and the price ceiling; never the full card payload. */
export async function listFacetRows(db: Db): Promise<FacetRow[]> {
  const res = await db.from("products").select("gender, style, color, price_paise, is_new_arrival").eq("status", "published").limit(5000).returns<FacetRow[]>();
  return must(res, "facets") ?? [];
}
