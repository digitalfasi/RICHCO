# RICHCO — Ecommerce benchmark (public sources only)

Date of research: 2026-11-23. Method: public pages and public documentation only. No private Admin, Seller Central or Shopify Admin was accessed.
Legend: **[O]** observed on a public page · **[D]** stated in public documentation · **[R]** my recommendation for RICHCO · **[U]** could not be verified.

## 1. What could and could not be accessed
| Source | Result |
|---|---|
| wearcomet.com home page | Read (HTTP 200). |
| wearcomet.com collection and product pages | **[U]** Rate-limited (HTTP 429) on two attempts each: filters, sort, product gallery, size selector, delivery/returns block, reviews and cross-sell were **not observed**. |
| amazon.in storefront | **[U]** HTTP 503 on two attempts: customer-side order tracking and returns were **not observed**. |
| sell.amazon.in (public seller marketing/learn pages) | Read. Only marketing-level descriptions of Seller Central. |
| sellercentral.amazon.in | **[U]** Login-gated. Not accessed. Anything about its internals below comes from sell.amazon.in marketing text only. |
| Shopify help centre (help.shopify.com/en) | Read: analytics definitions, order/payment/fulfilment statuses, inventory states, reports list, customer segments. Shopify Admin itself not accessed. **[U]** Low-stock alerts: not found in the pages read. |

Comet's storefront is a reference for customer-facing design only; nothing here claims knowledge of its private back office.

## 2. Observed: Comet storefront (home page only)
- **[O]** Announcement bar with a discount code; top nav MEN / WOMEN / ABOUT US plus a drawer; mega-menus with image tiles; support group (Track Order, Returns and Exchanges, FAQ, Contact); store locator; recent and trending searches in the search drawer; login by mobile/WhatsApp OTP or email.
- **[O]** Home order: hero with two buttons → quick-add carousel → editorial banner → "shop by silhouette" tiles → testimonials marked "Verified reviewer" → press logos → referral banner → bestsellers → "register to get notified" (size, city) form → footer.
- **[O]** Product cards: text badges (NEW IN, RESTOCKED, LIMITED PAIRS), "MRP inclusive of taxes", colour as text, UK sizes 3–12, Quick Add.
- **[O]** Footer: policy links (returns, shipping, privacy, T&C), WhatsApp/email support, registered address, social links.

## 3. Documented: Amazon seller (public marketing pages)
- **[D]** Seller Central dashboard tabs: Orders, Today's Sales, Buyer Messages, Buy Box Wins, Account Health, Customer Feedback, Total Balance. Left navigation: Catalogue, Inventory, Pricing, Orders, Advertising, Growth, Reports, Performance, Services, B2B.
- **[D]** Fulfilment modes named: FBA, Easy Ship, Self-ship. Payout: eligible 7 days after delivery, deposited every 7 days (FAQ text).
- **[D]** Account Health ratings: Good, Fair, At Risk, Critical.
- **[U]** Order status names, low-stock alert rules, named report list and return statuses are **not public**.

## 4. Documented: Shopify (help centre)
| Topic | What Shopify documents |
|---|---|
| Gross sales | Product price × quantity, before discounts, returns, taxes, shipping. |
| Net sales | Gross sales − discounts − sales reversals (returns). Taxes and shipping not subtracted. |
| Total sales | Net sales + shipping + taxes + fees/duties ("amount customers spent"). |
| Orders | Number of orders placed. |
| Average order value | (Gross sales − discounts) ÷ orders. |
| Returning customer rate | Returning customers ÷ customers who ordered. |
| Conversion rate | Sessions that completed checkout ÷ sessions (needs cookie-consented session tracking). |
| Order status | Open / Archived / Canceled. |
| Payment status | Pending, Authorized, Paid, Partially paid, Refunded, Partially refunded, Voided, Unpaid, Expired… |
| Fulfilment status | Unfulfilled, In progress, On hold, Scheduled, Partially fulfilled, Fulfilled. |
| Return status | Return requested, Return in progress, Returned, Inspection complete. |
| Inventory states | On hand = Available + Committed + Unavailable; Incoming. "Stop selling when out of stock" is the default. |
| Reports | Categories: Sales, Orders, Customers, Inventory, Finance, Marketing, Acquisition, Behavior, Profit. Examples: total sales over time / by product / by variant; orders over time; fulfilled orders over time; new vs returning customers; month-end inventory; products by sell-through rate; days of inventory remaining; net payments by method; sales reversals by order. |

