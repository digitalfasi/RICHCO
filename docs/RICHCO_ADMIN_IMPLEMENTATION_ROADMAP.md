# RICHCO — Admin implementation roadmap (revision 3 — A0 implemented; further decisions recorded)

**Only A0 (security restrictions, section 3 / `A0_SECURITY_CHANGE.md`) has been implemented; everything else is still unstarted.** This revision records the owner's decisions of 2026-11-23 and the order of work. Implementation needs a separate, explicit approval (per phase). Sizes: S < 1 day, M 1–3 days, L 3–7 days (one developer, including tests).

## 1. Decisions recorded
| # | Decision |
|---|---|
| D1 | Metrics: Net sales = paid order amounts − refunds actually issued in the period (**cash-basis operational metric**); Orders received = all placed orders; Paid orders separate; **AOV (revised, decision of 2026-11-23) = gross value of paid orders placed in the selected period ÷ number of those paid orders (by order-placement date); shown separately from Net sales (by payment/refund date), each with its own period basis;** Orders awaiting shipment = paid, not shipped; Awaiting payment = payment pending; Payment failures = failed attempts, last 24 h; Refunds to issue = approved, not completed; Low stock = variant at/below its configured threshold; Sold-out size options = published variants with zero available; **all dates Asia/Kolkata**; every KPI has formula, source, date filter and a link to the exact records. Details: `RICHCO_DASHBOARD_ANALYTICS_BLUEPRINT.md`. |
| D2 | Vocabulary: Orders to fulfil → Orders awaiting shipment; Paid → **Paid — awaiting preparation**; Processing → **Being prepared**; Fulfilled → **Shipped**; Gender → **Department**. Database values unchanged; every label must match its real status. |
| D3 | Staff: can view sales dashboards and amounts; view and process orders; update preparation and shipment; **cannot** cancel paid orders, issue refunds or open Payments; **can submit** refund/cancellation requests for Admin approval. Admin keeps refunds, finance, roles, sensitive settings. Enforced in the API **and** the database. |
| D4 | Order of work: A (calculations, terminology, thresholds, KPI navigation) → Dashboard v2 → Orders desk → Payments and refunds → Customers → Enquiries inbox → Settings regroup and policy pages. Phase C: advanced reporting, CSV exports, inventory analysis, efficiency. No advanced analytics until the data is reliable. |
| D5 | **No business value is invented.** Shipping charge, free-shipping threshold, GST, returns, exchanges, cancellation rules, support contact, Privacy Policy and Terms stay *unconfigured/pending*; no placeholder policy is published. |
| D6 | Cost prices: owner will supply later; profit, margin and inventory valuation are deferred. |
| D7 | Mandatory rules: guests excluded from customer counts; accurate partial refunds; refund states requested/approved/processing/completed; failed payment attempts ≠ failed orders; clear order status history and transition rules; exports respect permissions; IST everywhere; no unsupported analytics; no duplicate functionality across modules. |

### Additional decisions (2026-11-23, second round)
| # | Decision |
|---|---|
| D8 | **Staff may cancel unpaid orders** only if the order was never successfully paid, no captured/authorised payment exists, the server verifies it, and the cancellation is recorded in order history and audit log. Staff must not cancel paid orders. |
| D9 | **A0 approved and implemented separately** (Admin-only refunds and paid cancellations; API + database; no refund-request workflow yet). |
| D10 | **Live checkout is blocked until mandatory policies are configured and validated**; local development and payment *test mode* stay open. No values are invented. (Approved; **not implemented yet** — part of Phase B6.) |
| D11 | **Storefront**: "Gender" filter label becomes **Department** (Men/Women categories); customer-facing order statuses: Payment pending, Order confirmed, Preparing your order, Shipped, Delivered, Cancelled, Refund in progress, Partially refunded, Refunded. Internal statuses unchanged. (Approved; **not implemented yet** — Phase A5.) |
| D12 | **Razorpay test credentials are not provided now**; continue the test plan and mock-based verification; real test-mode stage needs a separate approval. |
| D13 | Approval boundary: only A0 and its documentation. Full Phase A, Dashboard v2, navigation redesign, Phase B, other migrations, production, Git are **not** approved. |

## 2. Needed now vs only after real data
| Before launch | After real orders/customers exist |
|---|---|
| Phases A and B | Best-seller/slow-mover accuracy (30–60 days of orders), days of cover, sell-through, repeat purchase, cohorts, segments, rollups, promotions, reviews, margin (needs costs) |

## 3. Phases

