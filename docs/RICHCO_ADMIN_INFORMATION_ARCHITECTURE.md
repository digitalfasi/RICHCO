# RICHCO — Admin information architecture (revision 2 — owner decisions applied)

Date: 2026-11-23, revised with the owner's decisions (vocabulary, staff permissions, refund workflow, Phase B order). Planning only; **nothing implemented**. Basis: the audit (`RICHCO_ADMIN_AUDIT.md`), the benchmark and RICHCO's actual size: one brand, one stock location, one currency, a small team. The structure below deliberately has **fewer** modules than a marketplace or Shopify; modules appear only when they have data and a decision to support.

## 1. Current vs proposed navigation
| Today (4 groups, 13 items) | Proposed (7 groups) |
|---|---|
| Dashboard | **Overview** — Dashboard (business overview + Action Center) |
| Sales: Orders, Emails | **Orders** — All orders · Awaiting shipment · Awaiting payment · Refunds & cancellations · Customer emails |
| Catalogue: Products, Inventory, Collections | **Catalogue** — Products · Inventory (stock) · Collections |
| *(none)* | **Customers** — Customers (P1) · Enquiries inbox (P1, after contact form is connected) · Returns & exchanges (P2, after policy) |
| Website: Homepage, Pages, Journal, Navigation, Media Library | **Storefront** — Homepage · Pages · Journal · Navigation · Announcement bar · Media Library |
| *(none)* | **Finance & Reports** — Payments (P1) · Reports (P2: Sales, Products, Inventory, Payments, Customers) |
| Business: Settings, Users & Roles, Audit Log | **Administration** — Settings (grouped) · Users & Roles · Activity log · System status |

**Policy pages:** Privacy, Terms, Shipping and Returns pages are created unpublished and published only when you supply the text.

**Deferred (do not create yet):** *Marketing & Promotions* (no discount-code policy; announcement bar already lives in Storefront), *Customer Support* as a separate module (enquiries + returns sit under Customers), *Analytics* for traffic/conversion (no tracking). They are added when the matching decision/data exists (roadmap P3).

### Sidebar wireframe
```
RICHCO  ADMIN CONSOLE
 ◧ Overview
 ORDERS
   All orders        (badge: n awaiting shipment)
   Awaiting shipment
   Awaiting payment
   Refunds & cancellations (badge: n to issue)
   Customer emails
 CATALOGUE
   Products · Inventory (badge: n low) · Collections
 CUSTOMERS
   Customers · Enquiries (badge) · Returns & exchanges
 STOREFRONT
   Homepage · Pages · Journal · Navigation · Announcement bar · Media Library
 FINANCE & REPORTS
   Payments · Reports
 ADMINISTRATION            (Settings visible to staff read-only/limited; the rest Admin)
   Settings · Users & Roles · Activity log · System status
```
Badges are real counts from the Action Center; groups collapse on mobile.

## 2. Terminology (apply everywhere: labels, filters, emails, exports)
| Current wording | Proposed | Reason |
|---|---|---|
| Orders to fulfil | **Orders awaiting shipment** (New n · Being prepared n) | States exactly the status (paid but not shipped) |
| paid (order status) | **Paid — awaiting preparation** | Approved wording: payment confirmed, packing not started |
| fulfilled / delivered-or-shipped wording | **Shipped** (and **Delivered** when delivered) | Approved wording; database values `shipped`, `delivered` unchanged |
| processing | **Being prepared** | "Processing" is ambiguous (payment vs packing) |
| pending payment | **Awaiting payment** | Plain |
| Paid orders, last 30 days | **Net sales** (with period selector) + **Orders received** | Correct measure (blueprint K1/K3) |
| Refunds required | **Refunds to issue** | Tells the action |
| Sold-out sizes | **Sold-out size options** | A "size" is a product×size row |
| Alert at | **Low-stock alert at** | |
| Reserved | **Held for unpaid orders** (tooltip) | Reservation is a system term |
| On hand | **In stock (physical)** | Keep "On hand" in tooltip |
| Available | **Available to sell** | |
| Gender | **Department** (Men / Women / Unisex) | Approved for the Admin **and** for the storefront filter title (decision 2026-11-23; implementation in Phase A5) |
| Slug | **Web address (URL name)** | |
| Variant | **Size option** | |
| Kicker | **Small heading above title** | |
| Tone, headingLines, priceProductSlug… (section fields) | Plain labels + help text | |
| Emails | **Customer emails** (status `not_sent` → "Not sent — email sending is off") | Not a failure |
| Audit Log (update · products) | **Activity log** ("Priya changed the price of The Oxford") | Human sentence |
| Demo data | **Sample data** | |
| Maintenance | **Scheduled tasks** | |
Every status badge, KPI and filter uses these words; the database values do not change.

