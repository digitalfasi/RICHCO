import "server-only";
import { createPublicClient } from "@/lib/supabase/public";
import type { CollectionData, ProductCardData, ProductDetail, PublicSettings } from "@/lib/types";
import { contentContext } from "../context";
import type { Db } from "../repositories/db";
import * as repo from "../repositories/products";
import { listSettings } from "../repositories/content";

export function toCard(r: repo.ProductRow): ProductCardData {
  const imgs = [...r.images].sort((a, b) => a.position - b.position);
  const hero = imgs.find((i) => i.is_hero) ?? imgs[0];
  const card = imgs.find((i) => i.is_card) ?? hero;
  const hover = imgs.find((i) => i.is_hover) ?? hero;
  return {
    id: r.id, slug: r.slug, name: r.name, gender: r.gender, style: r.style, color: r.color, badge: r.badge,
    collections: [...r.collections].sort((a, b) => a.position - b.position).map((c) => c.collection?.slug).filter((s): s is string => !!s),
    pricePaise: r.price_paise, comparePaise: r.compare_at_price_paise, isFeatured: r.is_featured, isNew: r.is_new_arrival,
    cardImage: card ? `product-images/${card.storage_path}` : "", hoverImage: hover ? `product-images/${hover.storage_path}` : "", status: r.status,
  };
}

/** All storefront-visible products (published; plus drafts for staff in preview mode). Capped at 500 per call. */
export async function getProducts(opts: repo.ListOptions = {}): Promise<ProductCardData[]> {
  const { db } = await contentContext();
  return (await repo.listProducts(db, opts)).rows.map(toCard);
}

export async function getProductsPage(opts: repo.ListOptions): Promise<{ products: ProductCardData[]; total: number }> {
  const { db } = await contentContext();
  const { rows, total } = await repo.listProducts(db, opts);
  return { products: rows.map(toCard), total };
}

export async function getProductDetail(slug: string): Promise<ProductDetail | null> {
  const { db } = await contentContext();
  const r = await repo.getProductBySlug(db, slug);
  if (!r) return null;
  const card = toCard(r);
  const imgs = [...r.images].sort((a, b) => a.position - b.position).map((i) => `product-images/${i.storage_path}`);
  return {
    ...card, description: r.description, material: r.material, occasion: r.occasion, seoTitle: r.seo_title, seoDescription: r.seo_description,
    paymentPolicy: r.payment_policy ?? null, returnExchangePolicy: r.return_exchange_policy ?? null, shippingPolicy: r.shipping_policy ?? null,
    attributes: [...r.attributes].sort((a, b) => a.position - b.position).map(({ key, value }) => ({ key, value })),
    images: [card.cardImage, ...imgs.slice(1)].filter(Boolean),   // V23 gallery: card image first, then remaining views
    variants: (await repo.getVariants(db, r.id)).sort((a, b) => Number(a.size) - Number(b.size)),
  };
}

export async function getCollections(): Promise<CollectionData[]> {
  const { db } = await contentContext();
  return (await repo.listCollections(db)).map((c) => ({ id: c.id, slug: c.slug, name: c.name, description: c.description, kind: c.kind }));
}

export async function getPublicSettings(): Promise<PublicSettings> {
  const { db } = await contentContext();
  return Object.fromEntries((await listSettings(db)).map((s) => [s.key, s.value]));
}

/** For generateStaticParams (no request scope): published slugs only. */
export async function listPublishedSlugs(): Promise<{ products: string[]; collections: string[] }> {
  const db = createPublicClient() as unknown as Db;
  const [p, c] = await Promise.all([repo.listProducts(db, { limit: 500 }), repo.listCollections(db)]);
  return { products: p.rows.map((r) => r.slug), collections: c.map((x) => x.slug) };
}

export interface ShopFacets { genders: string[]; styles: string[]; colors: string[]; maxPricePaise: number; newStyles: string[]; newColors: string[] }
/** Filter options for the shop sidebar, derived from narrow rows (not from loading every product card). */
export async function getShopFacets(): Promise<ShopFacets> {
  const { db } = await contentContext();
  const rows = await repo.listFacetRows(db);
  const uniq = (a: (string | null)[]) => [...new Set(a.filter(Boolean) as string[])].sort();
  const fresh = rows.filter((r) => r.is_new_arrival);
  return {
    genders: (["men", "women", "unisex"] as const).filter((g) => rows.some((r) => r.gender === g)),
    styles: uniq(rows.map((r) => r.style)), colors: uniq(rows.map((r) => r.color)),
    newStyles: uniq(fresh.map((r) => r.style)), newColors: uniq(fresh.map((r) => r.color)),
    maxPricePaise: Math.max(0, ...rows.map((r) => r.price_paise)),
  };
}
