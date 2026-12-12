# Razorpay — safe TEST-mode integration procedure

**Nothing here uses live money.** The app refuses any key not starting with `rzp_test_` (`src/server/razorpay.ts`), and live mode cannot be enabled by configuration.
Status: **prepared, not yet executed** — it needs your Razorpay *test* credentials (see "What I need from you").

## 0. Safety rules
1. Use the Razorpay dashboard in **Test Mode** (toggle top-right): test keys, test webhook secret, test payments only.
2. Credentials live only in `.env.local` (git-ignored) or host secrets. Never paste a key secret into chat, tickets or the browser. `NEXT_PUBLIC_*` must never hold a Razorpay secret (the client bundle is scanned for secrets in the Stage 8 audit).
3. Local Supabase only; Resend stays `EMAIL_MODE=outbox`.
4. If a key ever leaks, regenerate it in the dashboard immediately.

## 1. Prepare (once)
1. Dashboard (Test Mode) → *Account & Settings → API Keys → Generate Test Key*. Copy the **Key Id** (`rzp_test_…`) and the **Key Secret**.
2. `.env.local`: set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`; **remove or comment `RAZORPAY_API_BASE`** (so the real test API is used instead of the local mock); keep `EMAIL_MODE=outbox`.
3. Webhooks need a **public HTTPS URL** (Razorpay cannot reach `localhost`). Start a tunnel yourself, e.g. `cloudflared tunnel --url http://localhost:3000` or `ngrok http 3000`. The tunnel exposes the local app publicly while it runs, so stop it afterwards; the webhook route verifies an HMAC signature and rejects everything else.
4. Dashboard → *Webhooks → Add*: URL `https://<tunnel-host>/api/webhooks/razorpay`; choose a **new random secret** (at least 24 characters, e.g. `openssl rand -hex 24`) and put the same value in `RAZORPAY_WEBHOOK_SECRET`; events: `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`, `refund.failed`. Restart the app after changing env.
5. Shipping/GST/return settings stay unset (shipping ₹0), which is fine for a payment test. Do **not** invent policy values.

## 2. Test matrix (record each result)
Use Razorpay's published test instruments (test mode only): card `4111 1111 1111 1111`, any future expiry, any CVV, any OTP on the mock bank page; UPI `success@razorpay` (success) / `failure@razorpay` (failure). The dashboard's "Test cards" page lists more (failure, 3-D Secure, international).

| # | Scenario | Steps | Expected |
|---|---|---|---|
| 1 | Happy path | Sign in, add an item, checkout, pay with the success card | Success page; order `paid`; stock deducted once; payment `captured`; timeline shows payment; webhook delivery 200 |
| 2 | Dismiss modal | Close the Checkout modal | Order stays `pending_payment`; stock reserved; "Pay now" retry works |
| 3 | Failed payment | Pay with `failure@razorpay` / a failure card | Order stays payable; failure recorded; retry succeeds |
| 4 | Duplicate callbacks | Dashboard → Webhooks → *Resend* the same event twice | 200 each; **no** second deduction or status change (`webhook_events` idempotency) |
| 5 | Bad signature | `curl -X POST <url>/api/webhooks/razorpay -d '{}' -H 'x-razorpay-signature: bad'` | 4xx; nothing changes |
| 6 | Tampered client verify | In devtools replay verify with a changed `razorpay_signature` | 4xx; order unchanged |
| 7 | Webhook before browser returns | Pay, close the tab before the redirect | Webhook alone marks the order paid |
| 8 | Full refund (admin) | Admin → order → Refund full | One provider refund; stock restocked once; `refund.processed` webhook idempotent |
| 9 | Partial refund | Refund part, then the remainder | Never exceeds the captured amount; totals correct |
| 10 | Double-click refund | Click Refund twice quickly | Exactly one provider refund (reservation lock) |
| 11 | Expired unpaid order | Wait for the expiry window (or run maintenance) | Stock released; late payment handled (see ORDERS_PAYMENTS.md) |
| 12 | Amount integrity | Change the order total in the DB between checkout and payment (test only) | Verification rejects the amount mismatch |

## 3. Evidence to capture
Order number, Razorpay order/payment ids, webhook delivery log (dashboard), the app's structured log lines (ids only, no card data or PII), and `orders/payments/refunds/webhook_events/inventory` rows. The automated suite already proves the same logic against the local mock (`tests/api/orders.test.ts`, `concurrency.test.ts`).

## 4. Teardown
Stop the tunnel, delete or disable the dashboard webhook, restore `RAZORPAY_API_BASE` (mock) if you want offline tests again, and rotate the webhook secret if the tunnel URL was shared.

## 5. Before real go-live (separate approval, not part of this stage)
Live keys only on the production host, never in this repo; the `rzp_test_` guard must be replaced by an environment-aware guard in a reviewed change; KYC/settlement activation by the business; re-run the matrix with small live transactions as Razorpay recommends.

## What I need from you
Razorpay **test** Key Id + Key Secret + a webhook secret, set directly in `.env.local` on your machine (do not paste secrets into chat; tell me when they are set), and your OK to run a public tunnel. Then I run the matrix and report.
