/* Starter content for each section type when an editor adds a new section. All values satisfy src/lib/cms/sections.ts. */
const btn = (label = "Shop now →", href = "/shop/all", style = "white") => ({ label, href, style });
const tile = (title = "New tile") => ({ image: "the-oxford-view-2.jpg", title, href: "/shop/all", alt: title, tone: "dToneInk", sub: "THE EDIT" });
const card = () => ({ title: "New card", image: "the-oxford-view-1.jpg", text: "Describe this card." });

export type Template = { label: string; make: () => Record<string, unknown> };
export const SECTION_TEMPLATES: Record<string, Template> = {
  hero_desktop: { label: "Hero banner (desktop)", make: () => ({ type: "hero", variant: "desktop", image: "richco-hero-clean.png", alt: "Hero image", kicker: "KICKER", title: "HEADLINE", text: "Supporting text.", buttons: [btn("Shop men →", "/shop/men"), btn("Shop women →", "/shop/women", "outline")] }) },
  hero_mobile: { label: "Hero banner (mobile)", make: () => ({ type: "hero", variant: "mobile", image: "richco-mobile-hero-cluster.png", alt: "Hero image", kicker: "KICKER", title: "HEADLINE", buttons: [btn("SHOP MEN →", "/shop/men", "light"), btn("SHOP WOMEN →", "/shop/women", "gold")] }) },
  benefits: { label: "Benefits strip", make: () => ({ type: "benefits", variant: "desktop", items: [{ icon: "◌", title: "Premium leather", text: "Thoughtfully selected" }] }) },
  rail_desktop: { label: "Product showcase (desktop rail)", make: () => ({ type: "product_rail", variant: "rail", kicker: "Featured", heading: "Selected for you.", link: { label: "View all →", href: "/shop/all" }, source: { mode: "featured", limit: 6 } }) },
  rail_mobile: { label: "Product showcase (mobile tiles)", make: () => ({ type: "product_rail", variant: "tiles", source: { mode: "featured", limit: 6 } }) },
  limited_desktop: { label: "Feature banner (desktop)", make: () => ({ type: "limited_edition", variant: "desktop", image: "richco-mobile-limited-derby-still-life.png", alt: "Feature", kicker: "LIMITED EDITION", heading: "Headline", text: "Describe the feature.", meta: "DETAIL", button: btn("Explore now →", "/shop/all") }) },
  limited_mobile: { label: "Feature banner (mobile)", make: () => ({ type: "limited_edition", variant: "mobile", image: "richco-mobile-limited-derby-still-life.png", alt: "Feature", kicker: "LIMITED EDITION", heading: "HEADLINE", text: "Describe the feature.", ctaLabel: "EXPLORE NOW →", ariaLabel: "Explore", href: "/shop/all" }) },
  tiles_desktop: { label: "Collection tiles (desktop)", make: () => ({ type: "collection_tiles", variant: "desktop", kicker: "Explore", heading: "Collections", link: { label: "View all →", href: "/shop/all" }, tiles: [tile("Formal"), tile("Casual")] }) },
  tiles_mobile: { label: "Collection tiles (mobile)", make: () => ({ type: "collection_tiles", variant: "mobile", tiles: [{ ...tile("FORMAL"), tone: "toneInk", sub: undefined }, { ...tile("CASUAL"), tone: "toneSage", sub: undefined }] }) },
  promo_desktop: { label: "Editorial promo (desktop)", make: () => ({ type: "editorial_promo", variant: "desktop", kicker: "THE EDIT", headingLines: ["Made to be", "remembered."], text: "Promo text.", button: btn("Explore →", "/shop/all"), image: "the-chelsea-view-2.jpg", alt: "Promo", stamp: { title: "RICHCO", sub: "THE STANDARD" } }) },
  promo_mobile: { label: "Editorial promo (mobile)", make: () => ({ type: "editorial_promo", variant: "mobile", kicker: "THE EDIT", headingLines: ["Made to be", "remembered."], text: "Promo text.", button: btn("EXPLORE →", "/shop/all"), band: ["MADE TO BE NOTICED", "BUILT TO BE KEPT"], bottom: "RICHCO" }) },
  closing_desktop: { label: "Closing banner (desktop)", make: () => ({ type: "closing", variant: "desktop", brand: "RICHCO", kicker: "RICHCO", heading: "Closing line.", text: "Short description.", links: [{ label: "Men", href: "/shop/men" }] }) },
  closing_mobile: { label: "Closing banner (mobile)", make: () => ({ type: "closing", variant: "mobile", brand: "RICHCO", text: "Short description.", links: [{ label: "MEN", href: "/shop/men" }] }) },
  page_hero: { label: "Page hero (title + image)", make: () => ({ type: "page_hero", kicker: "RICHCO", title: "Page title", intro: "Intro text.", image: "the-oxford-view-1.jpg", alt: "Page image" }) },
  feature_split: { label: "Two feature blocks", make: () => ({ type: "feature_split", features: [{ tone: "dark", kicker: "RICHCO", heading: "Heading", text: "Text.", cta: btn("Explore →", "/shop/all", "dark") }, { tone: "light", kicker: "RICHCO", heading: "Heading", text: "Text.", cta: btn("Explore →", "/shop/all", "dark") }] }) },
  card_grid: { label: "Card grid", make: () => ({ type: "card_grid", kicker: "RICHCO", heading: "Cards", cards: [card(), card(), card()] }) },
  process: { label: "Numbered steps", make: () => ({ type: "process", items: [{ no: "01", title: "Step one", text: "Describe." }, { no: "02", title: "Step two", text: "Describe." }] }) },
  size_table: { label: "Size chart", make: () => ({ type: "size_table", kicker: "SIZES", heading: "Size chart", columns: ["Size", "Measurement"], rows: [["7", "25 cm"]] }) },
  fit_notes: { label: "Fit notes", make: () => ({ type: "fit_notes", kicker: "FIT", heading: "Notes", notes: [{ title: "Note", text: "Text." }] }) },
  contact_form: { label: "Contact form + details", make: () => ({ type: "contact_form", kicker: "SEND A NOTE", heading: "Let’s talk.", infoTitle: "Customer care", infoText: "How we can help." }) },
  about_hero: { label: "About: hero", make: () => ({ type: "about_hero", image: "richco-hero-clean.png", alt: "About", kicker: "ABOUT", headingLines: ["Line one,", "line two."], text: "Intro." }) },
  about_intro: { label: "About: intro", make: () => ({ type: "about_intro", kicker: "OUR VIEW", heading: "Heading", text: "Text." }) },
  about_feature: { label: "About: image + stats", make: () => ({ type: "about_feature", image: "the-loafer-view-2.jpg", alt: "Feature", kicker: "DETAIL", heading: "Heading", text: "Text.", stats: [{ value: "10", label: "Silhouettes" }] }) },
  about_banner: { label: "About: banner", make: () => ({ type: "about_banner", image: "the-oxford-view-2.jpg", alt: "Banner", kicker: "THE STANDARD", headingLines: ["Line one.", "Line two."], button: btn("Explore →", "/shop/all") }) },
  article_list: { label: "Journal article list", make: () => ({ type: "article_list" }) },
  title_block: { label: "Title block", make: () => ({ type: "title_block", kicker: "RICHCO", title: "Title", text: "Intro text." }) },
};
export const sectionLabel = (s: Record<string, unknown>) => {
  const hit = Object.values(SECTION_TEMPLATES).find((t) => { const m = t.make(); return m.type === s.type && (m.variant ?? null) === (s.variant ?? null); });
  return hit?.label ?? String(s.type);
};