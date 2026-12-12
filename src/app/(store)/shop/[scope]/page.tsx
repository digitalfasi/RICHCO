import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Footer } from "@/components/Footer";
import { ShopBrowser } from "@/components/ShopBrowser";
import { BASE_SCOPES, scopeTitle } from "@/lib/scope";
import { getCollections, getProductsPage, getShopFacets, listPublishedSlugs } from "@/server/services/catalog";
import { getPageContent } from "@/server/services/content";

export const revalidate = 60;

export async function generateStaticParams() {
  const { collections } = await listPublishedSlugs();
  return [...BASE_SCOPES, ...collections].map((scope) => ({ scope }));
}

async function resolve(scope: string) {
  const collections = await getCollections();
  const col = collections.find((c) => c.slug === scope);
  if (!col && !(BASE_SCOPES as readonly string[]).includes(scope)) return null;
  return { collections, col };
}

export async function generateMetadata({ params }: { params: Promise<{ scope: string }> }): Promise<Metadata> {
  const { scope } = await params;
  const r = await resolve(scope);
  return r ? { title: `${scopeTitle(scope, r.col?.name)} — RICHCO`, description: r.col?.description ?? undefined } : {};
}

export default async function ShopPage({ params }: { params: Promise<{ scope: string }> }) {
  const { scope } = await params;
  const r = await resolve(scope);
  if (!r) notFound();
  const isGender = scope === "men" || scope === "women";
  const [{ products, total }, facets, page] = await Promise.all([
    getProductsPage({ limit: 24, offset: 0, genders: isGender ? [scope] : undefined, collections: r.col ? [scope] : undefined, newOnly: scope === "new" }),
    getShopFacets(), getPageContent("shop")]);
  const block = page?.sections.find((s) => s.type === "title_block");
  const intro = r.col?.description ?? (block && block.type === "title_block" ? block.text : undefined);
  return (
    <>
      <main>
        <section className="shopTitle">
          <div className="kicker">RICHCO / SHOP</div><h1>{scopeTitle(scope, r.col?.name)}</h1>
          {intro && <p>{intro}</p>}
        </section>
        <ShopBrowser key={scope} initialProducts={products} initialTotal={total} facets={facets} collections={r.collections} scope={scope} />
      </main>
      <Footer />
    </>
  );
}
