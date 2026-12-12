# RICHCO — Admin Console audit (findings unchanged; owner decisions recorded in section 6)

Date: 2026-11-23. Method: read the page code, the API routes, the SQL functions and RLS, and queried the **local** database read-only; no data or code was changed. Legend: **[V]** verified in code/DB · **[U]** unverified · priorities P0–P3 as defined in `RICHCO_ADMIN_IMPLEMENTATION_ROADMAP.md`.

## 1. Executive summary
The Admin is a **content-and-catalogue console with a basic order desk**, not yet a business operating console. Its strengths are correctness and safety (every API is authenticated, validated, rate-limited, audited; stock and refunds are race-safe). Its weaknesses are **business clarity** (technical wording, one muddled KPI, no analytics), **missing operating modules** (Customers, Payments/Finance, Reports, Support inbox, Returns) and **a few wrong or misleading numbers** on the dashboard.

### Findings that need a decision first (P0/P1)
| # | Finding | Evidence [V] | Pri |
|---|---|---|---|
| A1 | **"Orders to fulfil" mixes two stages and its link shows only one.** The card counts orders with status `paid` **or** `processing`, but clicking it opens `?status=paid`, so the list is shorter than the number on the card. | `admin_dashboard_stats()` → `to_fulfil = status in ('paid','processing')`; card link `/admin/orders?status=paid` | P0 |
| A2 | **"Paid orders, last 30 days" is not sales.** It sums `total_paise` of orders whose `payment_status = 'paid'` and `paid_at` in 30 days. A **partially refunded** order drops out completely (its whole value disappears, not just the refunded part); a cancelled order awaiting refund still counts; it is not net of discounts/refunds, has no comparison period, no order count, no average order value. | same function | P0 |
| A3 | **Staff can cancel orders, issue refunds and change stock.** Order cancel/refund/status routes and inventory adjustment use the staff-level guard (no `admin: true`). Refunds move real money. | `src/app/api/admin/orders/[id]/{cancel,refund}/route.ts` use `adminRoute({ mutate: true })` | P1 (decision: should refunds be Admin-only?) |
| A4 | **Low-stock rule disagrees with the setting.** The dashboard alerts when available ≤ `greatest(low_stock_threshold, 2)`, so a threshold of 0 or 1 still alerts at 2, while the Inventory page shows "Alert at" as the raw value. | SQL above vs `inventory/page.tsx` column "Alert at" | P1 |
| A5 | **Dashboard computes "pending payment" orders but never shows them**, and there is no age/ failure view for unpaid or failed payments. | `pending_payment` key unused in `page.tsx` | P1 |
| A6 | **No Customers module.** `profiles` has 568 rows locally but only 14 real (non-guest) accounts: anonymous guests also get profiles, so any naive "total customers" number would be wrong. | DB counts | P1 |
| A7 | **No Payments/Finance view.** `payments`, `refunds`, `payment_webhook_events` tables exist but there is no list, reconciliation or failed-payment view; they are visible only inside one order. | pages list | P1 |
| A8 | **Contact form is not connected**, so there is no Customer Support module to review. | `ContactForm.tsx` shows a toast only | P1 |
| A9 | **No returns/exchange workflow** (and the return window setting is unset). | no table; `returns.*` settings unconfirmed | P1 (after policy) |
| A10 | **Orders list has no date range, sort, amount filter or CSV export;** statuses appear as raw words ("pending payment"). | `orders/page.tsx`, `api/admin/orders` | P1 |
| A11 | **Reports/analytics do not exist** beyond the dashboard. | no route | P2 |
| A12 | **Fulfilment is only a status plus free-text carrier and tracking number** (no packing slip, invoice, shipping label, partial shipment, courier list). | `update_order_status` | P2 |

## 2. Module-by-module audit
Columns answer the 12 requested questions in compressed form: **Purpose / users · Exists [V] · Missing or confusing · Labels and actions · List controls (search/filter/sort/pages) · States (loading/empty/error/success) · Permissions · Recommendation.**

