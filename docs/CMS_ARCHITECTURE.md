# RICHCO – Dynamic CMS architecture (mandatory requirement)

**Principle:** Supabase PostgreSQL is the single source of truth. V23 products/copy are *demo seed data only*. Nothing business-facing stays hardcoded; adding or changing a product or page never needs a code change or redeploy.

## 1. Layering (target)
| Layer | Location | Rule |
|---|---|---|
| Models / repositories | `src/server/repositories/*` | Only place that talks to Supabase tables. Typed via `database.types.ts`. |
| Services | `src/server/services/*` | Business rules, validation (zod), transactions (SQL functions), audit. No HTTP. |
| REST API | `src/app/api/**` (public) and `src/app/api/admin/**` | Thin: parse → authorise → call service → map errors. |
| Storefront UI | `src/components`, `src/app/(store)` | Reads via services in Server Components; never imports repositories directly in client code. |
| Admin UI | `src/app/admin/**` | Server-guarded by role; calls `/api/admin/*`. |
| Media | Supabase Storage (`product-images`, `cms-media`) + `media_assets` table | Upload via signed admin-only API; DB stores path + metadata. |
Today `src/server/catalog.ts` and `cart.ts` mix repository + service; they are split in Stage 5.

## 2. Schema changes required (new migrations; additive, no data loss)
**Products**
- `status` enum `draft | published | archived` (replaces boolean `is_active`; data-migrated: true→published, false→archived), `published_at`, `archived_at`.
- `compare_at_price_paise` (check ≥ price), `is_featured`, `is_new_arrival`, `featured_rank`, `seo_title`, `seo_description`, `is_demo boolean default false`.
- `product_attributes` (product_id, key, value) for material/occasion/other facts; current text columns become the first attributes.
- `categories` (tree: gender → type) in addition to existing `collections`; `product_categories` / `product_collections` join tables (a product can sit in several collections; `collections` gain `description`, `hero_media_id`, `status`, `sort_order`).
- Variants: `status`, per-variant `barcode`; size system field (`size_label` + `size_system`).
- `media_assets` (id, bucket, path, width, height, bytes, mime, alt, created_by); `product_images` references `media_asset_id` (path stays for backwards compat). Ordering, hero/hover/card flags already exist.
- Soft delete: products are **archived, never hard-deleted** once they have orders (FKs from order_items will be `on delete restrict`).

**Site content (all admin-editable)**
- `pages` (slug, title, status, seo) + `page_sections` (page_id, position, type, jsonb `data`, status): used by Home, About, Shipping, Returns, Contact, Craft, Size guide. Section types: `hero`, `product_rail`, `collection_tiles`, `promo_banner`, `rich_text`, `image_text`, `faq`, `table` (size chart), `contact_info`.
- `banners` (placement, schedule start/end, link, media, status) – topbar message and promos.
- `journal_articles` (slug, title, excerpt, body (markdown), cover media, author, status, published_at).
- `navigation_items` (menu: header/footer/mobile, label, href, position, parent).
- `settings` (already exists) gains typed groups: `contact.*`, `shipping.*`, `tax.*`, `returns.*`, `social.*`; a zod schema per key validates admin writes.
- Every table above: RLS = public read **only when status='published' (and within schedule)**; write = admin/staff via role check; audit trigger on all.

## 3. Storefront changes (Stage 5a)
- Replace `src/content/pages.ts`, hardcoded home sections (hero copy, tile images, rail picks by slug, "THE DERBY" block), About, Journal/Article, footer & nav links, size table with DB-driven sections rendered by a section-renderer component keyed by `type`. Existing V23 markup/CSS becomes the renderer for each type (visual parity kept).
- Home product selections become `product_rail` sections (manual list or rule: featured / new arrivals / collection).
- ISR with `revalidate` + **on-demand revalidation** (`revalidateTag`) fired by admin saves so changes appear immediately (tags: `products`, `product:{slug}`, `collection:{slug}`, `page:{slug}`, `settings`).
- Catalogue scaling: server-side pagination/filtering (`/api/products?collection=&gender=&page=`), DB indexes + trigram/FTS search column; drop client-side full-list filtering and in-memory search.

