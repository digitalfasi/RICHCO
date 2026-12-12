# Rate limiting

## Current state (implemented)
`src/server/ratelimit.ts` has one async `allow(key, limit)` with two backends:

| Backend | When | Behaviour |
|---|---|---|
| **Shared — Upstash Redis (REST)** | `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` set | Fixed-window counter (`INCR` + `EXPIRE NX`, one HTTP pipeline call, key `rc:rl:<scope>:<id>:<window>`). Correct across all instances/regions. No extra npm dependency. |
| **In-memory** | not configured (local dev, tests) **or Redis unreachable** | Per-instance sliding window. |

* **Fail-open with a safety net:** if Redis errors or exceeds 800 ms, the request is limited by the in-memory counter instead, a `rate_limit_store_unavailable` warning is logged, and a 10 s circuit breaker avoids adding latency while Redis is down.
* In production without Redis a `rate_limit_in_memory` warning is logged once per instance (visible in monitoring).
* Limits (per minute): auth endpoints 10/IP; checkout 10/user; payment verify 30/user; other customer writes 60/user; cart & wishlist 120/IP; catalogue 240/IP; webhook 600/IP; admin writes 120/user; uploads 30/user. `AUTH_RATE_LIMIT_PER_MIN` is the base (default 10) — **never raise it in production**.
* Tested: `tests/unit/ratelimit-shared.test.ts` (fake Upstash REST server: counting, per-key isolation, window roll-over, bearer token, outage fallback) and `tests/api/ratelimit-live.test.ts` (real 429 + `Retry-After` with production defaults).

## Client IP
Keys use the first `X-Forwarded-For` entry. This is only trustworthy behind a platform that **overwrites** the header (Vercel, Cloudflare, most managed hosts). If you self-host, put the proxy in front and make it overwrite/strip client-supplied `X-Forwarded-For`, otherwise an attacker can rotate the header to dodge per-IP limits (per-user limits on authenticated routes are unaffected).

## Setting up Upstash (needs your account — not done)
1. Create a Redis database in the **region closest to the app** (latency is on the request path: ~1–10 ms same-region).
2. Copy the REST URL and **read-write** token into the host's environment as `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` (server-only, never `NEXT_PUBLIC_`).
3. Deploy, then confirm: `rate_limit_in_memory` warning no longer appears and keys `rc:rl:*` show in the Upstash data browser.
Cost: each limited request is one REST call (2 Redis commands). The free tier is enough for early traffic; verify current limits/pricing on upstash.com before launch. Alternatives with the same interface (replace `allowShared`): Vercel KV/Marketplace Redis, Cloudflare rate-limiting rules at the edge (recommended **in addition** for volumetric abuse), self-hosted Redis.

## What rate limiting does NOT replace
Volumetric DDoS protection belongs at the edge (host/CDN WAF). Keep Supabase Auth's own limits enabled in the production project.