### 2.1 Dashboard (`/admin`)
- **Purpose / users:** one-glance business health and "what needs me now". Owner and staff.
- **Exists:** 8 cards (Orders to fulfil, Paid orders last 30 days, Refunds required, Published products, Draft products, Sold-out sizes, Live collections, Unpublished content drafts); a low-stock list (10 rows); demo-data banner; recent activity (admin only); quick links. One API, one SQL function, real data [V].
- **Missing/confusing:** see A1, A2, A4, A5. Four of eight cards are content counts, not business signals. "Sold-out sizes" counts inventory rows whose available ≤ 0 for published products (clear enough, but "sizes" should read "size options"). "Recent activity" shows technical text such as "update · products".
- **Labels/actions:** "+ New product" is fine. Cards link to filtered lists (but A1).
- **Lists:** n/a. **States:** loading, error with retry [V]; empty states exist for low-stock/activity.
- **Permissions:** staff and admin see the cards; the audit trail is hidden from staff [V].
- **Recommend:** rebuild as Overview + Action Center (see dashboard blueprint). P0 fix for A1/A2 first.

### 2.2 Orders (`/admin/orders`, `/admin/orders/[id]`)
- **Purpose/users:** receive, check, prepare, ship, cancel, refund. Owner and fulfilment staff.
- **Exists:** list with search (order number/email, trigram indexed), status filter, payment filter, "refund required" filter, pagination 25/page; detail with items, address, payments, refunds, timeline; actions: mark processing / shipped (carrier + tracking) / delivered, cancel (+refund), partial/full refund, retry email. State machine is enforced in SQL (`paid → processing → shipped → delivered`, only when payment is `paid`) with row locks and optimistic versioning [V]. Customer emails are queued on each step [V].
- **Missing/confusing:** A3, A10, A12; no "unpaid for X hours" view; no notes/internal comments on an order; no order-level audit of who shipped (history has actor, but the page shows it only in the timeline); `delivered` cannot be reversed or turned into a return.
- **Labels:** "Processing" is ambiguous (see IA doc: rename to "Being prepared"); payment filter includes "unpaid / failed" without explanation.
- **Lists:** search + 2 filters + pagination; **no sort, no date range**.
- **States:** loading/error/empty present; success toasts present; stale-version conflict message present [V].
- **Permissions:** staff = admin for all order actions (A3).
- **Recommend:** keep the status model; relabel; add date filter, sort, "awaiting shipment" quick tabs, CSV export, internal notes; decide refund permission.

### 2.3 Payments (no page)
- **Exists [V]:** `payments` (provider ids, method, status, signature_verified), `refunds`, `payment_webhook_events` (idempotency). All reconciliation logic is in SQL functions.
- **Missing:** a Payments list (captured / failed / refunded), failed-payment follow-up, daily settlement/ reconciliation against Razorpay, webhook-failure view.
- **Recommend:** read-only **Payments** page (P1) before real launch; settlement reconciliation after real data exists (P2).

### 2.4 Fulfilment (no page; part of Orders)
- Covered by 2.2. Separate "Fulfilment" queue = Orders filtered by "awaiting shipment" (P1). Packing slip / label printing (P2).

### 2.5 Emails (`/admin/emails`)
- **Purpose:** see what customer emails were queued/sent/failed; retry.
- **Exists [V]:** outbox table (to, template, status, attempts, last error), retry button, provider mode shown; nothing is sent while mode is `outbox`; new allow-list guards.
- **Confusing:** statuses such as `not_sent` mean "email sending is switched off", not a failure; the module is placed under **Sales** though it is a system log.
- **Lists:** pagination and a status filter [V]; no search by email/order, no date filter. **Permissions:** staff and admin.
- **Recommend:** rename "Customer emails"; explain `not_sent`; link to the order; move under Orders or Settings.

### 2.6 Products (`/admin/products`, `/new`, `/[id]`)
- **Exists [V]:** list (name, status, gender, price, updated), search, status filter, pagination; editor with tabs (details, images, sizes/stock, collections, SEO), draft/publish with completeness check (images, variants, collections), optimistic version lock, duplicate SKU protection, archive; audit on every change.
- **Missing:** bulk actions (publish/unpublish/price), duplicate-product, product CSV import/export, per-product sales and stock summary on the list, sort controls, colour grouping.
- **Labels:** "Gender" (should read "Department" or "Men / Women / Unisex" — your catalogue term); status badges fine.
- **Permissions:** staff may create/publish [V] (decision: confirm).
- **Recommend:** add stock and sales columns, bulk status change, CSV export (P2).

