# RICHCO — Storefront audit

Date: 2026-11-23. Scope: the whole customer-facing site (code, local database, automated test results, and the running local app). V23 design and RICHCO brand identity are **kept**; no redesign is recommended.
Legend: **[V]** verified in code/DB/tests · **[U]** not verified (reason given) · **P0–P3** priority (definitions in the roadmap).

## 1. Summary
The storefront is functionally complete for a first launch: browse, search, filter, wishlist, cart, registration/login, checkout with Razorpay (test mode), order history, journal and content pages, all CMS-driven and visually within 0.2% of V23 on most pages. The remaining gaps are mostly **business content and policies you have not supplied** (shipping, returns, contact details), a **contact form that does not send anything**, and a few **missing standard ecommerce features** (reviews, returns portal, public order lookup, back-in-stock capture).

## 2. Area by area
| Area | Works well [V] | Incomplete / confusing | Recommendation | Pri |
|---|---|---|---|---|
| **Homepage & hero** | CMS-driven sections; separate desktop/mobile heroes; hero titles editable (40 chars); responsive tested at 3 widths | Mobile "Limited Edition" block says The Derby but links to The Oxford (V23 behaviour, your decision pending) | Resolve link; no layout change | P2 |
| **Header / nav / footer** | Nav, footer and announcement bar are CMS content; RICHCO logo fixed; skip link and keyboard focus | Footer links About, Craftsmanship, Journal, Size, Shipping, Returns, Contact, Account. **No Privacy Policy or Terms pages** exist; the Shipping/Returns pages carry only the V23 content because policies are unset | Add Privacy and Terms pages and real policy text once you supply it (Comet's footer lists all of these) | P1 |
| **Shop & collections** | Server-side filtering/sorting/paging (24 per page + Load more); gender, collection, style, colour, max price filters; URL per collection | Filters are not reflected in the URL (cannot share a filtered view); sort has only Featured / price low-high | Optional: URL-synced filters; "Newest" sort | P3 |
| **Product listing cards** | Badge, price, compare-at price, hover image, wishlist heart, real links | No "low stock" or "sold out" label on cards | Show "Sold out" when no size is available (data exists) | P2 |
| **Product detail** | Gallery, size selector with sold-out sizes disabled, structured data (JSON-LD), Open Graph, description/attributes from CMS | V23's demo lines (offer price, 7-day returns, free shipping) are **hidden** because policies are unset; size-guide link present [V]; no reviews; no "notify me when back in stock" | Restore delivery/returns block driven by Settings after you confirm policies; back-in-stock capture | P1 / P2 |
| **Variants, sizes, colours, SKUs** | Variants are size-per-product; colour is a product attribute (one colour per product); SKU unique; availability = quantity − reserved | A colour is a separate product, so there is no colour switcher on one product page (matches V23) | Keep; optionally group colour siblings later | P3 |
| **Search** | Header search overlay queries the catalogue API (name, gender, style, colour), debounced, cancels stale requests | Search is "contains" over at most 500 products fetched then filtered in memory (not database search); no suggestions/typo tolerance; no "no results" tips beyond empty message | Move search into the database (the trigram indexes already exist for admin) when the catalogue grows | P2 |
| **Cart** | Server-side cart, survives reload and sign-in (guest → customer merge), stock-capped, quantity controls | Cart drawer shows no shipping/tax estimate because those settings are unset | Show once policies set | P1 |
| **Wishlist** | Heart toggle, saved page, merges on sign-in | No share/back-in-stock | — | P3 |
| **Registration / login / account** | Email confirmation, password reset, profile, addresses, order list; rate limits; real forms replace V23 placeholders | Account page copy differs from V23 (placeholder removed) | Keep | — |
| **Checkout & payment** | Sign-in required; address; server-side price/stock check; Razorpay test mode; retry unpaid orders; stock reserved with expiry; idempotent | Real Razorpay Checkout not yet run with real test keys **[U]**; shipping/GST lines absent (unset); no order-confirmation page copy review | Run the Razorpay test procedure; add shipping/GST lines after you confirm values | P1 |
| **Orders & tracking** | Customer order history and detail with timeline, status labels, carrier/tracking number, customer can cancel an unpaid order; cancelling a paid order is only allowed inside the cancellation window, which is **unset**, so it is currently refused [V] | No public "track my order" lookup for guests; no return/exchange request | Add "Track order" by order number + email; returns portal after policy | P2 |
| **Content pages, journal, articles** | CMS pages, Markdown journal (sanitised), preview, publishing | Article pages differ from V23 by 9–15% pixels (demo labels removed) | Keep | — |
| **Contact & support** | Accessible labelled form | **Does not send or store anything** (shows "Messaging isn't connected yet"); no real email/phone/address shown (unset) | Connect: store enquiries in an Admin inbox and email you | P1 |
| **Responsive** | Desktop/tablet/mobile checked by pixel-diff and e2e; no horizontal overflow | Tablet product page differs ~10% from V23 (removed demo block) | Keep | — |
| **SEO** | `sitemap.xml`, `robots.txt`, per-page titles/descriptions from CMS, product JSON-LD, Open Graph on product pages | Open Graph/Twitter cards only on products (not home/collections/articles) **[V]**; `robots.txt` does not list `/account` or `/admin` (admin is `noindex` by metadata) | Add OG to home/collection/article; disallow `/admin` and `/account` | P2 |
| **Images** | All from Supabase Storage; lazy loading; alt text required; three very large editorial PNGs (1.6–2.5 MB) | Not re-encoded (awaiting your approval) | Re-encode to WebP/AVIF | P2 |
| **Accessibility** | Axe: 0 critical/serious on admin; storefront only the design-owned contrast/heading-order items; keyboard tests pass | Contrast/heading-order fixes awaiting your approval; no manual screen-reader pass **[U]** | See V23_DEVIATIONS.md, ASSURANCE_PLAN.md | P2 |
| **Loading / empty / error states** | Branded 404 and error pages; empty cart/wishlist/search messages; Load-more spinner and retry | No route-level loading skeletons (pages are statically rendered so it is mostly invisible) | Fine as is | P3 |
| **Navigation consistency** | Same header/footer everywhere; cart count in header | Nav links are CMS data: a typo or deleted collection can leave a dead link (no link checker) | Add an Admin "broken link" check | P3 |

## 3. Things that do not exist yet (customer-facing)
Product reviews; discount/promo codes (the order table has a `discount_paise` column but nothing writes it); gift cards; returns/exchange portal; guest order lookup; back-in-stock notification; store locator; WhatsApp/live chat; multi-currency; analytics/tracking (no traffic or conversion data is collected at all). None of these should be built before the matching business decisions are made.

## 4. Business-content blockers (cannot be solved in code)
Shipping fee and free-shipping threshold; GST handling; return window and conditions; cancellation window; real support email/phone/address; privacy policy, terms, shipping and return policy text. These are Settings values marked *unconfirmed* in the database; the storefront and checkout deliberately show no values until confirmed.

## 5. Verified-but-limited claims
- Test results: 123 browser tests, 112 API tests, 290 database tests and 18 unit tests pass (local).
- **[U]** Real-device mobile behaviour, real browsers other than Chromium, real screen readers, real payment provider, real email delivery, production-scale performance.

## 6. Owner decisions applied (2026-11-23)
- **Policies stay unconfigured.** Shipping charge, free-shipping threshold, GST, returns/exchanges, cancellation, support contact, Privacy Policy and Terms are pending your confirmation. The storefront keeps showing no shipping/GST values; **no placeholder policy is published**. Footer links to Privacy/Terms appear only after you supply and publish the text.
- **Vocabulary (approved 2026-11-23):** "Department" replaces "Gender" in the Admin **and** as the storefront filter title (Men/Women). Not implemented yet (Phase A5).
- Customer-facing order status words (account order page, emails) must follow the same approved wording — approved set: Payment pending, Order confirmed, Preparing your order, Shipped, Delivered, Cancelled, Refund in progress, Partially refunded, Refunded. Not implemented yet (Phase A5).
- **Live checkout** will be blocked until mandatory policies are configured; test mode and local development stay open (Phase B6).
- Customer counts and any customer-facing statistics never include anonymous guest profiles.
- The contact form remains unconnected until the Enquiries inbox (Phase B5) is built.
