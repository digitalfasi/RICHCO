import Link from "next/link";
import { notFound } from "next/navigation";
import { Footer } from "../Footer";
import { RenderSections } from "./Sections";
import { getArticleCards, getPageContent } from "@/server/services/content";
import { getProducts, getPublicSettings } from "@/server/services/catalog";

export function PreviewBanner() {
  return (
    <div style={{ position: "fixed", bottom: 12, left: 12, zIndex: 400, background: "#171513", color: "#fff", padding: "8px 12px", fontSize: 12, borderRadius: 4 }}>
      Preview mode (unpublished changes visible) · <Link href="/api/preview/exit" prefetch={false} style={{ textDecoration: "underline" }}>Exit</Link>
    </div>
  );
}

/** Renders any CMS page (pages table) with the V23 markup. */
export async function CmsPage({ slug, titleOverride }: { slug: string; titleOverride?: string }) {
  const page = await getPageContent(slug);
  if (!page) notFound();
  const needs = (t: string) => page.sections.some((s) => s.type === t);
  const [products, settings, articles] = await Promise.all([
    page.sections.some((s) => s.type === "product_rail" || s.type === "limited_edition") ? getProducts() : [],
    getPublicSettings(),
    needs("article_list") ? getArticleCards() : [],
  ]);
  const sections = slug === "home" ? page.sections.filter((s) => s.type !== "closing") : page.sections;
  return (
    <>
      {page.preview && <PreviewBanner />}
      <main className={page.sections[0]?.type === "about_hero" ? "aboutPage" : undefined}>
        <RenderSections sections={sections} ctx={{ products, settings, articles, titleOverride }} />
      </main>
      <Footer />
    </>
  );
}