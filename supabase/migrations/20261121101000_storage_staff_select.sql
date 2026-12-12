-- Staff must be able to SELECT storage objects for DELETE/UPDATE (and listing) to work under RLS. Public URL reads are unaffected (public buckets).
create policy "media staff select" on storage.objects for select to authenticated
  using (bucket_id in ('product-images', 'site-media') and public.is_staff());
