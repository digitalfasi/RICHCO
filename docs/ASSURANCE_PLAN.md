# Remaining assurance work (not done; requirements and recommendations)

## 1. Screen-reader testing (manual)
Automated axe checks cannot judge reading order, announcement quality or real keyboard flow.
* **Who/what:** one tester on **NVDA + Firefox/Chrome (Windows)** and one on **VoiceOver + Safari (iOS)**; ideally one TalkBack pass (Android). Optionally a user with real assistive-tech experience.
* **Scope (≈ 1 day):** home, shop + filters + "Load more", product page (size selection, add to bag), bag drawer, search overlay, checkout + payment modal hand-off, order history, account forms and errors; Admin: login, product editor, order detail, dialogs.
* **Pass criteria:** every control has an accessible name/role/state; focus order is logical; drawers trap/restore focus; dynamic updates are announced (cart count, "N pieces", toasts, form errors); no keyboard traps; zoom 200% and reflow at 320 px work.
* **Known design-owned items to settle first:** colour contrast of small grey/gold text and the footer heading order (see `docs/V23_DEVIATIONS.md`).

## 2. Penetration test
* **Who:** an independent firm or freelancer (CERT-In-empanelled auditors are common in India); not the developer. Budget typically a few days of effort; scope quotes vary widely.
* **When:** on a **staging** environment with production-like config (real Supabase project, Upstash, tunnel-free HTTPS) after the open decisions are settled — i.e. before go-live.
* **Scope to hand over:** web app + REST API (`docs/ADMIN_API.md`, route inventory test), auth/session/guest-merge, RLS policies and SECURITY DEFINER functions, payment/webhook/refund flows (test keys), file upload, CMS content rendering, rate limiting, headers/CSP, dependency audit. Provide test accounts for customer/staff/admin and a webhook secret.
* **Rules of engagement:** no load/DoS testing on shared infrastructure; no testing against production data; findings reported with severity and retest included in the price.
* **Our readiness evidence:** `docs/STAGE8_AUDIT.md`, 290 DB tests, 100+ API tests, per-route auth inventory, concurrency suites.

## 3. Multi-instance load test
Local tests ran against one Node process and one local database.
* **Environment:** staging with **≥ 2 app instances** behind the real load balancer/CDN, Supabase at the production plan size, Upstash enabled, Razorpay **mock** (never hit the real provider with load).
* **Tool:** k6 (or the existing `scripts/perf/load.mjs` for smoke) with seeded data (`scripts/perf/seed.sql`, 3,000 products / 5,000 orders baseline; scale up to expected catalogue).
* **Scenarios:** browse (home, shop filters/paging, product) at expected peak ×3; add-to-cart/wishlist; sign-in/registration bursts; **checkout stampede for scarce stock** (hundreds of buyers, a handful of units) across instances; admin order/inventory lists with a large orders table; maintenance cron running mid-test.
* **Pass criteria (proposal; please confirm targets):** storefront p95 < 500 ms (cached) and < 1.5 s (dynamic); error rate < 0.5 %; zero oversold units; zero duplicate payments/refunds; rate limiter shared across instances (a single IP gets 429 regardless of instance); DB CPU < 70 %, connection count within the pooler limit.
* **Things to watch:** Supabase connection limits (use the pooler URL for serverless), ISR cache consistency across instances (host-provided shared cache), cold starts.

## 4. Other open items for go-live (tracked, not started)
Error monitoring + alerting, uptime checks, backup/restore drill on the production plan, DB migration runbook for production, secrets rotation procedure, privacy policy/terms/cookie text (business content), CSP storefront decision (`docs/SECURITY_CSP.md`).
