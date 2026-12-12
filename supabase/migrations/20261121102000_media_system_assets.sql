-- Brand files (site-media/brand/*) are used directly by the site header/footer/cards, not via content rows: report them as in use
-- so the Admin cannot delete them by mistake. Rollback: re-create admin_media_usage from 20261121100000.
create or replace function public.admin_media_usage(p_bucket text, p_path text) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare v_base text := regexp_replace(p_path, '^.*/', '');
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'products', case when p_bucket = 'product-images' then (select count(*) from public.product_images where storage_path = p_path) else 0 end,
    'pages', (select count(*) from public.pages where sections::text like '%' || v_base || '%')
           + (select count(*) from public.content_drafts where kind = 'page' and data::text like '%' || v_base || '%'),
    'articles', (select count(*) from public.journal_articles where cover_path like '%' || v_base || '%' or card_path like '%' || v_base || '%' or body_md like '%' || v_base || '%'),
    'collections', (select count(*) from public.collections where hero_path like '%' || v_base || '%'),
    'site_chrome', case when p_bucket = 'site-media' and p_path like 'brand/%' then 1 else 0 end);
end $$;