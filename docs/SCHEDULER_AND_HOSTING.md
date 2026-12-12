# Maintenance scheduler and hosting costs

## What must run on a schedule
`GET|POST /api/internal/maintenance` (secret via `Authorization: Bearer $MAINTENANCE_SECRET` or `x-maintenance-secret`). Each run does three independent steps (returns **207** if any failed):
1. **Expire unpaid orders** and release their reserved stock (default window from settings).
2. **Purge stale refund placeholders** (>10 min; crash safety for the refund reservation).
3. **Process the email outbox** (retries; sends nothing while `EMAIL_MODE=outbox`).

**Frequency: every 5–10 minutes.** If it stops, nothing breaks instantly, but stock held by abandoned checkouts stays reserved (products can show "sold out" wrongly), and queued emails are delayed. Add an uptime alert on "no successful maintenance run in 30 min" (the response includes counts; log line `maintenance_run`).

## Options (prices are approximate and change — verify on each vendor's pricing page before deciding)
| Option | Min. interval | Cost (approx.) | Notes |
|---|---|---|---|
| **Supabase `pg_cron` + `pg_net`** calling the endpoint | 1 min | Included in the Supabase plan you already need | Runs next to the DB; secret stored in Vault; one more SQL migration; works on any host. **Recommended.** |
| Vercel Cron (`vercel.json` already contains `*/10 * * * *`) | 1 min on Pro; **Hobby allows only daily** | Vercel Pro ≈ USD 20 per team member / month | Zero extra moving parts if you host on Vercel Pro. Hobby is also not licensed for commercial use. |
| Upstash QStash schedule | 1 min | Free tier is sufficient (144 calls/day at 10 min); paid beyond | Retries and signature verification built in; same vendor as the rate limiter. |
| GitHub Actions scheduled workflow | 5 min (best-effort, may be delayed) | Free for modest use | Needs the repo on GitHub (not pushed yet); acceptable only as a backup. |
| cron-job.org / UptimeRobot "heartbeat" | 1–5 min | Free tier | Doubles as an uptime monitor; sends the bearer header. |
**Recommendation:** `pg_cron` as primary, plus an external uptime monitor hitting `/api/health`.

## Hosting cost picture (order of magnitude, USD/month, verify current pricing)
| Component | Starting point | Notes |
|---|---|---|
| Next.js host | Vercel Pro ≈ 20/seat, or a 2 vCPU VPS ≈ 10–25 running the provided Docker image | `output: "standalone"` + Dockerfile exist. Vercel gives CDN/ISR out of the box; a VPS needs a reverse proxy/CDN (e.g. Cloudflare free) and **overwriting `X-Forwarded-For`**. |
| Supabase production | Pro ≈ 25 | Needed for daily backups, no pausing, and PITR (PITR add-on is extra ≈ 100 for 7 days). Free tier pauses and has no backups: not suitable for orders. |
| Upstash Redis | Free tier → pay-as-you-go | Rate limiting: 2 commands per limited request. |
| Resend | Free tier (3,000 emails/mo, 100/day at time of writing) → Pro ≈ 20 | Order-volume dependent. |
| Razorpay | No monthly fee; per-transaction fee (typically ~2% + GST) | Business contract, not hosting. |
| Domain + DNS | ≈ 10–15 / year | |
| Error monitoring (Sentry etc.) | Free tier | Optional but recommended. |
Typical launch total: **about USD 50–90/month** before PITR and transaction fees; PITR/backups are the main discretionary item.

## Decisions for you
1. Host: Vercel Pro (simplest) vs own VPS/Docker (cheaper, more ops).
2. Scheduler: `pg_cron` (recommended) vs Vercel Cron (needs Pro) vs QStash.
3. Whether to buy PITR at launch (recommended once real orders flow; otherwise daily backups + the verified restore script).
No production accounts are created or touched by me.
