import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Footer } from "@/components/Footer";
import { Img } from "@/components/Img";
import { PdpDeliveryCheck } from "@/components/PdpDeliveryCheck";
import { PdpGallery } from "@/components/PdpGallery";
import { PdpPurchase } from "@/components/PdpPurchase";
import { PdpReviews } from "@/components/PdpReviews";
import { PdpShare } from "@/components/PdpShare";
import { ProductCard } from "@/components/ProductCard";
import { imageUrl } from "@/lib/assets";
import { formatMoney } from "@/lib/format";
import {
  pricesIncludeTax,
  resolveProductPayment,
  resolveProductReturnExchange,
  resolveProductShipping,
} from "@/lib/policy";
import { safeHref } from "@/lib/cms/sections";
import { getCollections, getProductDetail, getProducts, getPublicSettings, listPublishedSlugs } from "@/server/services/catalog";
import { getProductReviewOverview } from "@/server/services/reviews";
import { getPublicProductSizeGuide } from "@/server/services/size-guides";

export const revalidate = 60;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export async function generateStaticParams() { return (await listPublishedSlugs()).products.map((slug) => ({ slug })); }

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const p = await getProductDetail((await params).slug);
  if (!p) return {};
  return { title: `${p.seoTitle ?? p.name} — RICHCO`, description: p.seoDescription ?? p.description ?? undefined, openGraph: { images: [imageUrl(p.cardImage)] } };
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const p = await getProductDetail((await params).slug);
  if (!p) notFound();
  const [all, settings, collections, reviewOverview, sizeGuide] = await Promise.all([
    getProducts(),
    getPublicSettings(),
    getCollections(),
    getProductReviewOverview(p.id),
    getPublicProductSizeGuide(p.id),
  ]);
  const reviewCountLabel = `${reviewOverview.summary.totalCount} ${reviewOverview.summary.totalCount === 1 ? "review" : "reviews"}`;
  const reviewAvgLabel = reviewOverview.summary.totalCount > 0 ? reviewOverview.summary.averageRating.toFixed(1) : "0.0";
  const related = all.filter((x) => x.id !== p.id && (x.collections.some((c) => p.collections.includes(c)) || (x.style !== null && x.style === p.style))).slice(0, 4);
  const str = (v: unknown) => (typeof v === "string" ? v : "");

  const matchedCollections = collections.filter((c) => p.collections.includes(c.slug));
  const category = matchedCollections.find((c) => c.kind === "category") ?? matchedCollections[0] ?? null;
  const crumbHref = category ? `/shop/${category.slug}` : `/shop/${p.gender}`;
  const crumbLabel = category ? category.name : cap(p.gender);

  const onlineReady = settings["payments.online_provider_ready"] === true && Boolean(settings["payments.online_provider"]);
  const payPolicy = resolveProductPayment(settings, p.paymentPolicy, onlineReady);
  const rePolicy = resolveProductReturnExchange(settings, p.returnExchangePolicy);
  const shipPolicy = resolveProductShipping(settings, p.shippingPolicy);

  const retDays = rePolicy.returnsWindowDays !== null && rePolicy.returnsWindowDays > 0 ? rePolicy.returnsWindowDays : null;
  const excDays = rePolicy.exchangesWindowDays !== null && rePolicy.exchangesWindowDays > 0 ? rePolicy.exchangesWindowDays : null;
  const reSummary =
    rePolicy.returns && rePolicy.exchanges
      ? retDays && excDays
        ? retDays === excDays
          ? `${retDays}-day returns & exchanges accepted`
          : `${retDays}-day returns & ${excDays}-day exchanges accepted`
        : retDays
          ? `${retDays}-day returns & exchanges accepted`
          : excDays
            ? `Returns & ${excDays}-day exchanges accepted`
            : "Returns & exchanges accepted under store policy"
      : rePolicy.returns
        ? retDays
          ? `${retDays}-day returns accepted`
          : "Returns accepted under store policy"
        : rePolicy.exchanges
          ? excDays
            ? `${excDays}-day exchanges accepted`
            : "Exchanges accepted under store policy"
          : null;

  const discountPct =
    p.comparePaise !== null && p.comparePaise > p.pricePaise
      ? Math.round(((p.comparePaise - p.pricePaise) / p.comparePaise) * 100)
      : null;

  const ld = {
    "@context": "https://schema.org", "@type": "Product", name: p.name, description: p.description ?? undefined,
    image: p.images.map(imageUrl), color: p.color ?? undefined, material: p.material ?? undefined, brand: { "@type": "Brand", name: "RICHCO" },
    offers: { "@type": "Offer", priceCurrency: "INR", price: (p.pricePaise / 100).toFixed(2),
      availability: p.variants.some((v) => v.inStock) ? "https://schema.org/InStock" : "https://schema.org/OutOfStock" },
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      <main className="pdpPageMain">
        <div className="pdpContainer">
          <nav className="pdpBreadcrumb" aria-label="Breadcrumb">
            <Link href="/">Home</Link>
            <span aria-hidden="true">/</span>
            <Link href={safeHref(crumbHref)}>{crumbLabel}</Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{p.name}</span>
          </nav>

          <section className="pdp">
            <PdpGallery productId={p.id} productName={p.name} images={p.images} />

            <aside className="pdpInfo">
              <div className="pdpKickerRow">
                <span className="pdpSub">{cap(p.gender)}{p.style ? ` · ${p.style}` : ""}</span>
                <div className="pdpHeadActions">
                  {p.badge && <span className="pdpBadge">{p.badge}</span>}
                  <PdpShare title={p.name} slug={p.slug} />
                </div>
              </div>

              <h1 className="pdpName">{p.name}</h1>

              <div className="pdpRatingRow">
                <a href="#reviews" className="pdpRatingChip" aria-label={`${reviewAvgLabel} out of 5 stars, ${reviewCountLabel}. Jump to reviews.`}>
                  <span className="pdpRatingStar" aria-hidden="true">★</span>
                  <b>{reviewAvgLabel}</b>
                  <span>{reviewCountLabel}</span>
                </a>
                <a href="#reviews" className="pdpReadReviews">Read reviews ↓</a>
              </div>

              <div className="pdpPriceBlock">
                <div className="pdpPriceRow">
                  <span className="pdpPrice">{formatMoney(p.pricePaise)}</span>
                  {p.comparePaise !== null && p.comparePaise > p.pricePaise && (
                    <span className="pdpCompare">{formatMoney(p.comparePaise)}</span>
                  )}
                  {discountPct !== null && discountPct > 0 && (
                    <span className="pdpDiscount">Save {discountPct}%</span>
                  )}
                </div>
                {pricesIncludeTax(settings) && <div className="tax">Inclusive of all taxes</div>}
              </div>

              {p.color && (
                <div className="pdpSection">
                  <div className="pdLabel">
                    <span>Colour — {p.color}</span>
                  </div>
                  <div className="colorRow">
                    <button type="button" className="colorCard active" title={p.color}>
                      <Img name={p.cardImage} alt={p.color} />
                    </button>
                  </div>
                </div>
              )}

              <PdpPurchase
                variants={p.variants}
                pricePaise={p.pricePaise}
                comparePaise={p.comparePaise}
                discountPct={discountPct}
                productName={p.name}
                sizeGuide={sizeGuide}
              />

              <PdpDeliveryCheck
                shippingAvailable={shipPolicy.available}
                deliveryEstimate={shipPolicy.deliveryEstimate}
                serviceAreas={shipPolicy.serviceAreas}
                flatFeePaise={shipPolicy.flatFeePaise}
                freeThresholdPaise={shipPolicy.freeThresholdPaise}
                codAvailable={payPolicy.cod}
                onlineAvailable={payPolicy.online}
              />

              <div className="service">
                {payPolicy.cod && <div className="serviceLine"><i>₹</i> Cash on Delivery available</div>}
                {payPolicy.online && <div className="serviceLine"><i>◈</i> Online Payment available</div>}
                {!payPolicy.cod && !payPolicy.online && <div className="serviceLine"><i>!</i> Payment currently unavailable for this product</div>}
                {shipPolicy.available ? (
                  <>
                    {shipPolicy.freeThresholdPaise !== null && (
                      <div className="serviceLine"><i>▣</i> Complimentary shipping on orders above {formatMoney(shipPolicy.freeThresholdPaise)}</div>
                    )}
                    {shipPolicy.deliveryEstimate && <div className="serviceLine"><i>◷</i> {shipPolicy.deliveryEstimate}</div>}
                  </>
                ) : (
                  <div className="serviceLine"><i>▣</i> Shipping unavailable for this product</div>
                )}
                {reSummary ? (
                  <div className="serviceLine"><i>{rePolicy.returns && rePolicy.exchanges ? "↻" : rePolicy.returns ? "↻" : "⇄"}</i> {reSummary}</div>
                ) : (
                  <div className="serviceLine"><i>×</i> Returns and exchanges unavailable for this product</div>
                )}
              </div>
            </aside>
          </section>

          <section className="pdpDetailsSection" aria-label="Product specifications">
            <div className="pdpDetailsGrid">
              <div>
                <div className="kicker">Craft &amp; Specification</div>
                <h2 className="pdpSecTitle">Product details</h2>
              </div>
              <div>
                <details className="acc" open><summary>Product details</summary><p>{p.description}</p></details>
                <details className="acc"><summary>Materials</summary><p>{p.material}.</p></details>
                <details className="acc"><summary>Shipping, Returns &amp; Exchanges</summary>
                  <p>{str(settings["product.shipping_returns_note"])} See our <Link href={safeHref("/shipping")} style={{ textDecoration: "underline" }}>Shipping</Link> and <Link href={safeHref("/returns")} style={{ textDecoration: "underline" }}>Returns</Link> pages.</p>
                </details>
                {p.attributes.map((a) => <details className="acc" key={a.key}><summary>{a.key.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())}</summary><p>{a.value}</p></details>)}
                {str(settings["product.care_default"]) && !p.attributes.some((a) => a.key === "care") && <details className="acc"><summary>Care</summary><p>{str(settings["product.care_default"])}</p></details>}
              </div>
            </div>
          </section>

          <PdpReviews productId={p.id} productName={p.name} productSlug={p.slug} overview={reviewOverview} />
        </div>

        <section className="section pdpRelatedSection">
          <div className="sectionHead">
            <div><div className="kicker">Continue exploring</div><h2>You may also like.</h2></div>
            <Link className="viewAll" href={safeHref(crumbHref)}>View all →</Link>
          </div>
          <div className="pdpRelatedGrid">{related.map((r) => <ProductCard key={r.id} p={r} />)}</div>
        </section>
      </main>
      <Footer />
    </>
  );
}