Key lesson **[R]**: Shopify keeps **payment status** and **fulfilment status** as two separate, plainly named things, and separates gross / net / total sales. RICHCO's single `status` column plus a separate `payment_status` is already close to this model; the dashboard just does not label it that way.

## 5. Comparison: what RICHCO should adopt, adapt or skip
| Capability | Comet (storefront) | Shopify (documented) | Amazon seller (public text) | RICHCO today [V] | Recommendation [R] |
|---|---|---|---|---|---|
| Plain-language order states | Track Order link | Payment + Fulfilment statuses | "Unshipped"-style tasks **[U]** | `pending_payment, paid, processing, shipped, delivered, cancelled` shown as raw words | Adopt Shopify's idea: show "Payment" and "Fulfilment" labels; rename in UI only (see IA doc) |
| Dashboard sales metrics | n/a | Gross / net / total sales, orders, AOV | Today's Sales, Total Balance | One card "Paid orders, last 30 days" | Adopt gross/net split, orders, AOV, previous-period comparison |
| Action list | n/a | Home to-do cards | Orders tab, notifications | Low-stock list only | Adopt an "Action Center" |
| Inventory states | "Limited pairs" badge | On hand / available / committed | Inventory alerts (marketing text) | quantity, reserved, "Available", "Alert at" | Adopt names On hand / Reserved / Available; keep reservation model |
| Returns & exchanges | Returns and Exchange portal (footer link) | Return statuses | Returns tab (internal) **[U]** | Not built; policy unset | Plan after you set the return policy (P1/P2) |
| Customer list & segments | Account login | Customers + rule-based segments | Buyer messages | No Customers page | Basic Customers page (P1); segments are P3 |
| Promotions | Code in announcement bar, referral | Discount codes report | Advertising | Banners only; no discount codes | Defer until policy decided (P2/P3) |
| Reviews/social proof | Verified testimonials, press logos | Apps | Customer feedback | None | Content-managed testimonials (P2); verified reviews (P3) |
| Back-in-stock / notify | "Register to get notified" form | Apps | n/a | None | P2 "Notify me" capture per size |
| Reports | n/a | ~11 report families | "40+ metrics" (marketing) | None | Small curated set (see analytics blueprint) |
| Support | WhatsApp/email, store locator, FAQ | Inbox apps | Seller support | Contact form is a placeholder (not connected) | Wire contact form + support inbox (P1) |
| Traffic / conversion | n/a | Sessions, conversion (consent-based) | Business reports | **No tracking exists** | Do not show until an analytics tool is added (P3) |

## 6. What not to copy
- Amazon's marketplace concepts (Buy Box, advertising, FBA, account health) do not apply to a single-brand store.
- Shopify's large app/extension surface and multi-location inventory are unnecessary for one brand with one stock location.
- Comet's discount code, referral and OTP login are business decisions, not defaults: they need your policies first.

## 7. Limits of this benchmark
Only public pages were used; several were blocked or rate-limited (listed above). Conclusions about private back-office features are not made. Re-run the storefront comparison once Comet's collection/product pages and amazon.in are reachable.

## 8. How the owner's decisions refine the recommendations (2026-11-23)
| Benchmark idea | Owner's decision |
|---|---|
| Shopify net sales = gross − discounts − returns | RICHCO uses a **cash-basis** variant: paid order amounts minus refunds actually issued in the period (operational, not accounting revenue); AOV = net sales ÷ paid orders |
| Shopify keeps payment status and fulfilment status separate | Adopted in labels: *Paid — awaiting preparation*, *Being prepared*, *Shipped*; database values unchanged |
| Shopify/Amazon allow staff-level refunds via permissions | RICHCO: Staff cannot refund; they submit a request, Admin approves |
| Shopify reports (cost, profit) | Deferred until you supply cost prices |
| Comet-style policy footer, discount code, referral | Not built; policies and promotions wait for your decisions |
| Traffic/conversion analytics | Not displayed until a tracking tool exists |
