# Content-Security-Policy plan

## Implemented now
| Surface | Policy | Why |
|---|---|---|
| **Admin console** (`/admin/**`) | **Strict, per-request nonce**: `script-src 'self' 'nonce-…' 'strict-dynamic'` — **no `'unsafe-inline'` scripts**, no third-party script hosts, `frame-src 'none'`, Supabase origin only for connect/img. Fresh nonce each request, set in `src/proxy.ts`. Admin layout is `force-dynamic` so Next.js stamps the nonce on its own scripts. | The admin is the highest-value XSS target (staff sessions, content editing). |
| **Public storefront & API** | Static CSP from `next.config.ts`: `'self'` + `'unsafe-inline'` scripts + `https://checkout.razorpay.com`; `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`. | See below. |
Verified: admin e2e suite (login, every module, dialogs) runs under the strict policy; `tests/api/security-inventory.test.ts` asserts nonce present, `unsafe-inline` absent, nonce changes per request.

## Why the storefront still allows inline scripts
A nonce must be generated per request, which forces **every page to be rendered per request** (no static/ISR, no CDN caching, no PPR) — Next.js docs: "slower initial loads, higher server load, higher hosting cost". The storefront is deliberately ISR (home p50 ≈ 45 ms). Remaining XSS defences on the storefront: React escaping, Markdown with raw HTML disabled, strict URL schemes (`javascript:` stripped), validated JSON sections, no user-generated HTML anywhere.

## Options for the storefront (decision needed)
| Option | Security | Performance / cost | Risk |
|---|---|---|---|
| A. Keep static CSP (current) | Good (inline allowed) | Best | None |
| B. **SRI hash-based CSP** (`experimental.sri`, Next 16 docs) | Strong, keeps static pages | Unchanged | Experimental flag; needs a spike to confirm Turbopack support and Razorpay Checkout compatibility |
| C. Nonce on all pages | Strongest | Every page dynamic: more compute, no CDN cache | Higher hosting cost; slower first byte |
**Recommendation:** A at launch (already strong, admin hardened), then a time-boxed spike of B in Stage 10 on a staging build; choose C only if a compliance requirement demands it.

## Rollout safety
Use `Content-Security-Policy-Report-Only` first on any new policy and watch for violations before enforcing. Add a `report-to` endpoint (or the host's CSP reporting) before tightening the storefront.
