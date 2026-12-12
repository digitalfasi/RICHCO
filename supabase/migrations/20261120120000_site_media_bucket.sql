-- Public-read bucket for brand + editorial media (product images live in 'product-images'). Admin-only writes.
-- Rollback: supabase/rollback/20261120120000_site_media_bucket.down.sql
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site-media', 'site-media', true, 10485760, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
create policy "site media admin insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'site-media' and public.is_admin());
create policy "site media admin update" on storage.objects for update to authenticated
  using (bucket_id = 'site-media' and public.is_admin()) with check (bucket_id = 'site-media' and public.is_admin());
create policy "site media admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'site-media' and public.is_admin());