# RICHCO — Dashboard and analytics blueprint (revision 2 — owner decisions applied)

Planning document only: **nothing here is implemented.** Revision 2 (2026-11-23) applies the owner's decisions on metric definitions, vocabulary, staff permissions and refunds. Legend: **[V]** verified in the current schema/code · **[NEW]** needs new code/data · priorities P0–P3.
Rule: **a metric is shown only if its data is reliable.** Unsupported metrics (section 8) are never displayed.

## 1. Principles
1. First screen: *How are sales? How many orders need me? What is selling? What is low on stock? What money needs attention? What next?*
2. One number = one definition, in a "ⓘ" tooltip on every card, plus the calculation period.
3. **Money** is integer paise shown in ₹. **All reporting dates use Asia/Kolkata (IST)**: a day runs 00:00–23:59:59 IST; the database stays UTC and is converted in SQL (`at time zone 'Asia/Kolkata'`). One shared SQL helper is used by every KPI and report so dates cannot drift.
4. **Every KPI is a link to the exact records behind its number** (section 4). The list count equals the card count, tested automatically.
5. Period selector: Today, Yesterday, Last 7 days, Last 30 days, This month, Custom (IST). Sales cards also show the previous period of equal length.
6. **Cash basis:** sales cards are an *operational cash-basis view*, not accounting-period revenue (no accruals, no GST accounting, no settlement timing). The card tooltip says so.
7. Role-aware dashboard: Staff see sales amounts and the order pipeline; **Payments and refund-finance cards are Admin-only** because Staff cannot open the Payments page (a card must never link to a page the viewer cannot open).

## 2. Statuses in business words (database values unchanged)
| Database value | Shown as | Meaning |
|---|---|---|
| order `pending_payment` (payment `unpaid` or `failed`) | **Awaiting payment** | Checkout started, not paid; stock held until it expires; customer can retry |
| order `paid` | **Paid — awaiting preparation** | Payment confirmed; nobody has started |
| order `processing` | **Being prepared** | Staff accepted and are packing |
| order `shipped` | **Shipped** | Handed to the courier (carrier + tracking recorded) |
| order `delivered` | **Delivered** | Marked delivered |
| order `cancelled` | **Cancelled** | Cancelled (unpaid, or paid with refund handled) |
| payment `paid / partially_refunded / refunded / failed / unpaid` | **Paid / Partly refunded / Refunded / Payment failed / Not paid** | Payment state, shown beside the order state |
| payment attempt (`payments.status`) `created / authorized / captured / failed` | **Started / Authorised / Paid / Failed attempt** | One attempt by the customer; an order can have several |
| refund request (new) | **Requested → Approved or Rejected → Processing → Completed (or Failed)** | See section 5 |

## 3. KPI definitions (decided)
Notation: "in period" = the IST date range selected. Sources are verified tables unless **[NEW]**.

