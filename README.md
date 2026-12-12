# RICHCO

Next.js 16 (App Router, strict TypeScript) + Supabase (local Docker stack) premium leather footwear store.
The approved V23 HTML prototype is kept untouched in `prototype/` as the visual reference.

## Local setup (Docker Desktop + Node 24)
1. `npm install`
2. Create `.env.local` from `.env.example` (values from `npm run db:status`; local keys only).
3. `npm run db:start` - local Supabase (API :55321, DB :55322, Studio :55323, Mail :55324).
4. `npm run media:upload` - uploads `public/images` to local Storage (buckets product-images, site-media); then `npm run db:dev-stock` - DEV ONLY: gives every variant 10 units (the real catalogue has no stock data).
5. `npm run dev` - http://localhost:3000 (health: /api/health). Or `npm run docker:up` for the containerised app.

## Structure
- `src/app` routes + REST API (`/api/cart`, `/api/cart/items`, `/api/wishlist`, `/api/products`, `/api/health`)
- `src/server` data access (catalogue, cart); `src/lib` pure helpers (format, assets, policy, scope)
- `src/components` UI; `src/styles/richco.css` = V23 CSS (one dead-rule fix, see comment in file)
- `public/images/{products,brand,editorial}` images extracted from the prototype
- `supabase/migrations` schema + RLS; `supabase/rollback` down scripts (local only); `supabase/tests/database` pgTAP

## CMS + roles
All storefront content comes from Postgres (see `docs/CMS_ARCHITECTURE.md`, `docs/ADMIN_API.md`). Local test users: `node scripts/create-user.mjs <email> admin` (the password is typed at a hidden prompt, never an argument) (roles: admin | staff | customer; refuses non-local). Seeds live in `supabase/seed/` (demo data, idempotent, local `db reset` only).

Admin console (products, content, media, settings, users): `docs/ADMIN_CONSOLE.md` — open `/admin/login`.
Orders, Razorpay (test mode only) and email: `docs/ORDERS_PAYMENTS.md`.
Accounts, verification, password reset and guest-cart migration: `docs/AUTH.md`. Local verification emails appear in Mailpit (http://127.0.0.1:55324).

## Business rules
Shipping, free-shipping threshold, GST and returns live in the `settings` table (null = not decided; no policy copy is shown).

## Commands
`typecheck`, `lint`, `build`, `test` (unit), `db:test` (pgTAP), `test:api` and `test:e2e` (need the app running, e.g. `npm run start`),
`test:visual` (V23 vs app pixel diff), `db:reset` (local only; refuses otherwise), `db:types`.

## Rules
Never commit `.env*` (except `.env.example`). Production Supabase is not linked; migrations reach it only after review and approval.
Optional LAN lock-down of the DB ports: `scripts/firewall-local-supabase.ps1` (admin, not run automatically).