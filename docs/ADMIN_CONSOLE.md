# RICHCO Admin console (Stage 6)

URL: `/admin` (separate root layout; the storefront header/cart/V23 CSS are not loaded). Sign in at `/admin/login` with a **Staff** or **Admin** account
(create locally: `node scripts/create-user.mjs you@example.com admin`, password typed at a hidden prompt). Customers are redirected away; every page is gated in the proxy AND the server layout, every API call
re-checks the role, and Postgres RLS/functions enforce it again.

| Module | Staff | Admin | What it does |
|---|---|---|---|
| Dashboard | ✔ | ✔ (+audit feed) | counts, low stock, demo-data notice |
| Products | ✔ | ✔ | list/search/filter; editor: details, collections (many-to-many), attributes, images (picker/upload, order, main/hover/hero), sizes+SKU+price override+stock, SEO; publish/unpublish/archive/delete draft; optimistic locking |
| Inventory | ✔ | ✔ | per-size stock, adjustments with reason (logged), low-stock thresholds |
| Collections | ✔ | ✔ | create/edit/publish/archive/delete (empty+unpublished only) |
| Homepage | ✔ | ✔ | edits `home` page sections (desktop & mobile layouts separately): hero, benefits, product showcases, feature banners, collection tiles, promos, closing; banners/announcements (scheduled); draft -> preview -> publish |
| Pages | ✔ | ✔ | About, Shipping, Returns, Contact, Size Guide, Craft, Account, any new page; same draft/publish editor |
| Journal | ✔ | ✔ | Markdown editor with sanitised live preview, cover/card images, SEO, draft/publish |
| Navigation | ✔ | ✔ | header, mobile and footer (columns) links |
| Media Library | ✔ | ✔ | upload (JPEG/PNG/WebP, type by signature, size caps, safe names), preview, usage report, delete if unused (brand files protected) |
| Settings | text/contact/footer/SEO/product notes | all (shipping, GST, returns…) + demo-data archive | typed validation in the DB; unset values are never shown to customers |
| Users & Roles | — | ✔ | list users, change role (self-demotion and last-admin blocked), audited |
| Audit Log | — | ✔ | filter by table/action, before/after JSON |

Saving content refreshes the storefront immediately (`revalidateTag("cms", {expire:0})`). Replacing demo data needs no code changes: edit or create items, then archive demo items
(Settings → Demo data, Admin only). API reference: `docs/ADMIN_API.md`.

## Managing the homepage hero titles
**RICHCO is the permanent store brand** (header, footer, Admin, account pages, emails). It is not editable here and is never affected by hero titles. The hero title is a *headline* (currently "NEW COLLECTION"), not a brand name.

1. Admin → **Homepage**. Two sections hold the headlines: **Hero banner (desktop)** (desktop and tablet) and **Hero banner (mobile)**.
2. Open a section and edit **Title**. A live counter shows `n / 40 characters`; the field stops at 40, and an empty title is refused with a clear message when you save.
3. **Different titles:** edit each section separately. **Same title:** in *Hero banner (desktop)* tick **Use the same title for mobile**.
   * If the mobile title already has different text, you are asked to confirm before it is replaced; **Cancel** leaves it untouched.
   * While ticked, typing in the desktop title mirrors into the mobile title. Unticking stops mirroring and leaves the mobile title as it is. The tick box is a convenience only (it is not saved).
4. **Save draft** keeps your edit private to staff; **Preview draft ↗** shows the real storefront with the draft; **Publish changes** makes it live (storefront refreshes immediately; worst case within about a minute).
5. Only the title changes. Hero images, **Alt** text, kicker, buttons/links, product names, collection names, URLs and SEO fields are separate fields and are never changed automatically. If you change the headline's meaning, review the mobile hero **Alt** text (image description) yourself.
6. Permissions: Admin and Staff can edit and publish the homepage; customers and anonymous visitors cannot (checked by the API and database).
7. Keep titles short: the V23 hero layout is designed for one or two words. Very long unbroken text is tested not to overflow at 1440, 820 and 390 px, but short titles look best.

Fresh local databases get "NEW COLLECTION" from `supabase/seed/02_content.sql`. `scripts/apply-hero-defaults.sql` is a one-off, idempotent update for an existing local database (it only replaces the old dummy names and the one alt text that contained a dummy name).

