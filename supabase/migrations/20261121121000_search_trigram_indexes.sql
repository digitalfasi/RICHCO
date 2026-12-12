-- Admin searches use ILIKE '%term%' which cannot use btree indexes. Trigram GIN indexes keep them fast as orders/products grow.
-- Rollback: supabase/rollback/20261121121000_search_trigram_indexes.down.sql
create extension if not exists pg_trgm with schema extensions;
create index if not exists orders_email_trgm_idx on public.orders using gin (email extensions.gin_trgm_ops);
create index if not exists orders_number_trgm_idx on public.orders using gin (order_number extensions.gin_trgm_ops);
create index if not exists products_name_trgm_idx on public.products using gin (name extensions.gin_trgm_ops);
create index if not exists product_variants_sku_trgm_idx on public.product_variants using gin (sku extensions.gin_trgm_ops);