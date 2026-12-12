import { z } from "zod";

/** Shared by the storefront renderer (defensive parse) and the Admin API (strict validation). */
const text = (max = 600) => z.string().max(max);
/** Homepage hero headline: short by design (the V23 hero layout is built for one or two words). Shared limit with the Admin editor. */
export const HERO_TITLE_MAX = 40;
export const MAX_HERO_BANNERS = 7;
const heroTitle = z.string().trim().min(1, "Hero title is required").max(HERO_TITLE_MAX, `Hero title must be at most ${HERO_TITLE_MAX} characters`);
const href = z.string().max(500).refine((h) => /^\/(?!\/)[A-Za-z0-9/_\-?=&#.%]*$/.test(h) || /^https:\/\/\S+$/.test(h), "href must be a relative path or https URL");
const media = z.string().min(1).max(300).regex(/^[A-Za-z0-9][A-Za-z0-9._\-/]*$/, "invalid media path").refine((m) => !m.includes(".."), "invalid media path");
const button = z.object({ label: text(80), href, style: z.enum(["white", "outline", "dark", "light", "gold"]).default("white") });
const link = z.object({ label: text(80), href });
const card = z.object({
  title: text(120), image: media, text: text(500),
  textWhenSet: text(500).optional(), settingKey: z.string().regex(/^[a-z0-9_.]+$/).optional(), format: z.enum(["money", "text"]).optional(),
});
const tile = z.object({ image: media, title: text(80), href, alt: text(200), tone: z.string().regex(/^[A-Za-z]+$/).max(30), sub: text(60).optional() });
const variant = z.enum(["desktop", "mobile"]);
export const heroBannerSchema = z.object({
  id: text(40),
  media_type: z.enum(["image", "video"]).default("image"),
  image: media.optional(),
  mobile_image: media.optional(),
  video_path: media.optional(),
  mobile_video_path: media.optional(),
  alt: text(200),
  kicker: text(80),
  title: heroTitle,
  text: text(400).optional(),
  buttons: z.array(button).max(3),
  status: z.enum(["published", "hidden"]).default("published"),
});
export type HeroBanner = z.infer<typeof heroBannerSchema>;

export function hasUsableBannerMedia(b: HeroBanner, variant: "desktop" | "mobile"): boolean {
  if (b.media_type === "video") {
    return !!(variant === "mobile" ? (b.mobile_video_path || b.video_path) : b.video_path);
  }
  return !!(variant === "mobile" ? (b.mobile_image || b.image) : b.image);
}

export function expandPublishedBanners(banners: HeroBanner[] | undefined, variant: "desktop" | "mobile"): HeroBanner[] {
  const out: HeroBanner[] = [];
  for (const b of banners ?? []) {
    if (b.status !== "published") continue;
    const hasImg = !!(variant === "mobile" ? (b.mobile_image || b.image) : b.image);
    const hasVid = !!(variant === "mobile" ? (b.mobile_video_path || b.video_path) : b.video_path);
    if (hasImg && hasVid) {
      const imgSlide: HeroBanner = { ...b, id: `${b.id}-img`, media_type: "image" };
      const vidSlide: HeroBanner = { ...b, id: `${b.id}-vid`, media_type: "video" };
      if (b.media_type === "video") out.push(vidSlide, imgSlide);
      else out.push(imgSlide, vidSlide);
    } else if (hasImg) {
      out.push({ ...b, media_type: "image" });
    } else if (hasVid) {
      out.push({ ...b, media_type: "video" });
    }
  }
  return out;
}

export const sectionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("hero"), variant, image: media.optional(), alt: text(200), kicker: text(80), title: heroTitle, text: text(400).optional(), buttons: z.array(button).max(3), banners: z.array(heroBannerSchema).max(MAX_HERO_BANNERS).optional() }),
  z.object({ type: z.literal("benefits"), variant, items: z.array(z.object({
    icon: text(4), title: text(80), text: text(120), policy: z.enum(["shipping", "returns"]).optional(), fallbackTitle: text(80).optional(), fallbackText: text(120).optional() })).max(8) }),
  z.object({ type: z.literal("product_rail"), variant: z.enum(["rail", "tiles"]), kicker: text(80).optional(), heading: text(120).optional(), link: link.optional(),
    source: z.object({ mode: z.enum(["manual", "featured", "new", "collection"]), slugs: z.array(z.string()).max(24).optional(), collection: z.string().optional(), limit: z.number().int().min(1).max(24).optional() }) }),
  z.discriminatedUnion("variant", [
    z.object({ type: z.literal("limited_edition"), variant: z.literal("desktop"), image: media, alt: text(200), kicker: text(80), heading: text(80), text: text(400), meta: text(60), priceProductSlug: z.string().optional(), button: button }),
    z.object({ type: z.literal("limited_edition"), variant: z.literal("mobile"), image: media, alt: text(200), kicker: text(80), heading: text(80), text: text(400), ctaLabel: text(60), ariaLabel: text(120), href }),
  ]),
  z.object({ type: z.literal("collection_tiles"), variant, kicker: text(80).optional(), heading: text(120).optional(), link: link.optional(), tiles: z.array(tile).max(8) }),
  z.object({ type: z.literal("editorial_promo"), variant, kicker: text(80), headingLines: z.array(text(80)).min(1).max(3), text: text(400), button: button,
    image: media.optional(), alt: text(200).optional(), stamp: z.object({ title: text(40), sub: text(40) }).optional(), band: z.array(text(60)).max(3).optional(), bottom: text(40).optional() }),
  z.object({ type: z.literal("closing"), variant, brand: text(40), kicker: text(60).optional(), heading: text(120).optional(), text: text(300).optional(), links: z.array(link).max(8) }),
  z.object({ type: z.literal("page_hero"), kicker: text(80), title: text(120), intro: text(400), image: media, alt: text(200) }),
  z.object({ type: z.literal("feature_split"), hidden: z.boolean().optional(), features: z.array(z.object({ tone: z.enum(["dark", "light"]), kicker: text(80), heading: text(160), text: text(800), cta: button })).min(1).max(2) }),
  z.object({ type: z.literal("card_grid"), hidden: z.boolean().optional(), kicker: text(80).optional(), heading: text(160).optional(), cards: z.array(card).max(12) }),
  z.object({ type: z.literal("process"), hidden: z.boolean().optional(), items: z.array(z.object({ no: text(4), title: text(60), text: text(200) })).max(6) }),
  z.object({ type: z.literal("size_table"), kicker: text(80), heading: text(160), columns: z.tuple([text(60), text(60)]), rows: z.array(z.tuple([text(20), text(60)])).max(40) }),
  z.object({ type: z.literal("fit_notes"), kicker: text(80), heading: text(160), notes: z.array(z.object({ title: text(60), text: text(300) })).max(6) }),
  z.object({ type: z.literal("contact_form"), kicker: text(80), heading: text(120), infoTitle: text(120), infoText: text(300) }),
  z.object({ type: z.literal("account_panel"), welcomeKicker: text(60), welcomeHeading: text(120), welcomeText: text(300), spaceKicker: text(60), spaceHeading: text(120), spaceText: text(300),
    links: z.array(link).max(4), cards: z.array(card).max(6) }),
  z.object({ type: z.literal("about_hero"), hidden: z.boolean().optional(), image: media, alt: text(200), focalPoint: z.enum(["center", "top", "bottom", "left", "right"]).optional(), kicker: text(80), headingLines: z.array(text(80)).min(1).max(3), text: text(400) }),
  z.object({ type: z.literal("about_intro"), hidden: z.boolean().optional(), kicker: text(80), heading: text(160), text: text(800) }),
  z.object({ type: z.literal("about_feature"), hidden: z.boolean().optional(), image: media, alt: text(200), focalPoint: z.enum(["center", "top", "bottom", "left", "right"]).optional(), layout: z.enum(["image-left", "image-right"]).optional(), kicker: text(80), heading: text(160), text: text(500), stats: z.array(z.object({ value: text(12), label: text(60) })).max(4), cta: button.optional() }),
  z.object({ type: z.literal("about_banner"), hidden: z.boolean().optional(), image: media, alt: text(200), focalPoint: z.enum(["center", "top", "bottom", "left", "right"]).optional(), kicker: text(80), headingLines: z.array(text(80)).min(1).max(3), button: button }),
  z.object({ type: z.literal("article_list") }),
  z.object({ type: z.literal("title_block"), kicker: text(80), title: text(120).optional(), text: text(400).optional() }),
]);

export type Section = z.infer<typeof sectionSchema>;
export const sectionsSchema = z.array(sectionSchema).max(60);
export type Button = z.infer<typeof button>;
export type Card = z.infer<typeof card>;

/** Only same-site paths or https URLs may ever be rendered as links. */
export function safeHref(h: string | null | undefined): string {
  return h && (/^\/(?!\/)/.test(h) || /^https:\/\//.test(h)) ? h : "#";
}

/** Parse leniently: invalid sections are dropped (and reported) so one bad edit cannot take the storefront down. */
export function parseSections(raw: unknown): { sections: Section[]; invalid: number } {
  if (!Array.isArray(raw)) return { sections: [], invalid: 0 };
  const sections: Section[] = [];
  let invalid = 0;
  for (const s of raw) { const r = sectionSchema.safeParse(s); if (r.success) sections.push(r.data); else invalid++; }
  return { sections, invalid };
}
