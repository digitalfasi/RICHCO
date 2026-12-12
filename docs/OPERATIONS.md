# Operations, deployment and shared rate limiting (Stage 8)

## Environment variables (server-only unless prefixed NEXT_PUBLIC_)
| Variable | Purpose / rule |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | public https URL; enables HSTS + `upgrade-insecure-requests` in the CSP when it starts with `https://` |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | browser-safe (RLS protects data) |
| `NEXT_PUBLIC_STORAGE_URL` | Supabase Storage public base (images); also allowed in CSP `img-src` |
| `SUPABASE_SERVICE_ROLE_KEY` | **server only**; used by order/payment functions, webhook, emails, user admin lookups. Never `NEXT_PUBLIC_`. Verified absent from the client bundle. |
| `GUEST_MERGE_SECRET` | >=16 random bytes; signs the pending guest-merge cookie |
| `RAZORPAY_KEY_ID` (must be `rzp_test_…`), `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | test mode only; live keys are refused by code |
| `RAZORPAY_API_BASE` | local mock only; unset in real environments |
| `EMAIL_MODE` (`outbox`\|`resend`), `RESEND_API_KEY`, `EMAIL_FROM` | `outbox` sends nothing (default). Keep disabled until approved |
| `MAINTENANCE_SECRET` (= Vercel `CRON_SECRET`) | >=16 chars; scheduler auth for `/api/internal/maintenance` |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | shared rate-limit store (server-only). **Required in production** with more than one instance — see `docs/RATE_LIMITING.md` |
| `EMAIL_ALLOWLIST` / `EMAIL_REPLAY_BACKLOG` | controlled email tests / backlog replay guard — see `docs/RESEND_TEST_PROCEDURE.md` |
| `AUTH_RATE_LIMIT_PER_MIN` | base limit (default 10); other limits scale from it. **Never set high in production** |
| `APP_ENV` | `local` \| `production` |
Deployment requirements: HTTPS only; secrets in the host's secret store (not in the repo/images); separate Supabase project and keys per environment; Razorpay webhook URL `https://<site>/api/webhooks/razorpay` with the same secret as `RAZORPAY_WEBHOOK_SECRET`; Supabase Auth Site URL/redirects set to the real domain; Auth email provider (SMTP/Resend) configured; confirm `enable_confirmations=true`, password policy, anonymous sign-ins on, and CAPTCHA/rate limits tuned in the Supabase dashboard.

## Logging and monitoring
All server logs are one JSON object per line (`src/server/log.ts`) with automatic redaction (emails, JWTs, keys, secrets, signatures, addresses, notes). Log events to alert on: `unhandled_error`, `razorpay_error`/`razorpay_unreachable`, `guest_merge_failed`, `email_enqueue_failed`, `maintenance_step_failed`, `invalid_sections_skipped`. Ship stdout to the host's log drain (Vercel log drains → Datadog/Axiom/Logtail). Recommended: error tracking (Sentry) with PII scrubbing; uptime monitor on `GET /api/health` (returns 503 when the DB is unreachable); alert when `email_outbox` rows stay `failed`/`pending` > 30 min, when `payment_webhook_events.status='failed'` exists > 15 min, when `orders.refund_required` is true, or when maintenance returns 207.
Audit trail: `audit_logs` (admin UI), `order_status_history`, `inventory_adjustments`, `payment_webhook_events`, `refunds`.

## Scheduler (expired reservations + email retries)
`/api/internal/maintenance` (GET or POST; `x-maintenance-secret` or `Authorization: Bearer`). Runs three independent steps — expire unpaid orders (releases stock), purge stale refund placeholders, retry due emails — and answers `200` (all ok) or `207` with `errors[]`. Idempotent and safe to run concurrently (tested). `vercel.json` schedules it every 10 minutes (Vercel Hobby allows daily crons only → use Pro or an external scheduler). Reservation lifetime: setting `inventory.reservation_minutes` (unset ⇒ technical default 30 min). If the scheduler stops, stock stays reserved for abandoned checkouts (customers see "not enough stock") — alert on `orders` in `pending_payment` older than 2× the reservation time, and run **Admin → Emails → Run maintenance**.

## Rate limiting — current state and required production solution
Implemented (`src/server/ratelimit.ts`, `limits.ts`): sliding-window limits per IP (auth, cart, wishlist, catalogue, webhook) and per user (checkout 10/min, verify 30/min, other writes 60–120/min, uploads 30/min). It is **in-memory per server instance**: on serverless/multi-instance hosting each instance counts separately (effective limit = limit × instances) and counters reset on cold start. Client IP comes from `x-forwarded-for` (trustworthy only behind a trusted proxy such as Vercel).
Required before production: a shared store. Recommended: Upstash Redis (`@upstash/ratelimit`, sliding window) replacing `allow()` — the call sites (`rateLimit()`, `authRoute`) already isolate the check, so it is a single-file change; keep the in-memory limiter as a fallback if Redis is unreachable (fail open for catalogue, fail closed for auth/checkout). Add Supabase Auth's own rate limits + CAPTCHA (Turnstile/hCaptcha) on register/login/forgot-password, and Vercel WAF/Firewall rules for L7 floods.

## Backups and recovery
Local: `.\scripts\backup-local.ps1 -Verify` (pg_dump custom format → `backups/`, restore proven into a scratch DB; table counts matched). Production (Supabase): daily backups are included on paid plans; enable **Point-in-Time Recovery** (RPO ≈ minutes) before taking real orders; Storage objects are NOT in DB backups → keep a copy of the buckets (e.g. scheduled `rclone`/S3 sync). Recovery drill (quarterly): restore latest backup/PITR into a new project, point a staging deployment at it, run `npm run db:test` + smoke checks, compare row counts. Rollback of a bad deploy: redeploy the previous build (migrations are additive; see `supabase/rollback/` for down-scripts, review before use). Never run `db reset` against anything but local.

## Runbooks
- **Customer paid, order not paid**: Admin → Orders → open order → Payment panel; check Razorpay dashboard; the webhook retries automatically; `payment_webhook_events` (admin API/DB) shows failed events; they reprocess when Razorpay retries. Verify callback is also re-checked against Razorpay.
- **Refund stuck "pending"**: wait for `refund.processed` webhook; placeholders older than 10 min are ignored and purged by maintenance.
- **Stock looks wrong**: `quantity - reserved` is availability; `inventory_adjustments` lists every change (order deduction, refund restock, admin edits).