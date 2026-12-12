-- RLS, grants and storage policies. Default-deny: all privileges revoked first, then granted minimally.
-- Rollback: supabase/rollback/20261120100100_rls_and_storage.down.sql

do $$ declare t text; begin
  for t in select unnest(array['profiles','user_roles','addresses','settings','collections','products','product_images',
    'product_variants','inventory','inventory_adjustments','wishlist_items','audit_logs']) loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
revoke all on public.variant_availability from anon, authenticated;
revoke execute on function public.adjust_inventory(uuid, integer, text) from public, anon;
revoke execute on function public.audit_row_change(), public.handle_new_user(), public.settings_stamp(), public.set_updated_at() from public, anon, authenticated;
grant execute on function public.adjust_inventory(uuid, integer, text) to authenticated;   -- is_admin() enforced inside
grant execute on function public.is_admin() to anon, authenticated;

-- public catalogue (read) ------------------------------------------------
grant select on public.collections, public.products, public.product_images, public.product_variants, public.settings to anon, authenticated;
grant select on public.variant_availability to anon, authenticated;
create policy collections_read on public.collections for select using (is_active or public.is_admin());
create policy products_read on public.products for select using (is_active or public.is_admin());
create policy images_read on public.product_images for select
  using (exists (select 1 from public.products p where p.id = product_id and p.is_active) or public.is_admin());
create policy variants_read on public.product_variants for select
  using ((is_active and exists (select 1 from public.products p where p.id = product_id and p.is_active)) or public.is_admin());
create policy settings_read on public.settings for select using (is_public or public.is_admin());

-- admin catalogue writes -------------------------------------------------
grant insert, update, delete on public.collections, public.products, public.product_images, public.product_variants to authenticated;
create policy collections_admin_w on public.collections for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy products_admin_w on public.products for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy images_admin_w on public.product_images for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy variants_admin_w on public.product_variants for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- settings: only value/is_public/status editable by admins; no insert/delete from clients
grant update (value, status, is_public, description) on public.settings to authenticated;
create policy settings_admin_u on public.settings for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- inventory: admins only (customers use variant_availability) ----------------
grant select, insert, update, delete on public.inventory to authenticated;
create policy inventory_admin on public.inventory for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on public.inventory_adjustments to authenticated;
create policy adjustments_admin_r on public.inventory_adjustments for select to authenticated using (public.is_admin());

-- accounts ---------------------------------------------------------------
grant select on public.profiles to authenticated;
grant update (full_name, phone, marketing_opt_in) on public.profiles to authenticated;
create policy profiles_own_r on public.profiles for select to authenticated using (id = (select auth.uid()) or public.is_admin());
create policy profiles_own_u on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

grant select on public.user_roles to authenticated;   -- writes: service role only
create policy roles_read on public.user_roles for select to authenticated using (user_id = (select auth.uid()) or public.is_admin());

grant select, insert, update, delete on public.addresses to authenticated;
create policy addresses_own on public.addresses for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy addresses_admin_r on public.addresses for select to authenticated using (public.is_admin());

grant select, insert, delete on public.wishlist_items to authenticated;
create policy wishlist_own on public.wishlist_items for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select on public.audit_logs to authenticated;
create policy audit_admin_r on public.audit_logs for select to authenticated using (public.is_admin());

-- storage: public-read product images, admin-only write -----------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
create policy "product images admin write" on storage.objects for insert to authenticated
  with check (bucket_id = 'product-images' and public.is_admin());
create policy "product images admin update" on storage.objects for update to authenticated
  using (bucket_id = 'product-images' and public.is_admin()) with check (bucket_id = 'product-images' and public.is_admin());
create policy "product images admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'product-images' and public.is_admin());
