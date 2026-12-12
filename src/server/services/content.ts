import "server-only";
import { log } from "../log";
import { parseSections, type Section } from "@/lib/cms/sections";
import type { ArticleCard, NavItem } from "@/lib/types";
import { contentContext } from "../context";
import * as repo from "../repositories/content";

export interface PageContent { title: string; seoTitle: string | null; seoDescription: string | null; sections: Section[]; hasDraft: boolean; preview: boolean }

/** Published page; in preview (staff draft mode) the unpublished draft revision is shown when present. */
export async function getPageContent(slug: string): Promise<PageContent | null> {
  const { db, preview } = await contentContext();
  const row = await repo.getPageBySlug(db, slug);
  if (!row) return null;
  const d = preview ? await repo.getDraft(db, "page", row.id) : null;
  const { sections, invalid } = parseSections(d?.sections ?? row.sections);
  if (invalid) log("warn", "invalid_sections_skipped", { page: slug, invalid });
  return {
    title: (d?.title as string) ?? row.title,
    seoTitle: d && "seo_title" in d ? (d.seo_title as string | null) : row.seo_title,
    seoDescription: d && "seo_description" in d ? (d.seo_description as string | null) : row.seo_description,
    sections, hasDraft: !!d, preview,
  };
}

export async function getNavigation() {
  const { db } = await contentContext();
  const rows = await repo.listNavigation(db);
  const by = (menu: string): NavItem[] => rows.filter((r) => r.menu === menu).map((r) => ({ label: r.label, href: r.href, group: r.group_label }));
  const footer = by("footer");
  const groups = [...new Set(footer.map((f) => f.group ?? ""))].map((g) => ({ label: g, items: footer.filter((f) => (f.group ?? "") === g) }));
  return { header: by("header"), mobile: by("mobile"), footer: groups };
}

export async function getBanners(): Promise<Record<string, string | undefined>> {
  const { db } = await contentContext();
  const out: Record<string, string | undefined> = {};
  for (const b of await repo.listBanners(db)) out[b.placement] ??= b.message;   // lowest position wins
  return out;
}

function estimateReadMinutes(md: string | null | undefined): number {
  const words = (md ?? "").trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 180));
}

export async function getArticleCards(): Promise<ArticleCard[]> {
  const { db } = await contentContext();
  return (await repo.listArticles(db))
    .filter((a) => Boolean(a.title?.trim() && (a.card_path ?? a.cover_path)))
    .map((a) => ({
      slug: a.slug,
      title: a.title,
      listTitle: a.excerpt || a.title,
      excerpt: a.excerpt,
      kicker: a.kicker,
      cover: a.card_path ?? a.cover_path,
      coverAlt: a.cover_alt ?? "",
      author: a.author,
      publishedAt: a.published_at,
      readMinutes: estimateReadMinutes(a.body_md),
    }));
}

export async function getArticle(slug: string) {
  const { db, preview } = await contentContext();
  const a = await repo.getArticleBySlug(db, slug);
  if (!a) return null;
  const d = preview ? await repo.getDraft(db, "article", a.id) : null;
  const pick = <T,>(k: string, live: T): T => (d && k in d ? (d[k] as T) : live);
  const body = pick("body_md", a.body_md);
  return {
    slug: a.slug,
    title: pick("title", a.title),
    excerpt: pick("excerpt", a.excerpt),
    kicker: pick("kicker", a.kicker),
    body,
    cover: pick("cover_path", a.cover_path),
    coverAlt: pick("cover_alt", a.cover_alt) ?? "",
    author: pick("author", a.author),
    publishedAt: pick("published_at", a.published_at),
    readMinutes: estimateReadMinutes(body),
    seoTitle: pick("seo_title", a.seo_title),
    seoDescription: pick("seo_description", a.seo_description),
    preview,
  };
}