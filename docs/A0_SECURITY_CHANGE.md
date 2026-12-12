# A0 — Admin-only refunds and paid-order cancellation (security change)

Date: 2026-11-23. Scope: narrowly this change; the Admin redesign (dashboard, orders desk, refund-request workflow, etc.) is **not** part of it.

## Rules now enforced
| Action | Admin | Staff | Customer |
|---|---|---|---|
| Cancel an **unpaid** order (never paid, no captured/authorised payment) | ✔ | ✔ | own order |
| Cancel a **paid** order (refund + restock) | ✔ | ✘ 403 `admin_only` | only via the existing policy-window self-service (window unset ⇒ refused) |
| Issue any refund (full / partial) | ✔ | ✘ 403 | ✘ |
| Prepare / ship / deliver | ✔ | ✔ | ✘ |

## Where it is enforced (three layers)
1. **API:** `POST /api/admin/orders/:id/refund` uses the Admin-only guard; `…/cancel` checks `role === admin` for any order that is not unpaid. The Admin UI hides these buttons from Staff and explains why.
2. **SQL functions** (migration `20261123120000_a0_admin_only_money_actions.sql`, rollback in `supabase/rollback/`):
   * `reserve_refund` and `record_refund`: a non-NULL acting user must be an Admin (or the order's owner, used by the customer self-service path) — otherwise `admin_required` (42501). NULL actor (webhooks, system) unchanged.
   * `cancel_unpaid_order`: acting user must be staff/admin or the order's owner (`forbidden`); and it refuses (`payment_in_progress`, 22023) if **any payment row is authorised or captured**, even if the order row has not caught up. Failed attempts do not block.
   * New helpers `is_admin_user(uuid)` / `is_staff_user(uuid)`, executable by `service_role` only.
3. **Privileges/RLS:** all money/stock functions remain executable by `service_role` only; API roles (`anon`, `authenticated`) have SELECT-only table privileges on orders, payments, refunds and order history, so a staff session cannot write them over PostgREST.

## Verification
* pgTAP `08_a0_admin_only_money.test.sql` (35 tests): helper correctness, function and table privileges, staff/other-customer refusals, admin/owner/system success, captured/authorised/failed payment cases, history actor, audit log.
* API `a0-permissions.test.ts` (11 tests): staff 403 on paid cancel and every refund variant (nothing reaches the provider), admin still works (partial + cancel + restock, never over-refunds), staff unpaid cancel (history with actor, audit row, stock released, not repeatable), payment-in-progress 409, stale-row bypass attempt refused, direct REST calls with a staff JWT to the functions and tables denied, customers/anonymous refused.
* Existing order/concurrency suites were updated to perform refunds and paid cancellations as Admin.

## Not included (by decision)
No refund-request workflow, no payment-table hiding from Staff, no dashboard/terminology changes, no live-checkout block (all later phases).
