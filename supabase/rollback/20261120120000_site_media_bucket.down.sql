-- Rollback for 20261120120000_site_media_bucket.sql (deletes stored brand/editorial media; local/dev only)
drop policy if exists "site media admin insert" on storage.objects;
drop policy if exists "site media admin update" on storage.objects;
drop policy if exists "site media admin delete" on storage.objects;
delete from storage.objects where bucket_id = 'site-media';
delete from storage.buckets where id = 'site-media';