| # | Display name | Exact meaning | Formula | Source | Date filter | Unpaid / cancelled / refunded | Refresh | Roles |
|---|---|---|---|---|---|---|---|---|
| K1 | **Net sales** (cash basis) | Money received for orders paid in the period minus money actually refunded in the period | Σ `orders.total_paise` where `paid_at` in period − Σ `refunds.amount_paise` where refund is **completed** and `completed_at` in period | `orders`, `refunds` (needs `processed_at` **[NEW]**) | `paid_at` / refund completion time | Unpaid: excluded. Cancelled-after-paid: included when paid, removed when its refund completes. **Partial refunds subtract only the refunded amount.** Refunds can fall in a different period from the sale; the card shows both parts ("Paid in period ₹x − Refunded in period ₹y") | Real time | A, S |
| K2 | **Orders received** | All orders successfully placed (an order row was created), whatever its payment state | count(`orders`) where `created_at` in period | `orders` | `created_at` | Includes unpaid, cancelled and expired; shown with a status breakdown | Real time | A, S |
| K3 | **Paid orders** | Orders whose payment was confirmed (counted by payment date; K4 counts paid orders by placement date) | count where `paid_at` in period | `orders` | `paid_at` | Includes orders later partly/fully refunded (small note "n refunded") | Real time | A, S |
| K4 | **Average order value** (revised) | Typical **gross** value of a paid order placed in the period. It is *not* net of refunds and *not* based on the K1 payment-date period | **Σ `orders.total_paise` of orders placed in period (`created_at` in period) that are paid (`paid_at` is not null) ÷ count of those orders** | `orders` | **`created_at` (order placement date, IST)** | Unpaid orders excluded; later refunded orders stay in (gross value) | Real time | A, S |
| K5 | **Orders awaiting shipment** | Paid orders not yet shipped, split "Paid — awaiting preparation" and "Being prepared" | count(status in `paid`,`processing`) | `orders` | none (current backlog; "oldest age" shown) | Only paid, not cancelled | Real time | A, S |
| K6 | **Awaiting payment** | Orders with payment pending (still payable and not expired) | count(status = `pending_payment`) | `orders` | none (current) | Unpaid only | Real time | A, S |
| K7 | **Payment failures (24 h)** | **Failed payment attempts** in the last 24 hours (not failed orders: an order can fail an attempt and still be paid on retry) | count(`payments` where status = `failed` and `created_at` > now − 24 h) | `payments` | rolling 24 h | n/a | Real time | **A only** |
| K8 | **Refund requests awaiting approval** | Staff-submitted cancellation/refund requests waiting for an Admin decision | count(requests status = `requested`) **[NEW]** | `refund_requests` **[NEW]** | none (current) | n/a | Real time | **A only** |
| K9 | **Refunds to issue** | **Approved** refunds not yet completed (approved, processing or failed-needs-retry) with the money amount | count and Σ amount of requests approved whose refund is not `completed` **[NEW]** | `refund_requests`, `refunds` | none (current) | n/a | Real time | **A only** |
| K10 | **Low-stock size options** | Published, active variants at or below their own configured threshold but not sold out | count(variants where `0 < available ≤ low_stock_threshold`), available = quantity − reserved | `inventory`, `product_variants`, `products` | none (current) | n/a | Real time | A, S |
| K11 | **Sold-out size options** | Published variants with zero available stock | count(published, active variants where available ≤ 0) | same | none | n/a | Real time | A, S |
| K12 | **Best sellers** (list) | Units sold per product, top 5 | Σ `order_items.quantity` for orders paid in period and not cancelled | `order_items` ⨝ `orders` | `paid_at` | Cancelled excluded; partly refunded counted (refund is money, not units, unless the order is cancelled) | Real time | A, S |
| K13 | **Sales trend** (chart + table) | Net sales and paid orders per IST day, previous period dimmed | per-day K1 and K3 | `orders`, `refunds` | period | as K1/K3 | Real time (cache ≤ 5 min if slow) | A, S |

Threshold rule (fixes finding A4): the **stored per-variant threshold is the only rule** (no hidden minimum of 2). New variants take a default from Settings → Inventory ("Low-stock alert at", currently unconfigured; until set, variants with threshold 0 are never "low", only "sold out").
**Warning shown only to Admin** when payments are in test mode, so test sales are never mistaken for real sales.

**Display rule (decided): Net sales (K1) and Average order value (K4) are shown separately, never combined, each with its own calculation period.** K1 is grouped by *payment date* (and refunds by *refund completion date*); K4 is grouped by *order placement date*. An order placed on 30 November and paid on 1 December therefore belongs to December's net sales but November's average order value. Tooltips on both cards say this, and the card footers print the exact period basis ("by payment date" / "by order date"). Do not compute AOV as net sales ÷ paid orders.

## 4. KPI registry — click destinations (exact records)
Each destination applies the same filter, the same IST range and the same status set as the number. Automated test: `card count === list total`.
| KPI | Opens | Filter carried |
|---|---|---|
| K1 Net sales | **Reports › Sales detail** (`/admin/reports/sales?from&to`) — Staff and Admin; lists orders paid in period (amount, payment state) and refunds completed in period (amount, order) without provider references | period (IST) |
| K2 Orders received | Orders › All orders | `created_from`, `created_to` |
| K3 Paid orders | Orders › All orders | `paid_from`, `paid_to` |
| K4 Average order value | Orders › All orders | `created_from`, `created_to`, `paid=1` (orders placed in period that are paid) |
| K5 Orders awaiting shipment | Orders › **Awaiting shipment** | `status=paid,processing`; sort oldest first |
| K6 Awaiting payment | Orders › **Awaiting payment** | `status=pending_payment` |
| K7 Payment failures | **Payments** (Admin) › Failed attempts | `status=failed`, last 24 h |
| K8 Refund requests awaiting approval | **Payments & Refunds** (Admin) › Requests | `status=requested` |
| K9 Refunds to issue | Payments & Refunds › Refunds to issue | approved, not completed |
| K10 Low-stock | Inventory › Low stock | same rule as K10 |
| K11 Sold-out | Inventory › Sold out | available ≤ 0, published |
| K12 Best sellers | Reports › Products (row → product) | period |
Counts shown on **sidebar badges** come from the same functions.

