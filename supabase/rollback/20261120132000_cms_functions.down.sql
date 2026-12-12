-- Rollback for 20261120132000_cms_functions.sql (local/dev only)
alter table public.pages drop constraint if exists pages_sections_valid;
drop function if exists public.admin_archive_demo_content();
drop function if exists public.admin_publish_article(uuid, integer);
drop function if exists public.admin_publish_page(uuid, integer);
drop function if exists public.admin_set_product_status(uuid, public.content_status, integer);
drop function if exists public.admin_save_product(jsonb, integer);
drop function if exists public.valid_sections(jsonb);