### 2.7 Inventory (`/admin/inventory`)
- **Exists [V]:** per-size rows: Available, On hand, Reserved, Alert at; search by product/SKU; "low" filter; adjust dialog with reason; every change logged in `inventory_adjustments`; reservation model (reserve on checkout, deduct on payment, release on expiry) is race-tested.
- **Missing:** adjustment history view in the UI (data exists), reorder suggestions, stock value, receive-stock workflow, bulk/CSV update, "incoming".
- **Confusing:** "Reserved" needs a tooltip ("held for unpaid checkouts"); A4.
- **Permissions:** staff may adjust (acceptable for stock keeper; log shows who).
- **Recommend:** history drawer per size; low-stock threshold per product; CSV export (P2).

### 2.8 Collections (`/admin/collections`)
- **Exists [V]:** categories and collections (kind), publish status, hero image, SEO, drafts, ordering.
- **Missing:** product assignment is done in the product editor only (no "add products to this collection" screen), no sales/product count per collection.
- **Recommend:** product count column and a "manage products" panel (P2).

### 2.9 Homepage / Pages / Journal / Navigation / Media Library
- **Exists [V]:** section-based editor with draft, preview, publish, discard; reorder/duplicate/remove sections; validation by schema and database constraint; Markdown journal sanitised; navigation links; media upload (images only, SVG rejected), usage check before delete; hero titles limited to 40 characters.
- **Missing/confusing:** the section editor is a **generic field form** (field names such as "kicker", "headingLines", "tone" are developer words); no visual section previews; no scheduling of publish dates **[U]**; no revision history/rollback (drafts only); no broken-link check.
- **Lists:** pages and journal have status filters; media has search and bucket filter.
- **Permissions:** staff may publish content [V] (typical, confirm).
- **Recommend:** friendlier field labels and help text per section type (P2); page revision history (P3).

### 2.10 Settings (`/admin/settings`)
- **Exists [V]:** key/value settings with a confirmation state (unconfirmed / from prototype / confirmed), admin-only restricted keys enforced in the database, demo-data archive.
- **Missing/confusing:** shown as technical keys (`shipping.flat_fee_paise`); values in paise; no grouping into **Shipping, Tax, Returns, Store details, Inventory**; no explanation of what each controls; business-critical keys are still **unconfirmed**: shipping fee/free threshold, GST rate, return window/enabled, cancellation window, reservation minutes, support email/phone.
- **Recommend:** regroup and relabel (₹ input, not paise), show "where this appears", and block checkout settings from being left unconfirmed at launch (P1).

### 2.11 Users & Roles (`/admin/users`)
- **Exists [V]:** list of staff/admin users (admin only), change role with confirmation, cannot change own role; audit entry.
- **Missing:** invite flow, deactivate user, last-activity detail, customer list (belongs in Customers).
- **Permissions:** admin only [V].

### 2.12 Audit Log (`/admin/audit`)
- **Exists [V]:** row-level change log for products, variants, settings, roles, orders, refunds, pages, articles, collections, navigation, banners, media (49,493 rows locally from test runs); admin only.
- **Missing/confusing:** technical (table name, action) rather than a sentence; filters by table and action only (no person or date range) [V]; the audit API looks up each actor's email one by one (slow for large pages); no retention/archiving plan for a table that grows quickly.
- **Recommend:** "Activity" page with human sentences ("Priya changed price of The Oxford from ₹8,999 to ₹9,499"); filters; retention policy (P2).

### 2.13 Reports and analytics
- **Exists:** none (only dashboard counts). **Recommend:** curated report set per `RICHCO_DASHBOARD_ANALYTICS_BLUEPRINT.md`.

