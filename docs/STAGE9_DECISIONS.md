# Stage 9 — decisions needed from you (options and recommendation)

No business policy value is assumed anywhere. Shipping fee/free threshold, GST, return window and cancellation window stay **unset** until you provide them.

## A. Business policies (values only you can set)
| Item | Options | Recommendation |
|---|---|---|
| Shipping fee & free-shipping threshold | flat fee / free above threshold / by region / always free | Provide real numbers from your logistics contract; start with a single flat fee + free threshold (simplest to explain and test). |
| GST | prices tax-inclusive (Indian retail norm) / tax-exclusive; rate per product category | Confirm with your accountant. GST handling is not implemented yet (no rate or invoice logic assumed); it needs your decision before any build. |
| Return window / conditions | none / N days / exchange-only | Provide your policy text; the storefront static pages (Shipping, Size, etc.) are CMS content and can be edited by you. |
| Cancellation window | before dispatch only / N hours after payment | "Until dispatch" is a common choice; the window is your decision. |

## B. Technical decisions
| # | Decision | Options | Recommendation |
|---|---|---|---|
| 1 | Shared rate-limit store | Upstash Redis (built, needs account) / Vercel KV / edge WAF only | **Upstash** + edge WAF rules for volumetric abuse. Code is ready; needs your URL + token. |
| 2 | Storefront CSP | A keep inline (current) / B SRI hashes (experimental) / C nonce on every page (all dynamic) | **A** at launch, spike **B** on staging. Admin already has the strict nonce CSP. |
| 3 | Scheduler | Supabase `pg_cron` / Vercel Cron (Pro) / QStash | **`pg_cron`** (included with Supabase). See `SCHEDULER_AND_HOSTING.md`. |
| 4 | Host | Vercel Pro / Docker on a VPS | **Vercel Pro** for first launch (CDN + ISR + cron); Docker image remains the portable fallback. |
| 5 | Point-in-time recovery | buy at launch / daily backups only | **Buy PITR** once real orders exist; until then daily backup + tested restore. |
| 6 | Large editorial PNGs (2.1 / 1.6 / 2.5 MB) | re-encode to WebP/AVIF at equal quality / leave | **Re-encode** (approve first; originals kept). Largest single performance gain on mobile. |
| 7 | Shop page size | 24 per page + "Load more" (built) / numbered pages / infinite scroll | Keep **24 + Load more** (accessible, simple). Tell me if you prefer a different page size. |
| 8 | Test credentials | Razorpay test keys + webhook secret; Resend key + domain | See `RAZORPAY_TEST_PROCEDURE.md` and `RESEND_TEST_PROCEDURE.md`. Set them in `.env.local` yourself. |

## C. Design-owned items (V23) — see `V23_DEVIATIONS.md`; nothing changed without your approval
## D. Content items to confirm — AUREN/VAREL and mobile Derby→Oxford link (below and in the report)
* **Resolved:** AUREN and VAREL were dummy names from the V23 prototype. Both hero titles are now the editable CMS headline "NEW COLLECTION" (max 40 characters; see ADMIN_CONSOLE.md). RICHCO remains the brand.
* In the prototype's mobile "Limited Edition" block the heading says **THE DERBY**, the image is a Derby still-life and the accessible label reads "Explore The Derby", but the link target is `#product/the-oxford` (product `p01` = The Oxford; The Derby is `p02`). The app reproduces this. Options: (1) keep (intentional? unlikely); (2) link to **The Derby** (`/product/the-derby`); (3) change heading/image to The Oxford. **Recommendation: option 2** (a one-field CMS change), since heading, image and label all say Derby.
