import type { Metadata } from "next";
import { CmsPage } from "@/components/cms/CmsPage";
import { createPublicClient } from "@/lib/supabase/public";
import { getPageContent } from "@/server/services/content";
import { notFound } from "next/navigation";

export const revalidate = 60;
const RESERVED = new Set(["home", "shop", "product", "article", "checkout", "wishlist", "api", "admin"]);

export async function generateStaticParams() {
  const { data } = await createPublicClient().from("pages").select("slug");
  return (data ?? []).map((p) => ({ slug: p.slug })).filter((p) => !RESERVED.has(p.slug));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const p = await getPageContent(slug);
  if (!p) return {};
  return { title: `${p.seoTitle ?? p.title} — RICHCO`, description: p.seoDescription ?? undefined };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (RESERVED.has(slug)) notFound();
  return <CmsPage slug={slug} />;
}