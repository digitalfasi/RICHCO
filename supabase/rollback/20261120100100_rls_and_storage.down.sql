-- Rollback for 20261120100100_rls_and_storage.sql (DESTRUCTIVE to storage objects in the bucket; local/dev only)
drop policy if exists "product images admin write" on storage.objects;
drop policy if exists "product images admin update" on storage.objects;
drop policy if exists "product images admin delete" on storage.objects;
delete from storage.objects where bucket_id = 'product-images';
delete from storage.buckets where id = 'product-images';
-- table policies/grants are dropped together with the tables by the core_schema rollback
