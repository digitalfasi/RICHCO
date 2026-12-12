import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Footer } from "@/components/Footer";
import { ReviewCard, StarRow } from "@/components/PdpReviews";
import { getCollections, getProductDetail } from "@/server/services/catalog";
import { getPaginatedProductReviews } from "@/server/services/reviews";

export const revalidate = 60;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const p = await getProductDetail((await params).slug);
  if (!p) return {};
  return {
    title: `Customer Reviews — ${p.name} — RICHCO`,
    description: `Read verified customer reviews and ratings for ${p.name}.`,
  };
}

export default async function ProductReviewsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { slug } = await params;
  const p = await getProductDetail(slug);
  if (!p) notFound();

  const sp = await searchParams;
  const rawPage = Number(sp.page ?? "1");
  const requestedPage = Number.isFinite(rawPage) ? Math.floor(rawPage) : 1;

  const [collections, paginated] = await Promise.all([
    getCollections(),
    getPaginatedProductReviews(p.id, requestedPage),
  ]);

  const matchedCollections = collections.filter((c) => p.collections.includes(c.slug));
  const category = matchedCollections.find((c) => c.kind === "category") ?? matchedCollections[0] ?? null;
  const crumbHref = category ? `/shop/${category.slug}` : `/shop/${p.gender}`;
  const crumbLabel = category ? category.name : cap(p.gender);

  const { summary, reviews, pagination } = paginated;
  const avgText = summary.totalCount > 0 ? summary.averageRating.toFixed(1) : "0.0";
  const countLabel = `${summary.totalCount} ${summary.totalCount === 1 ? "review" : "reviews"}`;
  const startIdx = summary.totalCount > 0 ? pagination.offset + 1 : 0;
  const endIdx = Math.min(pagination.offset + pagination.pageSize, summary.totalCount);

  return (
    <>
      <main className="pdpPageMain pdpReviewsPageMain">
        <div className="pdpContainer">
          <nav className="pdpBreadcrumb" aria-label="Breadcrumb">
            <Link href="/">Home</Link>
            <span aria-hidden="true">/</span>
            <Link href={crumbHref}>{crumbLabel}</Link>
            <span aria-hidden="true">/</span>
            <Link href={`/product/${p.slug}`}>{p.name}</Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">Reviews</span>
          </nav>

          <section className="pdpReviewsSection pdpReviewsPageSection" aria-label={`All reviews for ${p.name}`}>
            <div className="pdpReviewsHead">
              <div>
                <div className="kicker">Customer Reviews</div>
                <h1 className="pdpSecTitle">{p.name}</h1>
                <p className="pdpReviewsSub">
                  Showing verified published reviews, newest first.
                </p>
              </div>
              <div className="pdpReviewsHeadRight">
                <div className="pdpReviewsScore">
                  <span className="pdpScoreNum">{avgText}</span>
                  <div>
                    <div className="pdpScoreStars">
                      <StarRow rating={summary.averageRating} label={`${avgText} out of 5 stars`} />
                    </div>
                    <div className="pdpScoreMeta">Based on {countLabel}</div>
                  </div>
                </div>
                <Link href={`/product/${p.slug}#reviews`} className="pdpWriteReviewBtn">
                  ← Back to product
                </Link>
              </div>
            </div>

            <div className="pdpReviewsGrid">
              <div className="pdpRatingBars" aria-label="Rating breakdown">
                {([5, 4, 3, 2, 1] as const).map((star) => {
                  const count = summary.distribution[String(star) as "5" | "4" | "3" | "2" | "1"] ?? 0;
                  const pct = summary.totalCount > 0 ? Math.round((count / summary.totalCount) * 100) : 0;
                  return (
                    <div className="pdpBarRow" key={star}>
                      <span className="pdpBarLabel">{star}★</span>
                      <div className="pdpBarTrack" aria-hidden="true">
                        <div className="pdpBarFill" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="pdpBarPct">{pct}%</span>
                    </div>
                  );
                })}
              </div>

              <div className="pdpReviewsMain">
                {pagination.outOfRange ? (
                  <div className="pdpReviewAlert info" role="status">
                    <strong>Page {pagination.requestedPage} is out of range.</strong>
                    <span>
                      There {pagination.totalPages === 1 ? "is" : "are"} {pagination.totalPages}{" "}
                      {pagination.totalPages === 1 ? "page" : "pages"} of published reviews ({summary.totalCount} total).{" "}
                      <Link href={`/product/${p.slug}/reviews?page=${pagination.totalPages}`} style={{ textDecoration: "underline" }}>
                        Go to page {pagination.totalPages}
                      </Link>
                      .
                    </span>
                  </div>
                ) : reviews.length === 0 ? (
                  <div className="pdpReviewsEmpty">
                    <p className="pdpReviewsEmptyTitle">No published reviews yet for {p.name}.</p>
                    <p className="pdpReviewsEmptyNote">
                      <Link href={`/product/${p.slug}#reviews`} style={{ textDecoration: "underline" }}>
                        Return to the product page
                      </Link>{" "}
                      to share your experience.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="pdpReviewsRangeBar">
                      <span>
                        Showing {startIdx}–{endIdx} of {summary.totalCount} published reviews
                      </span>
                      <span>
                        Page {pagination.page} of {pagination.totalPages}
                      </span>
                    </div>
                    <div className="pdpReviewsList">
                      {reviews.map((review) => (
                        <ReviewCard key={review.id} review={review} />
                      ))}
                    </div>
                  </>
                )}

                {pagination.totalPages > 1 && (
                  <nav className="pdpPagination" aria-label="Reviews pagination">
                    {pagination.hasPrev ? (
                      <Link
                        href={`/product/${p.slug}/reviews?page=${pagination.page - 1}`}
                        className="pdpPageNav"
                      >
                        ← Previous
                      </Link>
                    ) : (
                      <span className="pdpPageNav disabled" aria-disabled="true">
                        ← Previous
                      </span>
                    )}

                    <div className="pdpPageNumbers">
                      {pagination.pageNumbers.map((item, idx) =>
                        item === "ellipsis" ? (
                          <span key={`e-${idx}`} className="pdpPageEllipsis" aria-hidden="true">
                            …
                          </span>
                        ) : item === pagination.page && !pagination.outOfRange ? (
                          <span key={item} className="pdpPageNum active" aria-current="page">
                            {item}
                          </span>
                        ) : (
                          <Link
                            key={item}
                            href={`/product/${p.slug}/reviews?page=${item}`}
                            className="pdpPageNum"
                          >
                            {item}
                          </Link>
                        ),
                      )}
                    </div>

                    {pagination.hasNext ? (
                      <Link
                        href={`/product/${p.slug}/reviews?page=${pagination.page + 1}`}
                        className="pdpPageNav"
                      >
                        Next →
                      </Link>
                    ) : (
                      <span className="pdpPageNav disabled" aria-disabled="true">
                        Next →
                      </span>
                    )}
                  </nav>
                )}
              </div>
            </div>
          </section>
        </div>
      </main>
      <Footer />
    </>
  );
}