## 3. Module specifications
For each: purpose · subpages · primary actions · permissions (Admin = A, Staff = S; items marked **?** need your decision) · dependencies.

### Overview
Purpose: business health and next actions. Content per the dashboard blueprint (K1–K12 + Action Center). Permissions (decided): A and S see sales cards and amounts; payment-failure and refund cards are Admin-only. Dependencies: new SQL functions, indexes, IST handling.

### Orders
- **All orders:** search (order no., email, customer name, phone), filters (status, payment, date range, amount, refund-to-issue), sort, CSV export, saved quick tabs.
- **Awaiting shipment:** the packing queue, oldest first, bulk "mark being prepared", print packing slip (P2), enter carrier + tracking → "Shipped" (customer email).
- **Awaiting payment:** unpaid checkouts with age; auto-expire (existing); manual cancel.
- **Refunds & cancellations:** orders with refund to issue, issued refunds (partial/full), reasons.
- **Order detail:** items, address, payment, refunds, timeline, internal notes (new), customer emails sent.
- Actions/permissions (decided): prepare/ship/deliver A,S; cancel unpaid A,S; **cancel paid and every refund: Admin only**; Staff submit a request that an Admin approves or rejects.
- Dependencies: filters/sort API, notes + reasons migration, status labels.

### Catalogue
- **Products:** list with stock and 30-day units; bulk publish/unpublish; duplicate; CSV export. Editor unchanged (tabs). Permissions: S may create/edit/publish **?**.
- **Inventory:** per size option; adjust with reason; history drawer; low-stock list; CSV export; per-product alert level. Permissions: A,S.
- **Collections:** product count, manage-products panel.
- Dependencies: reorder/low-stock rule (A4).

### Customers
- **Customers (P1):** list of real customers (accounts with ≥ 1 order or registered), email, phone, orders, total spent, last order; detail page with order history and addresses; staff see only what fulfilment needs. No editing of customer passwords. Marketing consent shown (`marketing_opt_in`).
- **Enquiries (P1):** messages from the contact form: new / answered; reply by email (needs Resend live and approval).
- **Returns & exchanges (P2):** request → approve → received → refund/exchange; depends on your return policy.
- Permissions: A,S view; export A only **?**.

### Storefront
Existing modules, with plain-language labels and help text; add **Announcement bar** (currently inside homepage/banners), revision history (P3), broken-link check (P3). Permissions: A,S edit and publish **?**.

### Finance & Reports
- **Payments & Refunds (P1, Admin only):** payment attempts (started / paid / failed), failed attempts vs failed orders, provider reference (masked), webhook failures; **refund requests** queue (requested → approved/rejected → processing → completed/failed); refunds to issue; link to order.
- **Reports (P2):** R1–R10 from the blueprint, CSV export. Permissions: A (S limited to operational reports **?**).
- Dependencies: indexes and SQL functions; Razorpay settlement file import is P3.

### Administration
- **Settings (grouped, ₹ inputs):** Store details · Shipping · Tax (GST) · Returns & cancellation · Inventory (reservation minutes, default low-stock level) · Customer emails · Content. Each setting shows what it controls and its confirmation state; unconfirmed critical settings raise an Action Center item. Permissions: Admin edits all, including sensitive keys; Staff edit content and contact text only (as today). Unconfirmed policy values show as **Not configured**; no placeholder policy is published.
- **Users & Roles:** invite, change role, deactivate; cannot change own role (existing).
- **Activity log (A):** readable sentences; filter by person, date, area; retention/archiving policy.
- **System status (A):** scheduled-tasks last run, email outbox mode and failures, payment mode (test/live), database health.