### Phase A — correct numbers, words, thresholds, navigation, permissions (P0, M–L)
| # | Item | Backend | Acceptance |
|---|---|---|---|
| A0 | **DONE (2026-11-23) — see `A0_SECURITY_CHANGE.md`.** **Staff restrictions (security).** Staff can no longer cancel paid orders, refund, or read payments: guard on `cancel`, `refund` APIs and any payments API; refund/cancel-paid SQL functions check the acting user is Admin; RLS hides `payments`, `payment_webhook_events`, `refunds` from Staff. *Recommended first inside Phase A* because today Staff can refund; until the request workflow exists (Phase B step 4) Staff cannot cancel paid orders at all — Admin does it. | API + migration + pgTAP + API tests | Staff calls return 403; Admin unchanged; Staff order detail still shows paid/refunded **amounts** (from order fields) but no provider ids |
| A1 | Rename dashboard card to **Orders awaiting shipment** (New / Being prepared); link shows the same rows | orders API multi-status | count = list total |
| A2 | Replace revenue card with **Net sales, Paid orders, Orders received, AOV** per blueprint K1–K4, IST | IST helper; `admin_sales_summary`; `refunds.processed_at`; indexes | seeded-order tests (partial refunds, cancellations, later-period refunds) |
| A3 | Show **Awaiting payment** and **Payment failures (24 h)** (Admin only for failures) | `payments` read function | counts equal lists |
| A4 | One stock-alert rule: stored per-variant threshold; Low-stock vs Sold-out separated; default alert level setting (unconfigured until you set it) | SQL + inventory UI | dashboard = Inventory filters |
| A5 | Vocabulary pass (D2) in lists, filters, badges, timelines, customer-facing order status words, email subjects review. Storefront filter title "Gender" is V23 design: **change only with your approval** | UI | e2e text assertions; every label ↔ status mapping test |
| A6 | KPI click-through destinations (blueprint section 4) + sidebar badges | API filters | automated card = list |

### Phase B — operate the shop (P1)
| Step | Item | Details | Backend / DB | Permissions |
|---|---|---|---|---|
| B1 | **Dashboard v2** | Period selector (IST) + comparison; role-aware cards; Action Center; best sellers; trend; "Store content" strip; Admin warning in payment test mode | SQL functions `admin_order_pipeline`, `admin_top_products`, `admin_action_center` | A all; S non-finance |
| B2 | **Orders desk** | Date ranges (created/paid), sort, amount, quick tabs (Awaiting shipment / Awaiting payment / Refunds & cancellations), notes, structured cancel reasons, status timeline with who/when, permission-aware CSV export | `order_notes`, reason codes, export route | A, S (S export excludes provider data) |
| B3 | **Payments and refunds** | Admin page: payments (attempts), failed attempts vs failed orders, webhook issues; **refund requests** queue (requested → approved/rejected → processing → completed/failed), partial refunds, refundable balance per order; Staff submit requests from order detail and see their own status | `refund_requests`, history, `processed_at`; approve action calls existing race-safe refund functions | Admin only (Staff: request + own status) |
| B4 | **Customers** | Real registered customers only (guests and staff excluded), orders, addresses, lifetime spend, consent flag; detail page | admin view/function | A full; S limited fields; export Admin only |
| B5 | **Enquiries inbox** | Store contact-form messages (new / answered), rate-limited and spam-guarded; no email is sent until you approve sending | `contact_messages` | A, S |
| B6 | **Settings regroup + policy pages** | Groups: Store details, Shipping, Tax (GST), Returns & cancellation, Inventory, Customer emails; ₹ inputs; "Not configured" markers; Privacy and Terms (and Shipping/Returns) pages created as **unpublished** until you supply text; footer links appear only when a page is published; Action Center warns while checkout settings are unconfirmed | UI + CMS | Admin edits sensitive keys; S content/contact |
Recommendation (needs your decision): in **live** payment mode, block checkout until shipping, GST, returns and cancellation are configured; test mode stays open.

### Phase C — reporting and efficiency (P2)
Reports R1–R9 (blueprint), CSV exports for all lists (same permission model), inventory analysis (movement, position, days of cover), per-product stock and sales columns, bulk publish/unpublish, inventory history drawer, packing slip (needs GST decision), activity log in plain sentences with person/date filters and retention, returns/exchanges workflow (after your policy), search in the database, Open Graph for home/collections/articles and robots disallow for `/admin` and `/account`, image re-encoding, contrast fixes (after approval).

