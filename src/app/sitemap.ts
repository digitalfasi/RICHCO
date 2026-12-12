import type { MetadataRoute } from "next";
import { createPublicClient } from "@/lib/supabase/public";

export const revalidate = 300;

/** Built from the database: only published products, pages, articles and collections appear. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const db = createPublicClient();
  const [p, pg, a, c] = await Promise.all([
    db.from("products").select("slug, updated_at"), db.from("pages").select("slug, updated_at"),
    db.from("journal_articles").select("slug, updated_at"), db.from("collections").select("slug"),
  ]);
  const skip = new Set(["home", "shop"]);
  return [
    { url: `${base}/` },
    ...["all", "men", "women"].map((s) => ({ url: `${base}/shop/${s}` })),
    ...(c.data ?? []).map((x) => ({ url: `${base}/shop/${x.slug}` })),
    ...(pg.data ?? []).filter((x) => !skip.has(x.slug)).map((x) => ({ url: `${base}/${x.slug}`, lastModified: x.updated_at })),
    ...(a.data ?? []).map((x) => ({ url: `${base}/article/${x.slug}`, lastModified: x.updated_at })),
    ...(p.data ?? []).map((x) => ({ url: `${base}/product/${x.slug}`, lastModified: x.updated_at })),
  ];
}