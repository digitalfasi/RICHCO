-- Rollback for 20261120100000_core_schema.sql (DESTRUCTIVE: drops all catalogue/account data; local/dev only)
drop view if exists public.variant_availability;
drop function if exists public.adjust_inventory(uuid, integer, text);
drop table if exists public.audit_logs, public.wishlist_items, public.inventory_adjustments, public.inventory,
  public.product_variants, public.product_images, public.products, public.collections, public.settings,
  public.addresses, public.user_roles, public.profiles cascade;
drop trigger if exists on_auth_user_created on auth.users;
drop function if exists public.handle_new_user(), public.is_admin(), public.audit_row_change(), public.settings_stamp(), public.set_updated_at();
drop type if exists public.setting_status, public.app_role, public.gender_t;
