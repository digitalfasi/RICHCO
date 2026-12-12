# Resend — controlled email integration test

**Live sending remains disabled** (`EMAIL_MODE=outbox`). This procedure is prepared, not executed; it needs your Resend account.

## Guards now in the code (tested)
| Guard | Effect |
|---|---|
| `EMAIL_MODE` defaults to `outbox` | Nothing is ever sent; rows are `not_sent`. |
| `EMAIL_ALLOWLIST` (`a@b.com,@yourdomain.com`) | When set, **only** these recipients receive real email; others become `not_sent` / `recipient_not_allowlisted`. Domain entries match the exact domain only (no suffix tricks). |
| `EMAIL_REPLAY_BACKLOG` (default off) | Old `not_sent` rows created while sending was off are **not** mailed when you switch sending on. Prevents a surprise blast of demo/test customers' messages. |
| Idempotency key = outbox row id | A retry can never double-send the same message. |
| Retries | Exponential back-off, max 5 attempts; a mail failure never breaks checkout. |

Unit tests: `tests/unit/email-guard.test.ts`. The Resend client and outbox behaviour are covered against a mock in the Stage 7 suites.

## Steps
1. **Resend account:** add and verify a sending domain (DNS: SPF, DKIM, and recommended DMARC). Until the domain is verified you can only send from `onboarding@resend.dev` to your own account email, which is enough for steps 3–4.
2. Create an API key with **sending access only**, restricted to that domain. Put it in `.env.local` (never in chat): `RESEND_API_KEY`, `EMAIL_FROM="RICHCO <orders@yourdomain>"`.
3. **Dry run (sends nothing):** `node scripts/resend-test.mjs --to you@yourmail.com` prints the exact request body, the allowlist decision and the rendered subject.
4. **One real email:** set `EMAIL_ALLOWLIST=you@yourmail.com`, then `node scripts/resend-test.mjs --to you@yourmail.com --send`. The script refuses to run without `--send`, and refuses any recipient not in the allowlist.
5. **App-level test (still the local DB):** set `EMAIL_MODE=resend` and keep `EMAIL_ALLOWLIST` to your own address(es). Place a test order as a customer whose email is allowlisted (a `+tag` alias such as `you+qa1@gmail.com`, added to the allowlist). Confirm the order and payment emails arrive and the outbox rows are `sent` with a `provider_id`. Place an order as another test customer: that row must be `not_sent` / `recipient_not_allowlisted`, which proves the guard holds.
6. Check deliverability: message headers show SPF and DKIM pass; not in spam; branding and links render.
7. **Teardown:** set `EMAIL_MODE=outbox`, remove `RESEND_API_KEY`, revoke the test key.

## Before production sending (separate approval)
Verified domain + DMARC; a Resend webhook for bounces/complaints (not built; recommended); deliberately remove `EMAIL_ALLOWLIST`; keep `EMAIL_REPLAY_BACKLOG` off. All current emails are transactional (no marketing), so no unsubscribe flow is needed, but add a footer with the business's contact details once you provide them.

## What I need from you
A Resend account and verified domain (or confirm that testing with `onboarding@resend.dev` first is fine), a sending-only API key set in `.env.local`, and the address(es) allowed to receive tests.
