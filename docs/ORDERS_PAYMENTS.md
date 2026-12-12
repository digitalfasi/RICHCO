# Orders, payments (Razorpay – TEST MODE) and email (Stage 7)

## Purchase flow
1. `GET /api/checkout/quote` – server prices the cart (DB prices, configurable shipping, issues list).
2. `POST /api/checkout` `{addressId | address, idempotencyKey, note?}` (signed-in customer). SQL `create_order_from_cart` (advisory-locked, one live unpaid order per customer): validates stock, **reserves** it, snapshots items/address/prices, supersedes older unpaid orders, returns the same order for a repeated key. Then a Razorpay order is created for exactly the server total (provider failure => order cancelled + stock released).
3. Razorpay Checkout opens in the browser. Its callback goes to `POST /api/checkout/verify`: HMAC signature check **and** a server-to-server `GET /payments/:id` (status/order/amount) — never trusts the browser. `authorized` payments are captured server-side.
4. `POST /api/webhooks/razorpay` independently settles the same order. Both paths call the idempotent, row-locked SQL `mark_order_paid` (stock **deducted** once; cart cleared; emails queued).
Outcomes: failed payment keeps the order payable (`POST /api/account/orders/:id/pay` re-opens the same Razorpay order); abandoned orders expire (`inventory.reservation_minutes`, default 30 while unconfirmed) and release stock; payment arriving after cancellation is accepted, flagged `refund_required`, never deducts stock.

## Webhook (`POST /api/webhooks/razorpay`)
HMAC-SHA256 over the **raw body** with `RAZORPAY_WEBHOOK_SECRET` (`x-razorpay-signature`); events de-duplicated by `x-razorpay-event-id` (`payment_webhook_events`, unique). Duplicate => `200 {duplicate:true}`. Processing error => stored `failed` + HTTP 500 so Razorpay retries; the retry re-processes the same event safely. Handled: `payment.captured|authorized`, `order.paid`, `payment.failed`, `refund.created|processed|failed`; others ignored. Payload amounts/status are re-checked against the Razorpay API.
Dashboard setup (test mode): URL `https://<site>/api/webhooks/razorpay`, same secret as `RAZORPAY_WEBHOOK_SECRET`, events above.

## Customer APIs
`GET /api/account/orders`, `GET /api/account/orders/:id` (own only; no provider ids), `POST .../:id/cancel` (unpaid: always; paid: only inside `orders.cancellation_window_hours`, unset = not allowed → refund + restock), `POST .../:id/pay`. Pages: `/checkout`, `/checkout/success`, `/account/orders`, `/account/orders/:id`.

## Admin APIs (Staff/Admin)
`GET /api/admin/orders?status&payment&q&refund_required&page`, `GET /api/admin/orders/:id`, `POST .../status {status: processing|shipped|delivered, tracking_*, version}` (state machine in SQL), `POST .../cancel {reason}` (unpaid: release; paid: Razorpay refund + restock), `POST .../refund {reason, amount_paise?}` (partial/after shipping/late payment, no restock), `GET /api/admin/emails`, `POST /api/admin/emails/:id/retry`, `POST /api/admin/maintenance` (Admin), `POST /api/internal/maintenance` (header `x-maintenance-secret`, for a scheduler). UI: Admin → Orders, Emails; dashboard order tiles.

## Inventory model
reserve (order created) → deduct (payment verified) → release (failed/cancelled/expired) → restock (refunded cancellation). `quantity >= reserved >= 0` is enforced by CHECKs; all transitions are idempotent SQL functions executable by the service role only (customers/staff cannot call them or write order tables directly).

## Configuration (never commit real values)
`RAZORPAY_KEY_ID` must start `rzp_test_` — **any other key (incl. live) is refused by the app**. `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`; `RAZORPAY_API_BASE` only for the local mock (`tests/mocks/razorpay-mock.ts`).
Email: `EMAIL_MODE=outbox` (default: records everything as `not_sent`, sends nothing) or `resend` + `RESEND_API_KEY` + verified `EMAIL_FROM`; failed sends retry with back-off (5 attempts). Templates: order confirmation, payment confirmation, processing, shipped (tracking), delivered, cancelled, refund (+ welcome). Auth emails (verify/reset) are sent by Supabase Auth templates/SMTP.
`MAINTENANCE_SECRET` (>=16 chars) enables the cron endpoint.

## Not done / needs your input
Real Razorpay TEST keys + webhook secret and a Resend key/verified domain (none were provided); live payments are intentionally impossible. Shipping/GST/return-window policies stay unset until confirmed (shipping then = ₹0).
## Permissions for money actions (A0)
Only an **Admin** can issue refunds or cancel a **paid** order. **Staff** can cancel an order only while it has never been paid (no captured/authorised payment), and can still prepare, ship and deliver orders. Enforced in the API, in the SQL functions (acting user checked) and by table privileges (API roles cannot write orders, payments, refunds or history). See `A0_SECURITY_CHANGE.md`.
