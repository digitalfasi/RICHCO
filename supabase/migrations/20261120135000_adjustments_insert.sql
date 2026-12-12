-- admin_save_product (SECURITY INVOKER) records stock changes it makes; staff may insert adjustment rows attributed to themselves.
-- Rollback: supabase/rollback/20261120135000_adjustments_insert.down.sql
grant insert on public.inventory_adjustments to authenticated;
create policy adjustments_staff_i on public.inventory_adjustments for insert to authenticated
  with check (public.is_staff() and actor_id = (select auth.uid()));