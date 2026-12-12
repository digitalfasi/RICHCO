import Link from "next/link";
import { Fragment } from "react";
import { expandPublishedBanners, safeHref, type Button, type Card, type Section } from "@/lib/cms/sections";
import { formatMoney } from "@/lib/format";
import { freeShippingThresholdPaise, returnWindowDays } from "@/lib/policy";
import type { ArticleCard, ProductCardData, PublicSettings } from "@/lib/types";
import { AuthPanel } from "../account/AuthPanel";
import { ContactForm } from "../ContactForm";
import { HeroCarousel } from "./HeroCarousel";
import { VaultEditorial } from "./VaultEditorial";
import { Img } from "../Img";
import { ProductCard } from "../ProductCard";

/**
 * Renders CMS sections with the exact V23 markup/classes. One component per section type; every field comes from
 * the database (pages.sections). Links are filtered through safeHref; all text is rendered as React text (no raw HTML).
 */
export interface RenderCtx {
  products: ProductCardData[];
  settings: PublicSettings;
  articles: ArticleCard[];
  titleOverride?: string;
}

const A = ({ href, className, children, style, ...rest }: { href: string; className?: string; children: React.ReactNode; style?: React.CSSProperties; "aria-label"?: string }) => (
  <Link href={safeHref(href)} className={className} style={style} {...rest}>{children}</Link>
);
const btnClass = (s: Button["style"]) => ({ white: "btn btnWhite", outline: "btn btnOutline", dark: "btn btnDark", light: "mBtn light", gold: "mBtn gold" }[s]);
const Lines = ({ lines, em = true }: { lines: string[]; em?: boolean }) => (
  <>{lines.map((l, i) => <Fragment key={i}>{i > 0 && <br />}{em && i === lines.length - 1 && lines.length > 1 ? <em>{l}</em> : l}</Fragment>)}</>
);

function pickProducts(s: Extract<Section, { type: "product_rail" }>, all: ProductCardData[]): ProductCardData[] {
  const { mode, slugs, collection, limit } = s.source;
  let list: ProductCardData[];
  if (mode === "manual") list = (slugs ?? []).map((sl) => all.find((p) => p.slug === sl)).filter((p): p is ProductCardData => !!p);
  else if (mode === "featured") list = all.filter((p) => p.isFeatured);
  else if (mode === "new") list = all.filter((p) => p.isNew);
  else list = all.filter((p) => collection && p.collections.includes(collection));
  return list.slice(0, limit ?? (s.variant === "tiles" ? 6 : 12));
}

function cardText(c: Card, settings: PublicSettings): string {
  if (c.settingKey && c.textWhenSet) {
    const v = settings[c.settingKey];
    if (typeof v === "number") return c.textWhenSet.replace("{value}", c.format === "money" ? formatMoney(v) : String(v));
    if (typeof v === "string" && v) return c.textWhenSet.replace("{value}", v);
  }
  return c.text;
}

function Cards({ cards, settings }: { cards: Card[]; settings: PublicSettings }) {
  return (
    <>{cards.map((c) => (
      <article className="contentCard" key={c.title}>
        <div className="contentCardImage"><Img name={c.image} alt={c.title} /></div>
        <div className="contentCardBody"><h3>{c.title}</h3><p>{cardText(c, settings)}</p></div>
      </article>
    ))}</>
  );
}

const Header = ({ kicker, heading }: { kicker?: string; heading?: string }) =>
  kicker || heading ? <div className="contentBandHeader"><div>{kicker && <div className="kicker">{kicker}</div>}{heading && <h2>{heading}</h2>}</div></div> : null;

const FOCAL_POS: Record<string, string> = {
  center: "center center",
  top: "center top",
  bottom: "center bottom",
  left: "left center",
  right: "right center",
};