## 4. Admin API & authorisation
- Roles: `admin` (everything), `staff` (products/content/inventory, no settings/roles). Checked in service layer *and* by RLS.
- Product save = one SQL function / transaction (`admin_save_product(jsonb)`) writing product, attributes, categories, images order, variants and inventory atomically + audit row. Publish/unpublish = status change function with validation (needs ≥1 image, price, ≥1 active variant).
- Image replace/reorder/delete: upload to Storage via admin-only signed URL, validate type/size, then DB write; old objects removed only after commit; a failed save leaves previous images intact.
- Idempotency + optimistic locking (`updated_at` / `version`) to avoid overwriting concurrent edits.
- Rate limiting and input validation on every admin endpoint.

## 5. Demo vs real data
- `supabase/seed.sql` = **dev/demo only**, now idempotent (`ON CONFLICT DO NOTHING`; re-runs never overwrite admin edits). It runs only on `supabase db reset` (local). Production deploy runs `db push` (migrations only) – seed is never executed there.
- Demo rows get `is_demo = true` (added in migration) so Admin can bulk-archive demo products/content when real data is entered; no code change involved.
- Dev stock (`supabase/dev-stock.sql`) stays a separate local script.
- Migrations contain structure plus only unavoidable reference data (collections Formal/Casual, default settings with null values).
- Production never receives `db reset`; the reset script already refuses non-local targets.

## 6. Acceptance test (local, automated – Playwright + API + pgTAP)
Create product (draft) → not visible publicly → publish → appears in its collection/shop/search → edit price + description → storefront shows new values (after revalidation) → replace images → edit sizes/inventory (stock reflected on PDP) → unpublish → 404 on PDP, absent from lists/search/sitemap → assert V23 products and unrelated settings/content rows unchanged (row hashes before/after) → audit log contains each action.

## 7. Revised roadmap
1. **4b (current)** finish storefront verification; Storage upload of V23 images; `docker`/visual hover checks.
2. **5a – CMS data foundation:** migrations in §2, repositories/services split, section renderer, revalidation tags, paginated catalogue API, demo flags, pgTAP for all new RLS.
3. **5b – Auth & accounts:** Supabase Auth (email), guest→customer cart merge, profiles/addresses, admin bootstrap script (service role, local/prod separate).
4. **6 – Admin dashboard:** products, variants/inventory, images/media library, collections, home/pages/banners/journal, settings, audit viewer; acceptance test §6 must pass here.
5. **7 – Orders & payments:** orders, Razorpay (test mode), webhooks, Resend emails, coupons.
6. **8/9 – QA, security review, performance/SEO (sitemap/robots from DB), production readiness; prototype cleanup + rename to “RICHCO Website” last, with backup and your approval.**

## 8. Decisions needed
- Product ↔ collection: allow many-to-many (recommended) vs one collection per product.
- Journal body format: Markdown (recommended) vs rich-text editor.
- Staff role scope (see §4).
- Whether to keep `is_active` as a deprecated column during transition (recommended: drop after migration + code update in same stage).

---
## Status after Stage 5a (implemented, local)
Done: staff role + optimistic locking; product status/featured/new/compare-at/SEO/demo flags; many-to-many collections (+ categories via `kind`); attributes; media library;
pages (JSON sections) + staff-only drafts table + atomic publish; journal (Markdown, extensible `body_format`); banners; navigation; footer/contact/brand settings with
role-aware editing and DB validation; atomic `admin_save_product`, validated publish, demo archive; audit triggers; DB-driven storefront renderer (V23 markup preserved);
tagged cache + immediate revalidation; draft-mode preview; DB-driven sitemap/robots; admin REST API (see ADMIN_API.md); seed split into `supabase/seed/01_catalogue.sql` and `02_content.sql` (idempotent, `is_demo`).
Not yet (by stage plan): Admin UI (Stage 6), login/accounts UI (5b), server-side pagination in the shop UI (API supports it), rich-text editor, media usage tracking/cleanup of replaced files, scheduled publishing.