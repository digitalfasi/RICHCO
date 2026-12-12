# RICHCO Admin REST API (Stage 5a)

Auth: `Authorization: Bearer <Supabase access token>` **or** a browser session cookie. Roles: **admin** (everything) and **staff**
(products, images/media, collections, inventory, content, settings flagged `staff_editable`). Staff can NOT manage roles/admin
accounts/security, change shipping, GST, returns and other restricted settings, archive demo data, or read the audit log.
Every call is authorised server-side (`requireStaff`) and again by Postgres RLS. Cookie-authenticated writes also require JSON + same-origin (CSRF).
Errors: `401 unauthenticated`, `403 forbidden`, `404 not_found`, `409 stale_version | duplicate | reference_violation`, `422 invalid_request | publish_requirements | invalid_setting | constraint_violation`.
Every successful write purges the storefront cache immediately (`revalidateTag("cms", {expire:0})`).

| Method & path | Who | Purpose |
|---|---|---|
| `GET /api/admin/products?page&pageSize&q&status` | staff | list incl. drafts/archived |
| `POST /api/admin/products` | staff | create (always `draft`). Body: product fields + optional `collection_ids[]`, `attributes[]`, `images[]` (array order = gallery order; `is_hero/is_hover/is_card`), `variants[]` (`size_label`, `sku`, `price_override_paise`, `is_active`, `quantity`) |
| `GET/PUT /api/admin/products/:id` | staff | read / full update; PUT body carries `version` (optimistic lock; stale => 409). One SQL transaction. |
| `POST /api/admin/products/:id/status` | staff | `{status: draft|published|archived, version}`; publishing validates price, image, active variant, collection |
| `POST /api/admin/inventory` | staff | `{variantId, delta, reason}` atomic, logged |
| `GET/POST /api/admin/content/{pages|articles|banners|navigation|collections}` | staff | list / create |
| `PUT /api/admin/content/:kind/:id` | staff | banners/navigation/collections: patch (+`version`). pages/articles: saves into the **draft revision** `{version, draft:{...}}` |
| `POST /api/admin/content/:kind/:id/publish` | staff | pages/articles: draft -> live atomically (`{version}`) |
| `POST /api/admin/content/:kind/:id/status` | staff | publish / unpublish / archive |
| `DELETE /api/admin/content/{banners|navigation}/:id` | staff | hard delete (other kinds: archive) |
| `GET/PUT /api/admin/settings` | staff (restricted keys: admin) | `{key, value}`; typed validation in the DB (`*_paise` int, `*_percent` 0-100, `*_days` int, booleans, text) |
| `POST /api/admin/media` (multipart `bucket`,`file`,`alt`) | staff | image upload: JPEG/PNG/WebP by file signature, 5 MB (products) / 10 MB (site), server-generated name, recorded in `media_assets`; returns `ref` |
| `POST /api/admin/demo-archive` | admin | archive every `is_demo` row (products, articles, banners, collections) |
| `GET /api/preview?path=/x` , `GET /api/preview/exit` | staff session | Next draft mode: unpublished drafts visible to that browser only |

Public: `GET /api/products?collection&gender&q&page&pageSize` (published only, DB-side filtering/pagination), `/sitemap.xml` and `robots.txt` (DB-driven).
Page `sections` (JSON) are validated by `src/lib/cms/sections.ts` (zod) and again by a DB CHECK (`valid_sections`) so direct REST writes cannot store unknown section types.
Markdown (journal) is rendered with `react-markdown`: raw HTML is skipped, images/iframes/scripts disallowed, only http(s)/mailto/relative links allowed.
## Order money actions (A0, 2026-11-23)
| Route | Who | Notes |
|---|---|---|
| `POST /api/admin/orders/:id/status` | staff, admin | processing / shipped / delivered |
| `POST /api/admin/orders/:id/cancel` | **unpaid order: staff or admin; paid order: admin only** | Unpaid = never paid and no captured/authorised payment (re-verified inside SQL; otherwise 409 `payment_in_progress`). Staff on a paid order: **403 `admin_only`** |
| `POST /api/admin/orders/:id/refund` | **admin only** | Staff: 403 |
The SQL functions `reserve_refund` and `record_refund` also refuse a non-Admin acting user (`admin_required`, 42501), and `cancel_unpaid_order` refuses a non-staff, non-owner actor. All of them remain executable by `service_role` only. See `A0_SECURITY_CHANGE.md`.