function renderOne(s: Section, ctx: RenderCtx, key: number): React.ReactNode {
  if ("hidden" in s && s.hidden) return null;
  const { settings } = ctx;
  switch (s.type) {
    case "hero": {
      const hasBannerList = Array.isArray(s.banners);
      const usable = expandPublishedBanners(s.banners, s.variant);

      if (hasBannerList && usable.length === 0) {
        return s.variant === "desktop" ? (
          <section className="hero heroDesktop" key={key} aria-label="Homepage banners">
            <div style={{ width: "100%", height: "100%", background: "#171513" }} />
            <div className="heroCopy">
              <div className="heroK">RICHCO</div>
              <h1>No Banner Available</h1>
              <p>Currently No Banner Available.</p>
            </div>
          </section>
        ) : (
          <section className="mHomeHero" aria-label="RICHCO mobile hero" key={key}>
            <div className="mHeroKicker">RICHCO</div>
            <div className="mHeroTitle" role="heading" aria-level={1}>No Banner Available</div>
            <p style={{ fontSize: 13, color: "var(--muted, #6f675c)", margin: "6px 0 12px" }}>Currently No Banner Available.</p>
          </section>
        );
      }

      if (usable.length > 1 || (usable.length === 1 && usable[0].media_type === "video")) {
        return <HeroCarousel key={key} variant={s.variant} banners={usable} />;
      }
      const b = usable[0];
      const img = b ? (s.variant === "mobile" ? (b.mobile_image || b.image) : b.image) : s.image;
      const alt = b?.alt ?? s.alt;
      const kicker = b?.kicker ?? s.kicker;
      const title = b?.title ?? s.title;
      const text = b ? b.text : s.text;
      const buttons = b?.buttons ?? s.buttons;
      return s.variant === "desktop" ? (
        <section className="hero heroDesktop" key={key}>
          {img ? <Img name={img} alt={alt} fetchPriority="high" /> : <div style={{ width: "100%", height: "100%", background: "#171513" }} />}
          <div className="heroCopy">
            <div className="heroK">{kicker}</div><h1>{title}</h1>{text && <p>{text}</p>}
            <div className="heroBtns">{buttons.map((bt) => <A key={bt.label} className={btnClass(bt.style)} href={bt.href}>{bt.label}</A>)}</div>
          </div>
          <div className="heroDots"><i className="active" /><i /><i /></div>
        </section>
      ) : (
        <section className="mHomeHero" aria-label="RICHCO mobile hero" key={key}>
          <div className="mHeroKicker">{kicker}</div><div className="mHeroTitle" role="heading" aria-level={1}>{title}</div>
          <div className="mHeroActions">{buttons.map((bt) => <A key={bt.label} className={btnClass(bt.style)} href={bt.href}>{bt.label}</A>)}</div>
          {img && <div className="mHeroVisual"><Img name={img} alt={alt} fetchPriority="high" /></div>}
        </section>
      );
    }
    case "benefits": {
      const free = freeShippingThresholdPaise(settings) !== null, days = returnWindowDays(settings);
      return (
        <section className="benefits" key={key}>
          {s.items.map((it) => {
            const on = it.policy === "shipping" ? free : it.policy === "returns" ? !!days : true;
            const title = on ? it.title.replace("{days}", String(days ?? "")) : (it.fallbackTitle ?? it.title);
            return <div className="benefit" key={it.title}><div className="bicon">{it.icon}</div><div><b>{title}</b><span>{on ? it.text : (it.fallbackText ?? it.text)}</span></div></div>;
          })}
        </section>
      );
    }
    case "product_rail": {
      const list = pickProducts(s, ctx.products);
      if (s.variant === "tiles") {
        const kickerText = s.kicker?.trim();
        const headingText = s.heading?.trim();
        return (
          <section className="mHomeProducts" aria-label="RICHCO products" key={key}>
            {(kickerText || headingText) && (
              <div className="mHomeHead">
                {kickerText && <div className="kicker mHomeKicker">{kickerText}</div>}
                {headingText && <h2 className="mHomeHeading">{headingText}</h2>}
              </div>
            )}
            <div className="mHomeProductsGrid">
              {list.map((p) => <ProductCard key={p.id} p={p} />)}
            </div>
          </section>
        );
      }
      return (
        <section className="section" key={key}>
          <div className="sectionHead"><div>{s.kicker && <div className="kicker">{s.kicker}</div>}{s.heading && <h2>{s.heading}</h2>}</div>{s.link && <A className="viewAll" href={s.link.href}>{s.link.label}</A>}</div>
          <div className="productRail">{list.map((p) => <ProductCard key={p.id} p={p} />)}</div>
        </section>
      );
    }
    case "limited_edition":
      if (s.variant === "desktop") {
        const price = ctx.products.find((p) => p.slug === s.priceProductSlug)?.pricePaise;
        return (
          <section className="dHomeLimited" aria-label="RICHCO limited edition" key={key}>
            <div className="dLimitedVisual"><Img name={s.image} alt={s.alt} /></div>
            <div className="dLimitedCopy">
              <div className="kicker" style={{ color: "#d8bd8d" }}>{s.kicker}</div><h2>{s.heading}</h2><p>{s.text}</p>
              <div className="dLimitedMeta"><span>{s.meta}</span><span>{price !== undefined ? formatMoney(price) : ""}</span></div>
              <A className="btn btnWhite dLimitedBtn" href={s.button.href}>{s.button.label}</A>
            </div>
          </section>
        );
      }
      return (
        <section className="mHomeLimited" aria-label="RICHCO limited edition" key={key}>
          <div className="mLimitedIntro"><div className="mLimitedKicker">{s.kicker}</div><h2>{s.heading}</h2><p>{s.text}</p></div>
          <A href={s.href} className="mLimitedLink" aria-label={`${s.ctaLabel.replace(/[^A-Za-z0-9 ]/g, "").trim()}: ${s.heading}`}>
            <div className="mLimitedVisual"><Img name={s.image} alt={s.alt} /><span>{s.ctaLabel}</span></div>
          </A>
        </section>
      );
    case "collection_tiles":
      return s.variant === "desktop" ? (
        <section className="dHomeCollections" aria-label="RICHCO collections" key={key}>
          <div className="dCollectionsHeader"><div>{s.kicker && <div className="kicker">{s.kicker}</div>}{s.heading && <h2>{s.heading}</h2>}</div>{s.link && <A className="viewAll" href={s.link.href}>{s.link.label}</A>}</div>
          <div className="dCollectionGrid">
            {s.tiles.map((t) => (
              <A className={`dCollectionTile ${t.tone}`} href={t.href} key={t.title}>
                <div className="dCollectionMedia"><Img name={t.image} alt={t.alt} /><span>RICHCO</span></div>
                <div className="dCollectionFoot"><div><small>{t.sub ?? "THE EDIT"}</small><strong>{t.title}</strong></div><span>SHOP NOW →</span></div>
              </A>
            ))}
          </div>
        </section>
      ) : (
        <section className="mHomeCollections" aria-label="RICHCO collections" key={key}>
          <div className="mCollectionGrid">
            {s.tiles.map((t) => (
              <A className={`mCollectionTile ${t.tone}`} href={t.href} key={t.title}>
                <div className="mCollectionMedia"><Img name={t.image} alt={t.alt} /><span>RICHCO</span></div>
                <div className="mCollectionFoot"><strong>{t.title}</strong><span>SHOP NOW →</span></div>
              </A>
            ))}
          </div>
        </section>
      );
    case "editorial_promo":
      return s.variant === "desktop" ? (
        <section className="dHomePromo" aria-label="RICHCO editorial" key={key}>
          <div className="dPromoCopy">
            <div className="kicker" style={{ color: "#d8bd8d" }}>{s.kicker}</div><h2><Lines lines={s.headingLines} /></h2><p>{s.text}</p>
            <A className={btnClass(s.button.style)} href={s.button.href}>{s.button.label}</A>
          </div>
          <div className="dPromoVisual">
            {s.image && <Img name={s.image} alt={s.alt ?? ""} />}
            {s.stamp && <div className="dPromoStamp">{s.stamp.title}<br /><small>{s.stamp.sub}</small></div>}
          </div>
        </section>
      ) : (
        <section className="mHomePromo" aria-label="RICHCO community edit" key={key}>
          <div className="mPromoTop">
            <div className="mPromoKicker">{s.kicker}</div><h2><Lines lines={s.headingLines} /></h2><p>{s.text}</p>
            <A className="mPromoBtn" href={s.button.href}>{s.button.label}</A>
          </div>
          {s.band && <div className="mPromoBand">{s.band.map((b) => <span key={b}>{b}</span>)}</div>}
          {s.bottom && <div className="mPromoBottom">{s.bottom}</div>}
        </section>
      );
    case "closing":
      return s.variant === "desktop" ? (
        <section className="dHomeEnd" aria-label="RICHCO closing" key={key}>
          <div className="dEndBrand">{s.brand}</div>
          <div className="dEndCopy">{s.kicker && <div className="kicker">{s.kicker}</div>}{s.heading && <h2>{s.heading}</h2>}{s.text && <p>{s.text}</p>}</div>
          <div className="dEndLinks">{s.links.map((l) => <A key={l.href} href={l.href}>{l.label}</A>)}</div>
        </section>
      ) : (
        <section className="mHomeEnd" key={key}>
          <div><span>{s.brand}</span>{s.text && <small>{s.text}</small>}</div>
          <div>{s.links.map((l) => <A key={l.href} href={l.href}>{l.label}</A>)}</div>
        </section>
      );
    case "page_hero":
      return (
        <section className="contentHero" key={key}>
          <div className="contentHeroCopy"><div className="kicker">{s.kicker}</div><h1>{s.title}</h1><p>{s.intro}</p></div>
          <div className="contentHeroImage"><Img name={s.image} alt={s.alt} priority /></div>
        </section>
      );
    case "feature_split":
      return (
        <section className="contentBand" key={key}><div className="contentSplit">
          {s.features.map((f) => (
            <div className={`contentFeature ${f.tone === "light" ? "light" : ""}`} key={f.heading}>
              <div className="kicker" style={f.tone === "dark" ? { color: "#d1b47e" } : undefined}>{f.kicker}</div><h3>{f.heading}</h3><p>{f.text}</p>
              <A className={btnClass(f.cta.style)} style={{ alignSelf: "flex-start", marginTop: 14 }} href={f.cta.href}>{f.cta.label}</A>
            </div>
          ))}
        </div></section>
      );
    case "card_grid":
      return <section className="contentBand" key={key}><Header kicker={s.kicker} heading={s.heading} /><div className="contentGrid3"><Cards cards={s.cards} settings={settings} /></div></section>;
    case "process":
      return <section className="contentBand" key={key}><div className="process">{s.items.map((i) => <div className="processItem" key={i.no}><div className="processNo">{i.no}</div><h4>{i.title}</h4><p>{i.text}</p></div>)}</div></section>;
    case "size_table":
      return (
        <section className="contentBand" key={key}><Header kicker={s.kicker} heading={s.heading} />
          <div className="sizePanel"><table className="sizeTable"><thead><tr><th>{s.columns[0]}</th><th>{s.columns[1]}</th></tr></thead>
            <tbody>{s.rows.map(([a, b]) => <tr key={a}><td>{a}</td><td>{b}</td></tr>)}</tbody></table></div>
        </section>
      );
    case "fit_notes":
      return <section className="contentBand" key={key}><Header kicker={s.kicker} heading={s.heading} /><div className="fitNote">{s.notes.map((n) => <div key={n.title}><b>{n.title}</b><p>{n.text}</p></div>)}</div></section>;
    case "contact_form": {
      const hours = settings["contact.hours"], support = settings["contact.support_text"], email = settings["contact.email"], phone = settings["contact.phone"];
      const item = (icon: string, label: string, v: unknown) => typeof v === "string" && v ? (
        <div className="supportItem"><div className="supportIcon">{icon}</div><div><b style={{ fontSize: 10 }}>{label}</b><p>{v}</p></div></div>) : null;
      return (
        <section className="contentBand" key={key}><Header kicker={s.kicker} heading={s.heading} />
          <div className="supportLayout">
            <ContactForm />
            <div className="supportStack"><div className="infoCard"><h3>{s.infoTitle}</h3><p>{s.infoText}</p>
              <div style={{ marginTop: 22 }}>{item("✉", "Email", email)}{item("☎", "Phone", phone)}{item("◷", "Hours", hours)}{item("⌖", "Support", support)}</div></div></div>
          </div>
        </section>
      );
    }
    case "account_panel":
      return (
        <section className="contentBand" key={key}><div className="accountShell">
          <div className="accountPanel dark"><div className="kicker" style={{ color: "#d5bd8e" }}>{s.welcomeKicker}</div><h2>{s.welcomeHeading}</h2><p>{s.welcomeText}</p>
            <AuthPanel />
            <div className="accountLinks">{s.links.map((l) => <A className="accountLink" href={l.href} key={l.href}><span>{l.label}</span><span>→</span></A>)}</div></div>
          <div className="accountPanel"><div className="kicker">{s.spaceKicker}</div><h2>{s.spaceHeading}</h2><p>{s.spaceText}</p>
            <div className="contentGrid3" style={{ gridTemplateColumns: "1fr", gap: 0, marginTop: 20 }}><Cards cards={s.cards} settings={settings} /></div></div>
        </div></section>
      );
    case "about_hero":
      return (
        <section className="aboutHero" key={key}>
          <Img name={s.image} alt={s.alt} style={s.focalPoint ? { objectPosition: FOCAL_POS[s.focalPoint] ?? "center center" } : undefined} priority />
          <div className="aboutHeroCopy"><div className="kicker" style={{ color: "#dec293" }}>{s.kicker}</div><h1><Lines lines={s.headingLines} /></h1><p>{s.text}</p></div>
        </section>
      );
    case "about_intro":
      return <section className="aboutIntro" key={key}><div><div className="kicker">{s.kicker}</div><h2>{s.heading}</h2></div><p>{s.text}</p></section>;
    case "about_feature":
      return (
        <section className={`aboutGrid${s.layout === "image-right" ? " reverse" : ""}`} key={key}>
          <div className="aboutImage">
            <Img name={s.image} alt={s.alt} style={s.focalPoint ? { objectPosition: FOCAL_POS[s.focalPoint] ?? "center center" } : undefined} />
          </div>
          <div className="aboutCopy">
            <div className="kicker">{s.kicker}</div>
            <h3>{s.heading}</h3>
            <p>{s.text}</p>
            {s.cta && (
              <A className={btnClass(s.cta.style)} style={{ alignSelf: "flex-start", marginTop: 18 }} href={s.cta.href}>
                {s.cta.label}
              </A>
            )}
            <div className="aboutStats">{s.stats.map((x) => <div key={x.label}><b>{x.value}</b><span>{x.label}</span></div>)}</div>
          </div>
        </section>
      );
    case "about_banner":
      return (
        <section className="aboutBanner" key={key}>
          <Img name={s.image} alt={s.alt} style={s.focalPoint ? { objectPosition: FOCAL_POS[s.focalPoint] ?? "center center" } : undefined} />
          <div className="aboutBannerCopy"><div className="kicker" style={{ color: "#dec293" }}>{s.kicker}</div><h2><Lines lines={s.headingLines} em={false} /></h2>
            <A className={btnClass(s.button.style)} href={s.button.href}>{s.button.label}</A></div>
        </section>
      );
    case "article_list":
      return <VaultEditorial articles={ctx.articles} key={key} />;
    case "title_block":
      return <section className="shopTitle" key={key}><div className="kicker">{s.kicker}</div><h1>{ctx.titleOverride ?? s.title}</h1>{s.text && <p>{s.text}</p>}</section>;
  }
}

const group = (s: Section): "desktop" | "mobile" | null => {
  if (!("variant" in s)) return null;
  return s.variant === "desktop" || s.variant === "rail" ? "desktop" : "mobile";
};

/** Consecutive desktop/mobile variant sections are wrapped exactly like V23 (homeDesktopOnly / homeMobileOnly). */
export function RenderSections({ sections, ctx }: { sections: Section[]; ctx: RenderCtx }) {
  const out: React.ReactNode[] = [];
  let i = 0;
  while (i < sections.length) {
    const g = group(sections[i]);
    if (!g) { out.push(renderOne(sections[i], ctx, i)); i++; continue; }
    const start = i;
    const inner: React.ReactNode[] = [];
    while (i < sections.length && group(sections[i]) === g) { inner.push(renderOne(sections[i], ctx, i)); i++; }
    out.push(<div className={g === "desktop" ? "homeDesktopOnly" : "homeMobileOnly"} key={`g${start}`}>{inner}</div>);
  }
  return <>{out}</>;
}
