# RICHCO authentication & accounts (Stage 5b)

**Identity:** Supabase Auth (email + password). Browser sessions are HTTP cookies managed by `@supabase/ssr` (refreshed by `src/proxy.ts`; access token 1h, rotating refresh tokens).
Guests are Supabase *anonymous* users created lazily on the first cart/wishlist write. No secret or service-role key ever reaches the browser.

| Flow | Endpoint | Notes |
|---|---|---|
| Register | `POST /api/auth/register` | policy: 10+ chars, upper+lower+digit (also enforced by Supabase). Same reply for new/existing email. Email confirmation required. |
| Verify email | `GET /auth/confirm?token_hash&type=signup` | link comes from `supabase/templates/confirmation.html`; token exchanged server-side, single use |
| Login | `POST /api/auth/login` | generic error for unknown email / wrong password; `403 email_not_confirmed` only after a correct password |
| Logout | `POST /api/auth/logout` | revokes the server-side session (replayed cookies stop working) |
| Forgot / reset | `POST /api/auth/forgot-password`, link -> `/auth/confirm?type=recovery`, `POST /api/auth/reset-password` | same reply always; link single use; other sessions are signed out after a reset |
| Profile | `GET/PUT /api/account/profile` | |
| Addresses | `GET/POST /api/account/addresses`, `PUT/DELETE /api/account/addresses/:id` | max 10, one default (DB trigger), ownership by RLS (other customers' ids return 404) |
| Pages | `/account` (sign-in/register panel or dashboard), `/account/orders` (protected, 307 gate in proxy + page), `/account/reset-password` | V23 design classes reused |

All auth/account writes: JSON + same-origin check; auth endpoints are rate-limited per IP (`AUTH_RATE_LIMIT_PER_MIN`, in-memory per instance — use a shared store such as Upstash/Redis before multi-instance production).

## Guest -> customer migration
On login or email confirmation the server reads the guest id from the **verified** anonymous session cookie (never from the request body) and writes a short-lived,
HMAC-signed `rc_guest_pending` cookie (`GUEST_MERGE_SECRET`, server-only) before authenticating. It then calls `merge_guest_into_user(guest, user)` (service role only; one
transaction with advisory locks): quantities for duplicate variants are summed and capped at available stock (max 99), unpublished/inactive/sold-out items are dropped,
wishlist items are de-duplicated, guest rows are removed, then the guest user is deleted. Prices are never stored in the cart, so they are always current.
If the merge fails the user still signs in; the pending cookie causes a retry on the next `/api/cart` load. Replays/concurrent logins are no-ops.

## Roles
Customer / Staff / Admin are rows in `user_roles` only. There is no API or RLS policy that writes them from a client; assignment is server-controlled
(`node scripts/create-user.mjs <email> admin|staff` (hidden password prompt) using the service role, local only). Metadata (`user_metadata`/`app_metadata`) is never consulted for permissions.
Stage 5a CMS permissions/RLS are unchanged.

## Local email
Local Supabase sends mail to Mailpit (http://127.0.0.1:55324). Production will use Resend SMTP (credentials later) with the same templates.