## 3. Cross-cutting audit
| Topic | Finding |
|---|---|
| **Terminology** | Technical words appear in the UI: "to fulfil", "Processing", "refund required", "Alert at", "Reserved", "kicker", "slug", "variant". A glossary and renamed labels are in the IA document. |
| **Navigation** | 3 groups (Sales, Catalogue, Website, Business) with Emails under Sales and Settings/Users/Audit under Business. No Customers, Payments, Reports, Support. |
| **Data reality** | Every module is backed by real database tables and server-side authorisation [V]. No page uses fake data. |
| **Permissions** | Database RLS + API guard + proxy gate [V]. Staff cannot manage roles or restricted settings. Open question: refund/cancel/price/publish by staff (A3). |
| **Pagination/search** | Orders, products, inventory, media, emails, audit, users have paging; searches are database-side with indexes for orders. |
| **States** | Shared Loading / ErrorBox / Empty / toast components are used on every page [V]. Destructive actions use a confirmation dialog [V]. |
| **Accessibility** | Axe: 0 violations across 15 admin pages × 2 viewports; keyboard operation; dialogs are labelled [V]. No manual screen-reader pass [U]. |
| **Time zones** | Dates are shown in the browser's locale. Business reports must use India time (IST) day boundaries; the database stores UTC. **[U]** how `when()` formats. |
| **Money** | Integer paise end to end; shipping and tax are zero because unset [V]. Dashboard revenue is "total", not net (A2). |
| **Performance at scale** | Local synthetic test: 5,000 orders, all admin queries < 12 ms after RLS fix [V]. Analytics queries will need indexes on `orders(paid_at)`, `orders(created_at)`, `order_items(product_id)`, `order_items(variant_id)`, `payments(created_at)`, `refunds(created_at)` — currently **absent** (existing: status, user, trigram, pending) [V]. |
| **Security of sensitive data** | Customer addresses and emails are visible to staff in order detail (needed for fulfilment). No card data is stored. Logs redact PII. |

## 4. What to consolidate, rename or remove
- Merge **Emails** into an **Orders → Customer emails** tab or Settings → System (it is a log, not a sales tool).
- Keep **Homepage** but also expose it under "Storefront & Content" with Pages/Journal/Navigation/Media.
- Remove the dashboard cards "Published products", "Draft products", "Live collections" and "Unpublished content drafts" from the *business* overview; keep them as a small "Catalogue & content" strip.
- Rename: *Orders to fulfil → Orders awaiting shipment*; *Processing → Being prepared*; *Refunds required → Refunds to issue*; *Sold-out sizes → Sold-out size options*; *Alert at → Low-stock alert at*; *Reserved → Held for unpaid orders*.

## 5. Not verified (explicitly)
The audit page offers table and action filters [V in API] but no person/date filter; exact date formatting; whether journal/pages support scheduled publishing; real-device admin use; behaviour with thousands of audit rows in the UI; any Razorpay or Resend real-provider behaviour.

## 6. Owner decisions applied (2026-11-23) — effect on the findings
| Finding | Decision | Result |
|---|---|---|
| A1 "Orders to fulfil" | Rename to **Orders awaiting shipment** (paid, not shipped); card opens the same rows | Phase A |
| A2 revenue card | **Net sales** cash basis (paid amounts − refunds actually issued in period), plus Orders received, Paid orders, AOV = net sales ÷ paid orders; IST | Phase A; blueprint K1–K4 |
| A3 Staff can cancel/refund | Staff **cannot** cancel paid orders, refund or open Payments; they **request**, Admin approves; enforced in API **and** database | Phase A0 (security), workflow in Phase B3 |
| A4 stock rule | Low-stock = at/below the variant's configured threshold; Sold-out = published variant at zero available | Phase A |
| A5 hidden stats | Awaiting payment and payment failures (failed *attempts*, 24 h) shown | Phase A |
| A6 customers | Exclude anonymous guest profiles from registered-customer counts | Phase B4 |
| A7 payments/finance | Admin-only Payments & Refunds; refund states requested/approved/processing/completed | Phase B3 |
| A8 contact form | Enquiries inbox, no email until sending is approved | Phase B5 |
| A9 returns | Wait for your return policy (not invented) | Phase C |
| A10 orders list | Date ranges, sort, quick tabs, permission-aware export, notes | Phase B2 |
| A11/A12 reports, fulfilment extras | Only after reliable data (Phase C/D); no unsupported analytics | later |
| Settings (shipping, GST, returns, cancellation, support contact, Privacy, Terms) | **Pending your confirmation; shown as Not configured; no placeholder policies published** | Phase B6 |
| Cost prices | You will provide later; profit, margin, inventory valuation deferred | Phase D |
New requirement: **no duplicated functionality** between modules (IA document §6) and **a documented order status history/transition table** (IA §5).
