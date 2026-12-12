import type { Db } from "./db";
import { must } from "./db";

export interface PageRow { id: string; slug: string; title: string; sections: unknown; seo_title: string | null; seo_description: string | null; status: string; version: number }

export async function getPageBySlug(db: Db, slug: string): Promise<PageRow | null> {
  const res = await db.from("pages").select("id, slug, title, sections, seo_title, seo_description, status, version").eq("slug", slug).maybeSingle();
  return must(res, "page") as PageRow | null;
}

export async function listNavigation(db: Db) {
  return must(await db.from("navigation_items").select("menu, group_label, group_position, label, href, position").order("group_position").order("position"), "navigation") ?? [];
}

export async function listBanners(db: Db) {
  return must(await db.from("banners").select("placement, message, link_href, position").order("position"), "banners") ?? [];
}

export async function listArticles(db: Db) {
  return must(await db.from("journal_articles").select("slug, title, excerpt, kicker, cover_path, card_path, cover_alt, author, published_at, sort_order, body_md")
    .order("sort_order").order("published_at", { ascending: false }), "articles") ?? [];
}

export interface ArticleRow { id: string; slug: string; title: string; excerpt: string | null; kicker: string | null; body_md: string; cover_path: string | null; cover_alt: string | null; author: string | null; published_at: string | null; seo_title: string | null; seo_description: string | null; status: string; version: number }
export async function getArticleBySlug(db: Db, slug: string): Promise<ArticleRow | null> {
  const res = await db.from("journal_articles")
    .select("id, slug, title, excerpt, kicker, body_md, cover_path, cover_alt, author, published_at, seo_title, seo_description, status, version").eq("slug", slug).maybeSingle();
  return must(res, "article") as ArticleRow | null;
}

export async function listSettings(db: Db) {
  return must(await db.from("settings").select("key, value").eq("is_public", true), "settings") ?? [];
}
/** Drafts live in a staff-only table (RLS): anonymous clients always get null. */
export async function getDraft(db: Db, kind: "page" | "article", id: string): Promise<Record<string, unknown> | null> {
  const res = await db.from("content_drafts").select("data").eq("kind", kind).eq("entity_id", id).maybeSingle();
  return must(res, "draft")?.data as Record<string, unknown> | null ?? null;
}
