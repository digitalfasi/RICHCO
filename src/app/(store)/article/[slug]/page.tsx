import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Markdown from "react-markdown";
import { PreviewBanner } from "@/components/cms/CmsPage";
import { Footer } from "@/components/Footer";
import { Img } from "@/components/Img";
import { createPublicClient } from "@/lib/supabase/public";
import { getArticle, getArticleCards } from "@/server/services/content";

export const revalidate = 60;

export async function generateStaticParams() {
  const { data } = await createPublicClient().from("journal_articles").select("slug");
  return (data ?? []).map((a) => ({ slug: a.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const a = await getArticle((await params).slug);
  return a ? { title: `${a.seoTitle ?? a.title} — RICHCO`, description: a.seoDescription ?? undefined } : {};
}

/** Markdown is rendered by react-markdown: raw HTML in the source is NOT interpreted (escaped), and only http(s)/mailto links are allowed. */
const safeUrl = (u: string) => (/^(https?:|mailto:|\/(?!\/)|#)/i.test(u) ? u : "");

function fmtDate(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export default async function ArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [a, allArticles] = await Promise.all([getArticle(slug), getArticleCards()]);
  if (!a) notFound();

  const related = allArticles.filter((item) => item.slug !== a.slug).slice(0, 2);
  const pubDate = fmtDate(a.publishedAt);

  return (
    <>
      {a.preview && <PreviewBanner />}
      <main className="vaultArticleMain">
        <div className="vaultArticleWrap">
          <nav className="pdpBreadcrumb" aria-label="Breadcrumb">
            <Link href="/">Home</Link>
            <span aria-hidden="true">/</span>
            <Link href="/journal">The Vault</Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{a.title}</span>
          </nav>

          <header className="vaultArticleHeader">
            <div className="vaultMeta">
              {a.kicker && <span className="vaultKicker">{a.kicker}</span>}
              {pubDate && <span>{pubDate}</span>}
              <span>{a.readMinutes} min read</span>
            </div>
            <h1>{a.title}</h1>
            {a.excerpt && a.excerpt !== a.title && <p className="vaultArticleIntro">{a.excerpt}</p>}
            {a.author && <div className="vaultArticleAuthor">By {a.author}</div>}
          </header>

          {a.cover && (
            <div className="vaultArticleCover">
              <Img name={a.cover} alt={a.coverAlt || a.title} priority />
            </div>
          )}

          <article className="vaultArticleBody">
            <Markdown urlTransform={safeUrl} skipHtml disallowedElements={["img", "iframe", "script"]}>
              {a.body}
            </Markdown>
            <div className="vaultArticleActions">
              <Link className="btn btnDark" href="/shop/all">
                Shop the collection →
              </Link>
              <Link className="vaultBackLink" href="/journal">
                ← Back to The Vault
              </Link>
            </div>
          </article>

          {related.length > 0 && (
            <section className="vaultRelated" aria-label="Related editorial stories">
              <div className="vaultRelatedHead">
                <div className="kicker">Continue Reading</div>
                <h2>More from The Vault</h2>
              </div>
              <div className="vaultGrid">
                {related.map((item) => (
                  <Link href={`/article/${item.slug}`} className="vaultCard" key={item.slug}>
                    <div className="vaultCardMedia">
                      {item.cover && <Img name={item.cover} alt={item.coverAlt || item.title} />}
                    </div>
                    <div className="vaultCardBody">
                      <div className="vaultMeta">
                        {item.kicker && <span className="vaultKicker">{item.kicker}</span>}
                        {item.readMinutes && <span>{item.readMinutes} min read</span>}
                      </div>
                      <h3>{item.title}</h3>
                      <span className="vaultReadLink">Read story →</span>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