### 3.3 Customer-facing order status words (decided; storefront account page and emails)
Internal statuses are unchanged. Customer sees:
| Customer label | Shown when |
|---|---|
| Payment pending | order `pending_payment` |
| Order confirmed | order `paid` |
| Preparing your order | order `processing` |
| Shipped | order `shipped` |
| Delivered | order `delivered` |
| Cancelled | order `cancelled` and no refund outstanding |
| Refund in progress | a refund is requested/approved/processing (refund row pending, or `refund_required`) |
| Partially refunded | payment `partially_refunded` |
| Refunded | payment `refunded` |
The refund labels take precedence over the order label when applicable (e.g. a cancelled order with a refund pending reads "Refund in progress"). Staff/Admin screens keep the business labels of section 2.

## 5. Refund and cancellation model (applies to K1, K8, K9)
| Stage | Meaning | Who | Stored in |
|---|---|---|---|
| **Requested** | Staff (or the system on a customer's behalf) asks to cancel a paid order or refund an amount, with a reason | Staff, Admin | `refund_requests` **[NEW]** |
| **Approved / Rejected** | Admin decision with note | Admin only | same |
| **Processing** | Refund sent to the payment provider, waiting for confirmation | system | `refunds.status = pending` (today's placeholder/pending state) |
| **Completed** | Provider confirmed; stock restocked if the order was cancelled | system (webhook) | `refunds.status = processed` + `processed_at` **[NEW]** |
| **Failed** | Provider refused; stays under "Refunds to issue" for retry | system | `refunds.status = failed` |
- **Partial refunds:** each refund has its own amount; the order shows *Paid ₹a · Refunded ₹b · Refundable ₹a−b*; the payment state becomes *Partly refunded* until the whole amount is returned. The total refunded can never exceed the amount paid (enforced under row lock today [V]).
- Unpaid orders are cancelled directly (no money involved); Staff may do this. Paid orders can only be cancelled through an Admin-approved request.
- Customer self-service cancellation of a paid order (only inside a cancellation window, which is **unconfigured**, so currently refused) is treated as automatically approved by policy and appears in the same list with reason "customer request".

## 6. Customers (Phase B)
| KPI | Definition | Source |
|---|---|---|
| **Registered customers** | Real accounts: `auth.users` with `is_anonymous = false` and **no** `user_roles` row. **Anonymous guest profiles are excluded** (locally 568 profile rows but only 14 real accounts) | `auth.users`, `user_roles` via an Admin-side view **[NEW]** |
| New customers | Customers whose first paid order is in the period | `orders` |
| Returning customers | Customers with ≥ 2 paid orders ever and one in the period | `orders` |
| Customers with orders | distinct `user_id` with a paid order | `orders` |
Repeat-purchase rate, cohorts, RFM: **Phase D**, only with real data.

## 7. Reports (Phase C — start only after Phase B data is reliable)
All reports use the IST helper, respect roles (section 9), export CSV through the same guarded query, and carry a definition footer.
| # | Report | Source | Calculation | Visual | Decision supported |
|---|---|---|---|---|---|
| R1 | Sales over time | orders, refunds | Paid in period, refunds completed, net, paid orders, AOV per day/week/month | Line + table | Performance |
| R2 | Order pipeline and ageing | orders, status history | Count and age by status; time from paid → shipped → delivered | Bars | Fulfilment speed |
| R3 | Product performance | order_items | Units, sales, refunds per product; sell-through = units ÷ (units + available) | Table | Reorder/retire |
| R4 | Collection performance | order_items ⨝ product_collections | Units and sales per collection (products in two collections counted in both, flagged) | Bars | Merchandising |
| R5 | Size and colour demand | order_items | Units by size and colour | Table | Buying plan |
| R6 | Inventory movement and position | inventory, inventory_adjustments | Opening, sold, restocked, adjusted, closing; available; days of cover = available ÷ average daily units (30 d) | Tables | Replenishment |
| R7 | Payment attempts | payments | Attempts, success rate, failures by method/error (Admin only) | Table | Gateway health |
| R8 | Refunds and cancellations | refund_requests, refunds, cancel reasons | Counts, amounts, reasons, time to approve (Admin only for amounts by order) | Table | Quality |
| R9 | Failed/expired orders | orders | Orders that expired or were cancelled **without ever being paid** (distinct from failed payment attempts) | Table | Checkout friction |
| R10 | New vs returning customers | orders | per section 6 | Line | Retention (Phase D) |
Profit, margin and inventory valuation reports are **deferred** until you supply cost prices (section 8).

## 8. Not measurable today — never display
Visitors, sessions, conversion, add-to-cart or abandoned-cart rates, traffic source/campaign, ad spend, coupon performance (no tracking, no discount codes); **profit, margin and inventory value (no cost prices — you will provide product/variant costs later; a nullable `cost_price_paise` per variant will then be added)**; payment-gateway fees and net payout; shipping cost vs charged and delivery lateness (no carrier integration); returns rate (no returns workflow); reviews/NPS. Placeholder or "coming soon" cards are not shown either.

## 9. Role and export rules
| Data | Admin | Staff |
|---|---|---|
| Sales amounts, K1–K6, K10–K13, Sales detail | ✔ | ✔ |
| Payments, K7–K9, provider references, refund amounts per order, finance reports | ✔ | ✘ (server-side and database; the API returns 403 and RLS hides `payments`/`payment_webhook_events`) |
| Refund requests | decide, view all | submit; view their own requests and status |
| Customer list / customer export | ✔ / ✔ | ✔ limited fields / ✘ |
**Exports:** every export is produced by the same server query as the screen (same permission check, same filters), limited to columns the role may see, rate-limited, row-capped, written to the audit log (who, what, filter, row count), and never includes provider ids for Staff.

## 10. Data and database changes needed (only after approval)
| Change | Reason | Phase |
|---|---|---|
| Indexes: `orders(paid_at)`, `orders(created_at)`, `order_items(product_id)`, `order_items(variant_id)`, `payments(created_at, status)`, `refunds(created_at)` | KPI/report filters; absent today [V] | A |
| IST date helper + SQL functions `admin_sales_summary`, `admin_order_pipeline`, `admin_top_products`, `admin_action_center` (SECURITY INVOKER, staff checks inside, finance parts admin-only) | One definition per KPI | A–B |
| Orders API: multi-status (`paid,processing`), `created_*`/`paid_*` ranges, sort | Card → exact list | A |
| `refund_requests` table + status history; `refunds.processed_at` | Sections 3, 5 | B |
| RLS: staff cannot read `payments`, `payment_webhook_events`, `refunds`; refund/cancel-paid SQL functions verify the actor is an Admin (defence in depth) | Permission decision | A (security) |
| Per-variant threshold becomes the single stock-alert rule; default in Settings | A4 | A |
| `contact_messages`, `order_notes`, reason codes | Enquiries, orders desk | B |
| Cost price column | Deferred until you provide data | later |

## 11. Acceptance criteria (dashboard)
1. Every card shows its definition and period; K1–K4 equal an independent SQL calculation (K4 by placement date) on seeded orders covering: paid; partly refunded (twice); fully refunded; cancelled-after-paid with refund pending/completed; unpaid; failed attempt then paid; refunds in a later period than the sale.
2. Card count equals list total for K2, K3, K5, K6, K7–K11 (automated).
3. Staff dashboard contains no Admin-only card and no link to a forbidden page; Staff API calls to K7–K9 data return 403.
4. IST boundaries tested at 23:59:59 and 00:00:00 IST and at UTC midnight.
5. Guests excluded from customer counts.
6. No metric from section 8 appears anywhere.
7. Page < 1.5 s at 50,000 seeded orders; empty store shows clear zero-states.
8. Accessibility: cards are links with accessible names; charts have a table alternative.
