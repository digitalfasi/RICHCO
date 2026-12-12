import type { Metadata } from "next";
import { CmsPage } from "@/components/cms/CmsPage";
import { getPageContent } from "@/server/services/content";

export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  const p = await getPageContent("home");
  return p?.seoTitle ? { title: p.seoTitle, description: p.seoDescription ?? undefined } : {};
}

export default function HomePage() {
  return <CmsPage slug="home" />;
}