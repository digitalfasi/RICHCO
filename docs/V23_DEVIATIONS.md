# V23 visual / content deviations — for your approval

Measured with `tests/visual/compare.mjs` (full-page pixel diff, prototype vs app) at desktop 1440, tablet 820, mobile 390, plus a text-level comparison of the rendered pages. **Nothing in sections B–D has been changed without being listed here; no design-owned difference will be changed until you approve it.**

## Result summary
Pages with essentially no difference (≤ 0.2 %): home, shop (all/men/women/filters), about, journal, size, craftsmanship on all viewports (shop is unchanged by the new server-side pagination: 0.02–0.06 %). Interaction states (hover, heart, filter, sort, mobile menu/filter, empty cart) ≤ 0.15 %.

| Page | Desktop | Tablet | Mobile | Cause (section below) |
|---|---|---|---|---|
| Product page | 0.39 % | 9.9–10.3 % | 19.7 % | B2, B3 |
| Journal article | 9.3 % | 11.7 % | 14.8 % | B1 |
| Contact | 0.10 % | 0.16 % | 17.6 % | B4 |
| Account | 0.95 % | 7.3 % | 23.6 % | B5 |
| Craftsmanship | 0.04 % | 0.07 % | 1.0 % | B1, B4 |
| Interactions | size-9 selected 1.29 % / 3.24 % (m), cart filled ≤ 0.68 %, toast 1.29 % | | search open 0.5 % | B2, C2 |

The differences are mostly **vertical shifts** (the app page is shorter or taller by a few rows), which a pixel diff magnifies. They come from content that was removed or replaced, not from re-styled components.

## B. Content deviations (business-owned; approval needed to change)
| # | Prototype | App | Why | Options / recommendation |
|---|---|---|---|---|
| B1 | Footer line "Prototype · Demo data"; notes such as "Prototype editorial content. Production article content will be CMS-driven." and "Real CMS/API data can replace the demo content later." | Removed | They are development labels, not customer copy | **Keep removed** (recommended). Restore only if you want them. |
| B2 | PDP lines: "Get it at: ₹ 8,499 — Demo offer for prototype presentation", "Free 7-day returns and exchanges", "Free shipping on qualifying orders" | **Not shown** | They state commercial promises (offer price, returns, shipping). You told me not to invent shipping/returns policy; showing them would promise terms that do not exist in the system. | Provide your real policies and I will bring the block back, driven by Settings (CMS) so it always matches checkout. Until then **keep hidden** (recommended). |
| B3 | PDP description ended with "The RICHCO prototype keeps this product-specific content isolated so the CMS/API can replace it later." | Sentence removed (description is CMS text) | Development text | Keep removed. |
| B4 | Contact page showed "Email — care@richco.example"; craftsmanship page ends with demo note | Placeholder email removed. The form (labelled for accessibility) does not send anything yet: submitting shows "Messaging isn’t connected yet" (no backend for enquiries exists) | A fake address must not be shown to customers | Give me the real support email/phone/address and I will show them (Settings). Decide whether the contact form should store enquiries for the admin and/or email them (needs Resend), or be replaced by a plain mailto link. |
| B5 | Account page: placeholder "EMAIL OR MOBILE / CONTINUE", "ready for the future customer authentication flow" | Real sign-in / register / forgot-password forms and, when signed in, orders and addresses | Authentication is built | Keep (functional requirement). Layout is the same shell; copy is new. |

## C. Behaviour/appearance changes made for accessibility or performance (your approval requested)
| # | Change | Visible effect |
|---|---|---|
| C1 | Skip-to-content link | Invisible until a keyboard user presses Tab. |
| C2 | Gold keyboard-focus outline (`:focus-visible`) | Appears for keyboard navigation only; also on the mobile search box when the overlay opens and focus moves there (0.5 % diff). Mouse users see nothing new. |
| C3 | Lazy-loaded below-the-fold images; hero/logo/product image prioritised | None visible; saves several MB on phones. |
| C4 | Product-card name is a real link; closed drawers are removed from the tab order | None visible. |
| C5 | Shop shows 24 products then a "LOAD MORE" button (only when there are more than 24) | With today's 10 products nothing changes. |
**Recommendation:** approve C1–C5 (they are invisible or keyboard-only).

## D. Design-owned accessibility gaps (WCAG 2.1 AA colour contrast) — NOT changed, awaiting your approval
Measured by axe on the live app. Fix = a small colour darkening; the minimal proposals below meet 4.5:1 (3:1 for large text) while staying visually close.

| Element (where) | Now | Ratio | Proposed | New ratio |
|---|---|---|---|---|
| Muted grey kicker/intro text on cream (About/Size/Shipping/Contact/Account hero copy, home end block) `#7d756e` | on `#faf9f7` / `#f0e9e0` / `#efe8df` | 4.29 / 3.75 / 3.72 | `#6a625b` | 5.7 / 5.0 / 4.9 |
| Product-page meta text (mobile) `#7c736a` on `#f3f1ed` | | 4.12 | `#6a625b` | 5.3 |
| Mobile hero kicker `#8a745a` on `#e9decf` | | 3.34 | `#6e5a42` | 4.9 |
| Large process numbers (Shipping page) `#b79b6e` on white | | 2.64 (needs 3) | `#947649` | 4.25 |
| Gold small caption `#a17f4e` on `#f8f7f5` (PDP angles) | | 3.46 | `#8a5f2d` | 5.2 |
| Footer copyright `#5f5e5c` on `#171513` | | 2.81 | `#a8a6a3` | 7.5 |
| Collection tile captions: sage `#44504a` on `#aebfb6`, cocoa `#d5ccc8` on `#735547` | | 4.38 / 4.26 | `#3a453f` / `#e4dcd8` | 5.2 / 5.0 |
| **Heading order**: footer column titles are `h4` directly after `h2/h3` | — | — | change tag level only (same look) | — |
**Recommendation:** approve all rows. They darken or lighten text by a few percent, do not alter layout, and bring the storefront to zero known automated WCAG AA failures. If you prefer not to touch the V23 palette, the alternative is to accept these as documented exceptions (not recommended: they are on small, informational text that low-vision users rely on).

## E. Content/name items (see `STAGE9_DECISIONS.md` D)
* Hero headings: the prototype's dummy names AUREN (desktop) and VAREL (mobile) were replaced, at your request, by the editable headline **NEW COLLECTION**; the mobile hero image alt text is now "RICHCO leather footwear". Layout, images, buttons and kicker are unchanged.
* Mobile "Limited Edition": heading/image/label say **The Derby**, link goes to **The Oxford** — reproduced exactly; stored as one CMS field (`/product/the-oxford`).
