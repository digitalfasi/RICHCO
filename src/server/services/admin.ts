import "server-only";
import { revalidatePath, revalidateTag } from "next/cache";
import { after } from "next/server";
import { CMS_TAG } from "@/lib/supabase/public";
import { z } from "zod";
import { sectionsSchema } from "@/lib/cms/sections";
import type { Json } from "@/lib/database.types";
import { createAdminClient } from "@/lib/supabase/admin";
import { HttpError, dbError } from "../http";
import type { Db } from "../repositories/db";
import { maskInternalEmail } from "./msg91";

/** Admin/Staff business operations. Validation here; authorisation in requireStaff + RLS; atomicity in SQL functions. */
const nullableText = (max: number) => z.string().max(max).nullish().transform((v) => (v === "" ? null : v ?? null));
const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "lowercase letters, numbers and dashes").max(80);
const uuid = z.string().uuid();
const paise = z.number().int().min(0).max(100_000_000);
const mediaPath = z.string().min(1).max(300).regex(/^[A-Za-z0-9][A-Za-z0-9._\-/]*$/, "invalid path").refine((p) => !p.includes(".."), "invalid path");
const href = z.string().max(500).regex(/^(\/(?!\/)[A-Za-z0-9/_\-?=&#.%]*|https:\/\/\S+)$/, "relative path or https URL");

export const productInput = z.object({
  id: uuid.optional(),
  slug, name: z.string().trim().min(1).max(200),
  gender: z.enum(["men", "women", "unisex"]),
  style: nullableText(100), color: nullableText(60), badge: nullableText(30),
  description: nullableText(5000), material: nullableText(200), occasion: nullableText(200),
  price_paise: paise.refine((n) => n > 0, "price must be greater than 0"),
  compare_at_price_paise: paise.nullish().transform((v) => v ?? null),
  is_featured: z.boolean().default(false), is_new_arrival: z.boolean().default(false),
  featured_rank: z.number().int().min(0).nullish().transform((v) => v ?? null),
  seo_title: nullableText(200), seo_description: nullableText(400),
  sort_order: z.number().int().min(0).max(100000).default(0),
  payment_policy: z.enum(["both", "cod_only", "online_only", "none"]).nullish().transform((v) => v ?? null),
  return_exchange_policy: z.enum(["both", "returns_only", "exchanges_only", "none"]).nullish().transform((v) => v ?? null),
  shipping_policy: z.enum(["available", "unavailable"]).nullish().transform((v) => v ?? null),
  collection_ids: z.array(uuid).max(20).optional(),
  attributes: z.array(z.object({ key: z.string().regex(/^[a-z0-9_]{1,40}$/), value: z.string().min(1).max(2000) })).max(30).optional(),
  images: z.array(z.object({ storage_path: mediaPath, alt_text: nullableText(300), is_hero: z.boolean().optional(), is_hover: z.boolean().optional(), is_card: z.boolean().optional() })).max(20).optional(),
  variants: z.array(z.object({
    size_label: z.string().trim().min(1).max(20), sku: z.string().regex(/^[A-Z0-9]+(-[A-Z0-9.]+)*$/, "SKU: A-Z, 0-9, dashes"),
    price_override_paise: paise.nullish().transform((v) => v ?? null), is_active: z.boolean().default(true), quantity: z.number().int().min(0).max(100000).optional(),
  })).max(40).optional(),
}).superRefine((p, ctx) => {
  if (p.compare_at_price_paise !== null && p.compare_at_price_paise < p.price_paise) ctx.addIssue({ code: "custom", path: ["compare_at_price_paise"], message: "must be >= price" });
  for (const f of ["is_hero", "is_hover", "is_card"] as const) if ((p.images ?? []).filter((i) => i[f]).length > 1) ctx.addIssue({ code: "custom", path: ["images"], message: `only one image may be ${f}` });
  if (new Set((p.variants ?? []).map((v) => v.size_label)).size !== (p.variants ?? []).length) ctx.addIssue({ code: "custom", path: ["variants"], message: "duplicate size" });
});

const status = z.enum(["draft", "published", "archived"]);
export const statusInput = z.object({ status, version: z.number().int().min(1) });
export const versionInput = z.object({ version: z.number().int().min(1) });

/** Storefront caches are purged after every successful content change so edits appear immediately. */
const purge = () => {
  revalidateTag(CMS_TAG, { expire: 0 });   // expire cached public reads immediately
  revalidatePath("/", "layout");           // and purge rendered pages
};
export const refreshStorefront = () => {
  purge();
  // A page regeneration that STARTED before this write can finish after it and re-cache stale content (ISR race). Purge again shortly after
  // the response so any such in-flight regeneration is discarded. (Safety net: pages also revalidate every 60 s.)
  try { after(async () => { await new Promise((r) => setTimeout(r, 4000)); purge(); }); } catch { /* outside a request scope (tests/scripts) */ }
};

const call = async <T>(p: PromiseLike<{ data: T | null; error: { code?: string; message: string } | null }>): Promise<T> => {
  const { data, error } = await p;
  if (error) throw dbError(error);
  return data as T;
};

// ---------- products ----------
export async function saveProduct(db: Db, input: z.infer<typeof productInput>, expectedVersion?: number) {
  const r = await call(db.rpc("admin_save_product", { p: input as unknown as Json, p_expected_version: expectedVersion ?? undefined }));
  refreshStorefront();
  return r as { id: string; version: number };
}
export async function setProductStatus(db: Db, id: string, s: z.infer<typeof status>, version: number) {
  const r = await call(db.rpc("admin_set_product_status", { p_id: id, p_status: s, p_expected_version: version }));
  refreshStorefront();
  return r;
}
export async function adjustInventory(db: Db, variantId: string, delta: number, reason: string) {
  const qty = await call(db.rpc("adjust_inventory", { p_variant: variantId, p_delta: delta, p_reason: reason }));
  refreshStorefront();
  return { quantity: qty };
}
export async function getProductForAdmin(db: Db, id: string) {
  return call(db.from("products").select("*, collections:product_collections(collection_id, position), attributes:product_attributes(key, value, position), images:product_images(*), variants:product_variants(*, inventory(quantity, reserved))").eq("id", id).maybeSingle());
}
export async function listProductsForAdmin(db: Db, page: number, pageSize: number, q?: string, st?: string, collectionId?: string) {
  let colProductIds: string[] | null = null;
  if (collectionId) {
    const pc = await db.from("product_collections").select("product_id").eq("collection_id", collectionId);
    if (pc.error) throw dbError(pc.error);
    colProductIds = (pc.data ?? []).map((x) => x.product_id);
    if (colProductIds.length === 0) return { products: [], total: 0, page, pageSize };
  }
  let query = db
    .from("products")
    .select(
      "id, slug, name, status, gender, price_paise, compare_at_price_paise, is_demo, version, updated_at, images:product_images(storage_path, is_hero, is_card, position), collections:product_collections(collection:collections(id, name)), variants:product_variants(is_active, inventory(quantity, reserved, low_stock_threshold))",
      { count: "exact" },
    );
  if (colProductIds) query = query.in("id", colProductIds);
  if (st) query = query.eq("status", st as "draft");
  if (q) query = query.ilike("name", `%${q.replace(/[%_\\]/g, "\\$&")}%`);
  const res = await query.order("updated_at", { ascending: false }).range((page - 1) * pageSize, page * pageSize - 1);
  if (res.error) throw dbError(res.error);
  return { products: res.data, total: res.count ?? 0, page, pageSize };
}

// ---------- generic content (pages, articles, banners, navigation, collections) ----------
const pageDraft = z.object({ title: z.string().min(1).max(200).optional(), seo_title: nullableText(200).optional(), seo_description: nullableText(400).optional(), sections: sectionsSchema.optional() });
const pubDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}(T.*)?$/, "invalid publication date")
  .nullish()
  .transform((v) => {
    if (!v) return null;
    return v.length === 10 ? `${v}T00:00:00.000Z` : v;
  });

const articleDraft = z.object({
  title: z.string().min(1).max(200).optional(), excerpt: nullableText(500).optional(), body_md: z.string().max(100000).optional(), cover_path: nullableText(300).optional(),
  card_path: nullableText(300).optional(), cover_alt: nullableText(300).optional(), author: nullableText(120).optional(), kicker: nullableText(60).optional(), published_at: pubDate.optional(), seo_title: nullableText(200).optional(), seo_description: nullableText(400).optional(),
});

export const KINDS = {
  pages: {
    table: "pages" as const,
    create: z.object({ slug, title: z.string().min(1).max(200), sections: sectionsSchema.default([]), seo_title: nullableText(200), seo_description: nullableText(400) }),
    update: z.object({ version: z.number().int().min(1), draft: pageDraft }),   // pages are edited as drafts, then published
    publish: "admin_publish_page" as const,
  },
  articles: {
    table: "journal_articles" as const,
    create: z.object({ slug, title: z.string().min(1).max(200), body_md: z.string().max(100000).default(""), excerpt: nullableText(500), kicker: nullableText(60), cover_path: nullableText(300), card_path: nullableText(300), cover_alt: nullableText(300), author: nullableText(120), published_at: pubDate, sort_order: z.number().int().min(0).default(0) }),
    update: z.object({ version: z.number().int().min(1), draft: articleDraft }),
    publish: "admin_publish_article" as const,
  },
  banners: {
    table: "banners" as const,
    create: z.object({ placement: z.enum(["topbar_left", "topbar_right", "home_promo"]), message: z.string().min(1).max(300), link_href: href.nullish().transform((v) => v ?? null), starts_at: z.string().datetime().nullish().transform((v) => v ?? null), ends_at: z.string().datetime().nullish().transform((v) => v ?? null), position: z.number().int().min(0).default(0), status: status.default("draft") }),
    update: z.object({ version: z.number().int().min(1), placement: z.enum(["topbar_left", "topbar_right", "home_promo"]).optional(), message: z.string().min(1).max(300).optional(), link_href: href.nullable().optional(), starts_at: z.string().datetime().nullable().optional(), ends_at: z.string().datetime().nullable().optional(), position: z.number().int().min(0).optional(), status: status.optional() }),
  },
  navigation: {
    table: "navigation_items" as const,
    create: z.object({ menu: z.enum(["header", "mobile", "footer"]), group_label: nullableText(60), group_position: z.number().int().min(0).default(0), label: z.string().min(1).max(80), href, position: z.number().int().min(0).default(0), status: status.default("published") }),
    update: z.object({ version: z.number().int().min(1), group_label: nullableText(60).optional(), group_position: z.number().int().min(0).optional(), label: z.string().min(1).max(80).optional(), href: href.optional(), position: z.number().int().min(0).optional(), status: status.optional() }),
  },
  collections: {
    table: "collections" as const,
    create: z.object({ slug, name: z.string().min(1).max(100), description: nullableText(2000), hero_path: nullableText(300), mobile_hero_path: nullableText(300), kind: z.enum(["category", "collection"]).default("collection"), sort_order: z.number().int().min(0).default(0), status: status.default("draft"), seo_title: nullableText(200), seo_description: nullableText(400) }),
    update: z.object({ version: z.number().int().min(1), slug: slug.optional(), name: z.string().min(1).max(100).optional(), description: nullableText(2000).optional(), hero_path: nullableText(300).optional(), mobile_hero_path: nullableText(300).optional(), kind: z.enum(["category", "collection"]).optional(), sort_order: z.number().int().min(0).optional(), status: status.optional(), seo_title: nullableText(200).optional(), seo_description: nullableText(400).optional() }),
  },
};
export type Kind = keyof typeof KINDS;
export const isKind = (k: string): k is Kind => k in KINDS;

const TILE_TONES_D = ["dToneInk", "dToneSage", "dToneCocoa", "dToneSand"] as const;
const TILE_TONES_M = ["toneInk", "toneSage", "toneCocoa", "toneSand"] as const;

async function syncCollectionsToHome(db: Db, renamedFrom?: { oldHref: string; newHref: string }) {
  const [colsRes, homeRes] = await Promise.all([
    db.from("collections").select("slug, name, kind, hero_path, mobile_hero_path, status, sort_order").order("sort_order").order("created_at"),
    db.from("pages").select("id, sections").eq("slug", "home").maybeSingle(),
  ]);
  if (colsRes.error || homeRes.error || !homeRes.data || !Array.isArray(homeRes.data.sections)) return;
  const cols = colsRes.data ?? [];
  const colByHref = new Map(cols.map((c) => [`/shop/${c.slug}`, c]));
  const publishedCols = cols.filter((c) => c.status === "published");

  const patchSections = (rawSections: unknown[]) =>
    rawSections.map((sec) => {
      const s = sec as { type?: string; variant?: string; tiles?: { image: string; title: string; href: string; alt: string; tone: string; sub?: string }[] };
      if (s.type !== "collection_tiles" || !Array.isArray(s.tiles)) return sec;
      const isMob = s.variant === "mobile";
      const tones = isMob ? TILE_TONES_M : TILE_TONES_D;
      const kept = s.tiles
        .map((t) => (renamedFrom && t.href === renamedFrom.oldHref ? { ...t, href: renamedFrom.newHref } : t))
        .filter((t) => {
          const matched = colByHref.get(t.href);
          return !matched || matched.status === "published";
        })
        .map((t) => {
          const matched = colByHref.get(t.href);
          if (!matched) return t;
          const img = isMob ? (matched.mobile_hero_path || matched.hero_path || t.image) : (matched.hero_path || t.image);
          return {
            ...t,
            title: isMob ? matched.name.toUpperCase() : matched.name,
            image: img,
            alt: `RICHCO ${matched.name} footwear`,
          };
        });
      const existingHrefs = new Set(kept.map((t) => t.href));
      for (const c of publishedCols) {
        if (kept.length >= 8) break;
        const h = `/shop/${c.slug}`;
        if (existingHrefs.has(h)) continue;
        const idx = kept.length;
        kept.push({
          image: (isMob ? c.mobile_hero_path || c.hero_path : c.hero_path) || "the-oxford-view-2.jpg",
          title: isMob ? c.name.toUpperCase() : c.name,
          href: h,
          alt: `RICHCO ${c.name} footwear`,
          tone: tones[idx % tones.length],
          ...(isMob ? {} : { sub: c.kind === "category" ? "CATEGORY" : "COLLECTION" }),
        });
      }
      return { ...s, tiles: kept };
    });

  const nextSections = patchSections(homeRes.data.sections as unknown[]);
  await db.from("pages").update({ sections: nextSections as unknown as NonNullable<Json> }).eq("id", homeRes.data.id);
}

export async function createContent(db: Db, kind: Kind, body: unknown) {
  const k = KINDS[kind];
  const row = k.create.parse(body);
  const res = await db.from(k.table).insert(row as never).select().single();
  if (res.error) throw dbError(res.error);
  if (kind === "collections") await syncCollectionsToHome(db);
  refreshStorefront();
  return res.data;
}

export async function updateContent(db: Db, kind: Kind, id: string, body: unknown) {
  const k = KINDS[kind];
  const { version, ...rest } = k.update.parse(body) as { version: number; slug?: string } & Record<string, unknown>;
  if ("publish" in k) {
    // pages/articles: edits are saved into the (staff-only) draft revision, never straight to the live row
    const r = await call(db.rpc("admin_save_draft", { p_kind: kind === "pages" ? "page" : "article", p_id: id, p_patch: rest.draft as Json, p_expected_version: version }));
    refreshStorefront();
    return r;
  }
  let oldSlug: string | undefined;
  if (kind === "collections" && rest.slug) {
    const prev = await db.from("collections").select("slug").eq("id", id).maybeSingle();
    oldSlug = prev.data?.slug;
  }
  const res = await db.from(k.table).update({ ...rest, version } as never).eq("id", id).select().maybeSingle();
  if (res.error) throw dbError(res.error);
  if (!res.data) throw new HttpError(404, "not_found");   // also hit when RLS hides the row
  if (kind === "collections") {
    const newSlug = (res.data as { slug?: string }).slug;
    await syncCollectionsToHome(db, oldSlug && newSlug && oldSlug !== newSlug ? { oldHref: `/shop/${oldSlug}`, newHref: `/shop/${newSlug}` } : undefined);
  }
  refreshStorefront();
  return res.data;
}
export async function publishContent(db: Db, kind: "pages" | "articles", id: string, version: number) {
  let pendingCardPath: { has: boolean; value: string | null } = { has: false, value: null };
  let pendingPublishedAt: { has: boolean; value: string | null } = { has: false, value: null };
  if (kind === "articles") {
    const dRes = await db.from("content_drafts").select("data").eq("kind", "article").eq("entity_id", id).maybeSingle();
    const d = (dRes.data?.data ?? null) as Record<string, unknown> | null;
    if (d && "card_path" in d) {
      pendingCardPath = { has: true, value: typeof d.card_path === "string" && d.card_path.trim() ? d.card_path : null };
    }
    if (d && "published_at" in d) {
      pendingPublishedAt = { has: true, value: typeof d.published_at === "string" && d.published_at.trim() ? d.published_at : null };
    }
  }
  const fn = KINDS[kind].publish;
  const r = await call(db.rpc(fn, { p_id: id, p_expected_version: version }));
  if (kind === "articles" && (pendingCardPath.has || pendingPublishedAt.has)) {
    const patch: { card_path?: string | null; published_at?: string | null } = {};
    if (pendingCardPath.has) patch.card_path = pendingCardPath.value;
    if (pendingPublishedAt.has) patch.published_at = pendingPublishedAt.value;
    const upd = await db.from("journal_articles").update(patch).eq("id", id);
    if (upd.error) throw dbError(upd.error);
  }
  if (kind === "articles") {
    revalidatePath("/journal");
    revalidatePath("/article", "layout");
  }
  refreshStorefront();
  return r;
}

export async function setContentStatus(db: Db, kind: Kind, id: string, s: z.infer<typeof status>, version: number) {
  const patch: Record<string, unknown> = { status: s, version };
  if (s === "published" && (kind === "pages" || kind === "articles")) {
    patch.published_at = new Date().toISOString();
  }
  const res = await db.from(KINDS[kind].table).update(patch as never).eq("id", id).select().maybeSingle();
  if (res.error) throw dbError(res.error);
  if (!res.data) throw new HttpError(404, "not_found");
  if (kind === "collections") await syncCollectionsToHome(db);
  refreshStorefront();
  return res.data;
}

export async function deleteContent(db: Db, kind: Kind, id: string) {
  // guards: live content must be unpublished first; a collection that still has products cannot be deleted
  if (kind === "pages" || kind === "articles" || kind === "collections") {
    const cur = await db.from(KINDS[kind].table).select("status").eq("id", id).maybeSingle();
    if (cur.error) throw dbError(cur.error);
    if (!cur.data) throw new HttpError(404, "not_found");
    if (cur.data.status === "published") throw new HttpError(409, "unpublish_first");
  }
  if (kind === "collections") {
    const used = await db.from("product_collections").select("product_id", { count: "exact", head: true }).eq("collection_id", id);
    if ((used.count ?? 0) > 0) throw new HttpError(409, "collection_in_use");
  }
  const res = await db.from(KINDS[kind].table).delete().eq("id", id).select("id");
  if (res.error) throw dbError(res.error);
  if (!res.data?.length) throw new HttpError(404, "not_found");
  if (kind === "collections") await syncCollectionsToHome(db);
  refreshStorefront();
}

export async function listContent(db: Db, kind: Kind) {
  if (kind === "collections") {
    const [res, home] = await Promise.all([
      db.from("collections").select("*, product_collections(count)").order("sort_order").order("created_at"),
      db.from("pages").select("sections").eq("slug", "home").maybeSingle(),
    ]);
    if (res.error) throw dbError(res.error);
    const tileByHref: Record<string, { desktop?: string; mobile?: string }> = {};
    const secs = Array.isArray(home.data?.sections) ? (home.data.sections as { type?: string; variant?: string; tiles?: { href?: string; image?: string }[] }[]) : [];
    for (const s of secs) {
      if (s.type === "collection_tiles" && Array.isArray(s.tiles)) {
        for (const t of s.tiles) {
          if (!t.href || !t.image) continue;
          tileByHref[t.href] ??= {};
          if (s.variant === "mobile") tileByHref[t.href].mobile ??= t.image;
          else tileByHref[t.href].desktop ??= t.image;
        }
      }
    }
    return (res.data ?? []).map((c) => {
      const pc = (c as { product_collections?: { count: number }[] }).product_collections;
      const tile = tileByHref[`/shop/${c.slug}`];
      return { ...c, product_count: pc?.[0]?.count ?? 0, tile_image: tile?.desktop ?? null, mobile_tile_image: tile?.mobile ?? null, product_collections: undefined };
    });
  }
  const res = await db.from(KINDS[kind].table).select("*").order("created_at");
  if (res.error) throw dbError(res.error);
  return res.data;
}

// ---------- settings (staff: whitelisted keys only; enforced by RLS + trigger) ----------
export const settingInput = z.object({ key: z.string().regex(/^[a-z0-9_]+(\.[a-z0-9_]+)+$/), value: z.union([z.string().max(2000), z.number(), z.boolean(), z.null()]) });
export async function updateSetting(db: Db, input: z.infer<typeof settingInput>) {
  const res = await db.from("settings").update({ value: input.value as Json }).eq("key", input.key).select("key, value, status").maybeSingle();
  if (res.error) throw dbError(res.error);
  if (!res.data) throw new HttpError(403, "forbidden");   // RLS hides restricted/missing keys from staff
  refreshStorefront();
  return res.data;
}
export async function listSettings(db: Db) {
  const res = await db.from("settings").select("key, value, is_public, status, description, staff_editable").order("key");
  if (res.error) throw dbError(res.error);
  return res.data;
}

export async function archiveDemoContent(db: Db) {
  const r = await call(db.rpc("admin_archive_demo_content"));
  refreshStorefront();
  return r;
}

// ---------- single content item (+ draft revision), draft discard ----------
export async function getContent(db: Db, kind: Kind, id: string) {
  const k = KINDS[kind];
  const res = await db.from(k.table).select("*").eq("id", id).maybeSingle();
  if (res.error) throw dbError(res.error);
  if (!res.data) throw new HttpError(404, "not_found");
  if (!("publish" in k)) return { row: res.data, draft: null };
  const d = await db.from("content_drafts").select("data, updated_at").eq("kind", kind === "pages" ? "page" : "article").eq("entity_id", id).maybeSingle();
  if (d.error) throw dbError(d.error);
  return { row: res.data, draft: d.data?.data ?? null };
}
export async function discardDraft(db: Db, kind: "pages" | "articles", id: string) {
  const res = await db.from("content_drafts").delete().eq("kind", kind === "pages" ? "page" : "article").eq("entity_id", id).select("entity_id");
  if (res.error) throw dbError(res.error);
  refreshStorefront();
  return { discarded: (res.data ?? []).length };
}

// ---------- products: delete (drafts only) ----------
export async function deleteProduct(db: Db, id: string) {
  const cur = await db.from("products").select("status").eq("id", id).maybeSingle();
  if (cur.error) throw dbError(cur.error);
  if (!cur.data) throw new HttpError(404, "not_found");
  if (cur.data.status !== "draft") throw new HttpError(409, "only_drafts_can_be_deleted_archive_instead");
  const res = await db.from("products").delete().eq("id", id).select("id");
  if (res.error) throw dbError(res.error);
  refreshStorefront();
  return { ok: true };
}

// ---------- dashboard ----------
export async function dashboard(db: Db, isAdmin: boolean, from?: string, to?: string) {
  const overview = await call(db.rpc("admin_dashboard_overview", { p_from: from ?? undefined, p_to: to ?? undefined }));
  let recent: unknown[] = [];
  if (isAdmin) {
    const r = await db.from("audit_logs").select("id, created_at, action, table_name, row_key, actor_id").order("id", { ascending: false }).limit(8);
    recent = r.data ?? [];
  }
  return { overview, recent };
}

// ---------- inventory list ----------
export async function listInventory(db: Db, p: { page: number; pageSize: number; q?: string; low?: boolean; stock?: "low" | "out" }) {
  let ids: string[] | null = null;
  if (p.q) {
    const like = `%${p.q.replace(/[%_\\]/g, "\\$&")}%`;
    const [bySku, byName] = await Promise.all([db.from("product_variants").select("id").ilike("sku", like), db.from("products").select("id").ilike("name", like)]);
    const pids = (byName.data ?? []).map((x) => x.id);
    const byProd = pids.length ? await db.from("product_variants").select("id").in("product_id", pids) : { data: [] as { id: string }[] };
    ids = [...new Set([...(bySku.data ?? []), ...(byProd.data ?? [])].map((x) => x.id))];
    if (ids.length === 0) return { items: [], total: 0, page: p.page, pageSize: p.pageSize };
  }
  let q = db.from("inventory").select("variant_id, quantity, reserved, low_stock_threshold, variant:product_variants!inner(id, sku, size_label, is_active, product:products!inner(id, name, slug, status))", { count: "exact" });
  if (ids) q = q.in("variant_id", ids);
  if (p.stock || p.low) {
    // Filter across all matching rows first so out-of-stock / low-stock variants beyond page 1 are never missed.
    const res = await q.order("variant_id");
    if (res.error) throw dbError(res.error);
    type InvRow = { quantity: number; reserved: number; low_stock_threshold: number; variant: { is_active: boolean; product: { status: string } } };
    let items = res.data as unknown as InvRow[];
    if (p.stock === "out") {
      items = items.filter((i) => i.variant.is_active && i.variant.product.status === "published" && i.quantity - i.reserved <= 0);
    } else if (p.stock === "low") {
      items = items.filter((i) => i.variant.is_active && i.variant.product.status === "published" && i.quantity - i.reserved > 0 && i.quantity - i.reserved <= i.low_stock_threshold);
    } else {
      items = items.filter((i) => i.quantity - i.reserved <= i.low_stock_threshold);
    }
    const start = (p.page - 1) * p.pageSize;
    return { items: items.slice(start, start + p.pageSize), total: items.length, page: p.page, pageSize: p.pageSize };
  }
  const res = await q.order("variant_id").range((p.page - 1) * p.pageSize, p.page * p.pageSize - 1);
  if (res.error) throw dbError(res.error);
  return { items: res.data, total: res.count ?? 0, page: p.page, pageSize: p.pageSize };
}
export async function setLowStockThreshold(db: Db, variantId: string, value: number) {
  const res = await db.from("inventory").update({ low_stock_threshold: value }).eq("variant_id", variantId).select("variant_id, low_stock_threshold").maybeSingle();
  if (res.error) throw dbError(res.error);
  if (!res.data) throw new HttpError(404, "not_found");
  return res.data;
}

// ---------- media library ----------
export async function listMedia(db: Db, p: { bucket?: string; q?: string; page: number; pageSize: number }) {
  let q = db.from("media_assets").select("*", { count: "exact" });
  if (p.bucket) q = q.eq("bucket", p.bucket as "site-media");
  if (p.q) q = q.ilike("path", `%${p.q.replace(/[%_\\]/g, "\\$&")}%`);
  const res = await q.order("created_at", { ascending: false }).order("path").range((p.page - 1) * p.pageSize, p.page * p.pageSize - 1);
  if (res.error) throw dbError(res.error);
  return { items: res.data, total: res.count ?? 0, page: p.page, pageSize: p.pageSize };
}
export async function mediaUsage(db: Db, id: string) {
  const m = await db.from("media_assets").select("*").eq("id", id).maybeSingle();
  if (m.error) throw dbError(m.error);
  if (!m.data) throw new HttpError(404, "not_found");
  const usage = (await call(db.rpc("admin_media_usage", { p_bucket: m.data.bucket, p_path: m.data.path }))) as Record<string, number>;
  return { asset: m.data, usage, inUse: Object.values(usage).some((n) => n > 0) };
}
export async function deleteMedia(db: Db, id: string) {
  const { asset, inUse, usage } = await mediaUsage(db, id);
  if (inUse) throw new HttpError(409, `media_in_use:${JSON.stringify(usage)}`);
  const st = await db.storage.from(asset.bucket).remove([asset.path]);
  if (st.error || !st.data?.length) throw new HttpError(500, "storage_delete_failed");   // remove() returns [] when RLS hides the object
  const res = await db.from("media_assets").delete().eq("id", id);
  if (res.error) throw dbError(res.error);
  refreshStorefront();
  return { ok: true };
}

// ---------- users & roles (Admin only; enforced in SQL) ----------
interface AdminUserRow {
  id: string;
  email: string | null;
  phone?: string | null;
  phone_verified?: boolean;
  full_name: string | null;
  role: "admin" | "staff" | "customer";
  verified: boolean;
  created_at: string;
  last_sign_in_at: string | null;
}

export async function listUsers(db: Db, p: { q?: string; page: number; pageSize: number }) {
  const res = (await call(
    db.rpc("admin_list_users", { p_q: p.q ?? undefined, p_limit: p.pageSize, p_offset: (p.page - 1) * p.pageSize }),
  )) as unknown as { users: AdminUserRow[]; total: number };

  const rows = [...(res.users ?? [])];
  let total = res.total ?? rows.length;
  const query = p.q?.trim() ?? "";
  const phoneDigits = query.replace(/\D/g, "");

  // Support searching by verified mobile number without changing the SQL function.
  if (query && !query.includes("@") && phoneDigits.length >= 3) {
    const { data: phoneMatches } = await db
      .from("profiles")
      .select("id, full_name, phone_e164, phone_verified_at")
      .ilike("phone_e164", `%${phoneDigits}%`)
      .limit(p.pageSize);
    const seen = new Set(rows.map((u) => u.id));
    const missing = (phoneMatches ?? []).filter((m) => !seen.has(m.id));
    if (missing.length > 0) {
      const admin = createAdminClient();
      const { data: roles } = await db.from("user_roles").select("user_id, role").in("user_id", missing.map((m) => m.id));
      const roleMap = new Map<string, "admin" | "staff">();
      for (const r of roles ?? []) {
        if (r.role === "admin" || !roleMap.has(r.user_id)) roleMap.set(r.user_id, r.role);
      }
      const fetched = await Promise.all(missing.map((m) => admin.auth.admin.getUserById(m.id)));
      for (let i = 0; i < missing.length; i++) {
        const u = fetched[i]?.data?.user;
        if (!u || u.is_anonymous) continue;
        rows.push({
          id: u.id,
          email: u.email ?? null,
          phone: missing[i].phone_e164,
          phone_verified: Boolean(missing[i].phone_verified_at),
          full_name: missing[i].full_name,
          role: roleMap.get(u.id) ?? "customer",
          verified: Boolean(u.email_confirmed_at || u.phone_confirmed_at),
          created_at: u.created_at,
          last_sign_in_at: u.last_sign_in_at ?? null,
        });
        total += 1;
      }
    }
  }

  const ids = rows.map((u) => u.id);
  const profileMap = new Map<string, { phone_e164: string | null; phone_verified_at: string | null }>();
  if (ids.length > 0) {
    const { data: profs } = await db.from("profiles").select("id, phone_e164, phone_verified_at").in("id", ids);
    for (const pr of profs ?? []) {
      profileMap.set(pr.id, { phone_e164: pr.phone_e164, phone_verified_at: pr.phone_verified_at });
    }
  }

  return {
    total,
    users: rows.map((u) => {
      const prof = profileMap.get(u.id);
      const maskedEmail = maskInternalEmail(u.email);
      const phone = u.phone ?? prof?.phone_e164 ?? null;
      const phoneVerified = u.phone_verified ?? Boolean(prof?.phone_verified_at);
      return {
        ...u,
        email: maskedEmail,
        phone,
        phone_verified: phoneVerified,
        verified: Boolean(maskedEmail ? u.verified : phoneVerified),
      };
    }),
  };
}
export async function setUserRole(db: Db, id: string, role: "admin" | "staff" | "customer") {
  return call(db.rpc("admin_set_role", { p_user: id, p_role: role }));
}

// ---------- audit log (Admin only via RLS) ----------
export async function listAudit(db: Db, p: { page: number; pageSize: number; table?: string; action?: string }) {
  let q = db.from("audit_logs").select("id, created_at, actor_id, action, table_name, row_key, old_data, new_data", { count: "exact" });
  if (p.table) q = q.eq("table_name", p.table);
  if (p.action) q = q.eq("action", p.action);
  const res = await q.order("id", { ascending: false }).range((p.page - 1) * p.pageSize, p.page * p.pageSize - 1);
  if (res.error) throw dbError(res.error);
  return { items: res.data, total: res.count ?? 0, page: p.page, pageSize: p.pageSize };
}