### Phase D — future (P3)
Segments/RFM/cohorts, discount codes (after policy), reviews, back-in-stock alerts, traffic/conversion analytics (needs consent tracking), rollup tables, settlement import/reconciliation, page revision history, broken-link check; **profit, margin and inventory valuation once you supply cost prices**.

## 4. Consolidated backend change list
Migrations (additive, with rollback): indexes; IST helper; `refund_requests` (+events); `refunds.processed_at`; `order_notes`; reason codes; `contact_messages`; RLS tightening for Staff; Admin checks inside refund/cancel functions. Later: nullable variant cost price. New SQL functions as above. API: filters/sort/ranges, payments, refund requests, customers, enquiries, exports. No change of Next.js/Supabase/RLS architecture.

## 5. Testing strategy
Seeded KPI tests with exact figures; pgTAP for new tables/functions (staff vs admin vs customer vs anonymous); API tests including the automatic 401/403 inventory for every new route; E2E for card → list consistency, refund-request flow (Staff submits → Admin approves → refund completes → stock/status/emails correct, with the Razorpay mock); IST boundary tests; export permission tests; axe and keyboard on every new page; 100k-order synthetic performance run; existing suites (123 browser, 112 API, 290 database, 18 unit) stay green.

## 6. Risks
Headline sales number will change (cash basis, net of refunds). Permission tightening (A0) removes Staff abilities immediately. Refund workflow touches money: Razorpay test credentials are needed to prove it against the real test API. Customer data in new pages: minimal fields, audited exports. Unset policies mean checkout totals have no shipping/GST until you decide.

## 7. Items still needing your input
1. **Staff cancelling *unpaid* orders:** currently allowed and not mentioned in your decision — keep? (Recommended: yes, no money involved.)
2. **Do A0 (staff restrictions) first, before the rest of Phase A?** (Recommended: yes; it is a security gap.)
3. Block live checkout until policy settings are configured? (Recommended: yes.)
4. Storefront filter title "Gender" → "Department"? (V23 design item; Admin rename is already approved.)
5. Policy values and texts (pending), support contact, cost prices (later).
6. Razorpay test keys to prove the refund workflow against the provider.

## 8. Module-by-module acceptance checklist
Each module is accepted only when **all** rows are demonstrated by automated tests plus a manual walkthrough. "Perm" = Admin (A) / Staff (S). IST applies to every date.

### 8.1 Overview (Dashboard)
- **Purpose:** show how the business is doing and what needs action today.
- **Functionality:** K1–K13 per role; period selector; previous-period comparison; Action Center; tooltips with definitions; sidebar badges; "Store content" strip; test-mode warning (A).
- **Perm:** A all; S without K7–K9.
- **APIs:** `GET /api/admin/dashboard?from&to` (role-filtered); functions `admin_sales_summary`, `admin_order_pipeline`, `admin_top_products`, `admin_action_center`.
- **DB:** orders, order_items, payments, refunds, refund_requests, inventory, product_variants; indexes on paid_at/created_at/product/variant; IST helper.
- **Tests:** seeded exact numbers; card = list; IST edge; S gets 403 on Admin data; zero-state; < 1.5 s at 50k orders; axe/keyboard.

### 8.2 Orders (All orders, Awaiting shipment, Awaiting payment, Refunds & cancellations)
- **Purpose:** receive, prepare, ship and follow orders.
- **Functionality:** search (number, email, name, phone), filters (status, payment, created/paid range, amount), sort, quick tabs, pagination, notes, CSV export (permission-aware), vocabulary per D2.
- **Perm:** A,S view/process; export A full, S limited columns.
- **APIs:** `GET /api/admin/orders` (multi-status, ranges, sort), `GET …/export`, `POST …/notes`.
- **DB:** orders, order_notes, indexes; trigram search kept.
- **Tests:** every filter combination vs SQL; export columns by role; no provider data for S; pagination boundaries.

### 8.3 Order detail and status workflow
- **Purpose:** one place to understand and move an order.
- **Functionality:** items, address, payment summary (amounts only for S), refund summary (paid / refunded / refundable), status timeline with actor and time, actions per transition table (IA doc §5), tracking number, customer emails sent, notes, "Request cancellation/refund" (S) or "Cancel/refund" (A).
- **APIs:** existing status route (S,A); cancel-unpaid (S,A); request routes; admin decision routes.
- **DB:** `update_order_status`, `order_status_history`, `refund_requests`.
- **Tests:** every allowed and forbidden transition; stale-version conflict; S cannot cancel paid/refund (403 + DB-level); history rows complete.