## 4. Role matrix (decided)
| Area | Admin | Staff |
|---|---|---|
| Dashboard: sales cards and amounts, order pipeline, stock | ✔ | ✔ |
| Dashboard: Payment failures, refund requests/refunds to issue | ✔ | ✘ (cards not shown; API 403) |
| Orders: view, search, export (allowed columns) | ✔ | ✔ (export without provider data) |
| Orders: mark being prepared / shipped / delivered, tracking, notes | ✔ | ✔ |
| Orders: cancel an **unpaid** order | ✔ | ✔ (not covered by your decision; assumed allowed — confirm) |
| Orders: cancel a **paid** order, issue any refund | ✔ | ✘ |
| Refund/cancellation **request** | decide (approve/reject) | submit; see own requests and their status |
| Payments page, provider references, webhook events | ✔ | ✘ |
| Products and collections, inventory adjustment | ✔ | ✔ (as today; confirm) |
| Customers | ✔ full, export | ✔ limited fields, no export |
| Enquiries inbox | ✔ | ✔ |
| Storefront content | ✔ | ✔ (as today; confirm) |
| Reports: sales, products, inventory | ✔ | ✔ |
| Reports/exports: payments, refunds, finance | ✔ | ✘ |
| Settings: money, tax, returns, cancellation, sensitive keys | ✔ | ✘ |
| Settings: contact text and content | ✔ | ✔ |
| Users & Roles, Activity log, System status | ✔ | ✘ |
Enforcement in **three layers** (proxy gate, API guard, database): refund and cancel-paid SQL functions verify the acting user is an Admin; Row-Level Security hides `payments`, `payment_webhook_events` and `refunds` from Staff; Staff order pages read order-level amounts only. Every export runs the same guarded query as the screen.

## 5. Order status history and transition rules
Database statuses are unchanged; labels per section 2. Every transition writes a history row (from, to, who, when, note) shown as a timeline; transitions run under a row lock with an optimistic version check (existing behaviour [V]).
| From | To | Who | Conditions | Side effects |
|---|---|---|---|---|
| (checkout) | Awaiting payment | Customer | Cart valid, stock reserved | Stock **reserved** for the reservation window |
| Awaiting payment | Paid — awaiting preparation | System (verified payment/webhook) | Provider signature + amount verified | Stock **deducted**, confirmation email |
| Awaiting payment | Cancelled | Customer, **Staff**, Admin, system (expiry) | No payment captured | Reservation **released** |
| Paid — awaiting preparation | Being prepared | Staff, Admin | Payment is `paid` | Optional customer email |
| Paid — awaiting preparation / Being prepared | Shipped | Staff, Admin | Carrier + tracking number recorded | Shipped email |
| Shipped | Delivered | Staff, Admin | — | Delivered email |
| Paid — awaiting preparation / Being prepared | Cancelled | **Admin only**, after a request or on Admin's own decision | Refund approved for the full paid amount | Refund processing → completed; stock **restocked**; email |
| Any paid state | Partly refunded / Refunded (payment state) | **Admin only** | Amount ≤ refundable balance | Refund recorded; order status unchanged unless cancelled |
Not allowed: moving backwards (e.g. Shipped → Being prepared), skipping states, cancelling Shipped/Delivered orders (a returns workflow handles those later, Phase C), any refund above the paid amount. The UI shows only the actions valid for the current state and the user's role; the server and database reject the rest.

Customer-facing labels for the same statuses (storefront account and emails) are defined in the blueprint, section 3.3 (Payment pending, Order confirmed, Preparing your order, Shipped, Delivered, Cancelled, Refund in progress, Partially refunded, Refunded).

## 6. One home per function (no duplicated modules)
| Function | Lives in | Elsewhere it only… |
|---|---|---|
| Issuing/approving refunds | Payments & Refunds (Admin) | Order detail offers **Request** (Staff) or links to the request (Admin) |
| Customer emails log/retry | Orders › Customer emails | Order detail shows emails for that order (read-only) |
| Stock levels, thresholds, adjustments | Inventory | Dashboard and Products link to it; Products editor shows stock read-only after Phase C |
| Low-stock and sold-out lists | Inventory views | Dashboard shows counts only |
| Sales numbers | one set of SQL functions | Dashboard, Reports and Sales detail call the same functions |
| Announcement bar | Storefront | Not in Settings or Homepage sections |
| Customer list | Customers | Orders show the customer name and link |
| Contact details shown to shoppers | Settings › Store details | Pages reference them; no second copy |
| Activity history | Activity log | Order timeline is order-specific only |
| Exports | a single Export button per list, same query as the screen | No separate "export module" |

## 7. What is deliberately not proposed
Multi-location inventory, supplier/purchase-order module, loyalty points, gift cards, subscriptions, multi-currency, marketplace integrations, A/B testing, advertising tools, a page-builder redesign, or replacing Next.js/Supabase.
