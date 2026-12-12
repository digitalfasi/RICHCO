# Stage 8 — QA, security, performance and accessibility audit

Scope: Stages 1–7 (local Supabase only, Razorpay mock, email outbox mode). No policy values were set (shipping/GST/returns/cancellation remain unset).

## Findings and fixes (by severity)

### High
| # | Finding | Fix | Verified by |
|---|---|---|---|
| H1 | **Double-refund race**: two simultaneous refund/cancel requests (e.g. two admins) both passed the "remaining amount" check and both called the provider. | Refund is *reserved* under the order row lock before the provider call (`reserve_refund`), placeholder replaced by the real refund (`record_refund`), released on provider failure, stale placeholders purged. | pgTAP (8 new), API concurrency tests (3 parallel cancels → 1 provider refund, 1 restock) |
| H2 | **Staff-side RLS performance**: policies called `is_staff()` once *per row* (orders list 60 ms/5k rows; 1–2 s average under load; errors at 50 concurrent). | `(select is_staff())` InitPlan wrap on every policy (no behaviour change). | EXPLAIN before/after; load test (admin orders p50 1396→219 ms; admin products 818→135 ms; customer orders 640→140 ms; 0 errors) |

### Medium
| # | Finding | Fix |
|---|---|---|
| M1 | Rate limiting existed only on auth endpoints. | Per-IP/user limits on checkout (10/min), verify (30/min), cart, wishlist, catalogue, webhook, admin writes (120/min), uploads (30/min); `Retry-After`. Live test with production defaults. Shared-store requirement documented (OPERATIONS.md). |
| M2 | CSRF gaps: admin media upload (multipart) had no cross-site check; bodyless DELETE relied on Origin only. | `crossSite()` (Origin + `Sec-Fetch-Site`) on every cookie-authenticated mutating route incl. multipart/DELETE; inventory test proves **every** state-changing handler returns 403 cross-site. |
| M3 | No security headers. | CSP (Razorpay + own Supabase origin only, `frame-ancestors 'none'`, `object-src 'none'`), `nosniff`, `X-Frame-Options`, Referrer-Policy, Permissions-Policy, HSTS (https only), `X-Powered-By` removed. Tested on storefront, admin and API. |
| M4 | Logs could contain PII/secrets via error text (DB error details include values). | Central logger with key- and pattern-based redaction (emails, JWTs, provider keys, bearer tokens, addresses, notes); no raw `console.error` left. Unit-tested. |
| M5 | Customer order timeline returned in arbitrary order. | Explicit ordering. |
| M6 | Refund over-request surfaced as HTTP 500. | Mapped to 422/409. |
| M7 | Shop page loads up to 500 products and filters client-side (≈680 KB at 500; products beyond 500 are not shown). | **Not changed** (needs a design decision: server-side filtered pagination). Safe for the current catalogue; see Risks. |

### Low
| # | Finding | Fix |
|---|---|---|
| L1 | `variant_availability` view inherited ALL privileges for anon/authenticated (non-exploitable join view). | SELECT only; trigger helper `enforce_version` not callable via API. pgTAP regression tests. |
| L2 | Public `/api/health` used the service-role key. | Anonymous client, no-store, minimal payload. |
| L3 | Media reference paths allowed arbitrary characters. | Strict charset in zod (CMS + admin). |
| L4 | Webhook read the whole body before size check. | `content-length` pre-check + rate limit. |
| L5 | Maintenance was one transaction-like step. | Three independent steps, `207` + `errors[]`; GET/Bearer for Vercel Cron; `vercel.json`. |
| L6 | Admin "link buttons" rendered dark-on-dark (CSS specificity) — visible defect found by axe. | Fixed. |
| L7 | Admin section editor nested interactive controls (invalid ARIA). | Restructured. |

### Verified OK (no change needed)
No public table without RLS; every SECURITY DEFINER function pins `search_path`; money/stock/merge functions executable by service role only; no write policy without a staff/owner check; storage write policies staff-only; **no secrets in the client bundle** (all server secrets scanned in `.next/static`); `npm audit --omit=dev`: 0 vulnerabilities; SVG uploads rejected; Markdown/XSS sanitising; webhook HMAC on raw body with constant-time compare and event-id idempotency; amounts/status re-verified with the provider; **every one of the 51 route files** returns 401/403/422 as documented for anonymous callers (automated inventory test).

## Performance (synthetic 3,000 products / 15k variants / 5,000 orders; local Docker, single machine)
Query plans (all < 12 ms): product listing, gender page, slug lookup, collection page, order history, order status filter, variant availability — all index-backed. ILIKE admin searches were sequential scans (≈10 ms @5k rows): trigram GIN indexes added (0.4 ms).
HTTP (p50 / p95, 10 concurrent): `/` 45/90 ms (ISR), product page 31/49 ms, cart 38/87 ms; admin products 135/198 ms; admin orders search 219/328 ms; customer orders 140/215 ms. `/shop/all` = 680 KB at 500 products (see M7).
Images: below-the-fold and display:none variants are now lazy (a phone no longer downloads the 2 MB desktop hero and 2.5 MB still-life PNG); hero/logo/product-primary prioritised. Remaining recommendation: re-encode the three large editorial PNGs (2.1/1.6/2.5 MB) to WebP/AVIF at equal visual quality — **not done** (approved artwork; needs your approval). Public catalogue API now sends `s-maxage=30, stale-while-revalidate=120`.

## Accessibility (axe-core, WCAG 2.0/2.1 A+AA + best practice; 12 storefront pages × 3 viewports, 15 admin pages × 2 viewports, dialogs/drawers)
Admin: **0 violations** (critical/serious/moderate) incl. contrast. Storefront: 0 critical/serious/moderate except two **report-only, design-owned** rules: `color-contrast` (V23 small muted grey/gold text: footer copyright, kickers, hero intro text, collection tile captions, PDP meta) and `heading-order` (V23 footer `h4` directly under `h1/h2`). Fixed: unlabeled contact form fields/select (critical), product-card links, scrollable gallery keyboard access, landmarks (announcement region, `main` on admin login/error), mobile `h1`, closed drawer/search no longer tabbable (`inert`), Escape closes drawer/menu, focus moves into the drawer, skip link, visible keyboard focus ring (keyboard only), admin dialogs, table header names. Keyboard tests: skip link, cart via keyboard, Escape, focus indicator, size selection (`aria-pressed`).

## Not covered / limitations
No real Razorpay Checkout (needs test keys); no real email delivery (disabled by request); no load test on a production-like multi-instance host; no screen-reader (NVDA/VoiceOver) manual pass; no penetration test by a third party.