### 8.4 Payments and refunds (Admin)
- **Purpose:** control money in and out.
- **Functionality:** payment attempts list (status, method, error), failed attempts vs failed orders, webhook problems; refund request queue with approve/reject and notes; refunds to issue; partial and full refunds with refundable balance; retry failed refunds; CSV export (A).
- **Perm:** A only; S: submit and see own requests.
- **APIs:** `/api/admin/payments`, `/api/admin/refund-requests` (+ approve/reject), existing refund execution.
- **DB:** payments, refunds (+processed_at), refund_requests (+events), payment_webhook_events; staff-hidden RLS.
- **Tests:** concurrency (double approve → one refund), partial then full, over-refund refused, provider failure → "Refunds to issue", webhook idempotency, S 403 everywhere, audit trail.

### 8.5 Inventory
- **Purpose:** know and control stock.
- **Functionality:** available/in stock/held-for-unpaid labels, per-variant low-stock threshold, adjust with reason, Low-stock and Sold-out views matching K10/K11, history drawer (Phase C), CSV (Phase C).
- **Perm:** A,S adjust.
- **APIs:** existing inventory routes + filters.
- **DB:** inventory, inventory_adjustments, default threshold setting.
- **Tests:** one threshold rule; dashboard = list; adjustments logged with actor; concurrency (existing).

### 8.6 Products and Collections
- **Purpose:** maintain the catalogue and merchandising.
- **Functionality:** unchanged editor; "Department" label; publish completeness checks; Phase C adds stock/units columns, bulk actions.
- **Perm:** A,S (as today; confirm).
- **Tests:** existing suites; label assertions.

### 8.7 Customers
- **Purpose:** know who buys.
- **Functionality:** registered customers only (no guests/staff); order history, addresses, lifetime spend, consent; search; export (A).
- **APIs:** `/api/admin/customers`, `/api/admin/customers/[id]`.
- **DB:** admin view over auth.users + profiles + orders (staff-only RLS).
- **Perm:** A full; S limited fields; no passwords/tokens ever.
- **Tests:** guest exclusion (568 vs 14 style fixture), counts vs SQL, field-level role tests, no PII in logs.

### 8.8 Enquiries inbox
- **Purpose:** receive and answer customer messages.
- **Functionality:** public form stores a message (validated, rate-limited, honeypot); list/detail, status new/answered, notes; no email is sent until approved.
- **APIs:** `POST /api/contact`, `/api/admin/enquiries`.
- **DB:** `contact_messages` (public insert via API only; staff read).
- **Perm:** A,S.
- **Tests:** validation, abuse limits, XSS-safe display, anonymous cannot read.

### 8.9 Settings and policy pages
- **Purpose:** configure the business safely.
- **Functionality:** grouped settings with ₹ inputs, "Not configured" markers, what-it-controls help; Privacy/Terms/Shipping/Returns pages stay unpublished until text is supplied; Action Center warning for unconfirmed checkout settings; optional live-mode checkout block (pending decision).
- **Perm:** A edits sensitive keys; S content/contact.
- **DB:** settings, pages.
- **Tests:** restricted keys (existing), no placeholder policy reachable publicly, footer links only for published pages.

### 8.10 Storefront content (Homepage, Pages, Journal, Navigation, Announcement bar, Media Library)
- **Purpose:** manage the website without code.
- **Functionality:** unchanged workflows with plainer labels/help text; hero title rules (40 chars, desktop/mobile) kept.
- **Perm:** A,S as today.
- **Tests:** existing e2e (draft → preview → publish), label snapshots.

### 8.11 Administration (Users & Roles, Activity log, System status)
- **Purpose:** control access and traceability.
- **Functionality:** roles (Admin-only), activity log as sentences with filters, retention; system status (scheduled tasks last run, email mode, payment mode, DB health).
- **Perm:** A only.
- **Tests:** S 403, audit entries for role/permission changes and exports.

### 8.12 Reports and exports (Phase C)
- **Purpose:** analysis and records.
- **Functionality:** R1–R9, CSV for lists; each with definition footer; role-filtered.
- **Tests:** totals equal dashboard and SQL; export audit rows; S cannot get finance exports; no unsupported metrics.

### 8.13 Cross-module rules (every phase)
One home per function (IA doc §6); labels match statuses; destructive actions confirmed; loading/empty/error/success states on every page; keyboard and axe clean; server-side + DB enforcement of every permission; no secrets or provider data in browser or logs; existing test suites remain green; documentation updated with each module.

## 9. Order of work and gates
A0 → A1–A6 → B1 → B2 → B3 → B4 → B5 → B6 → Phase C. Each step ends with a report and waits for your approval.
