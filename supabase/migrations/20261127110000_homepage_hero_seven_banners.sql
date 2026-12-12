-- Update valid_sections to support the agreed maximum of 7 homepage hero banners.
-- Rollback: supabase/rollback/20261127110000_homepage_hero_seven_banners.down.sql

create or replace function public.valid_sections(s jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select s is null or (jsonb_typeof(s) = 'array' and not exists (
    select 1 from jsonb_array_elements(s) e
    where jsonb_typeof(e) <> 'object'
       or coalesce(e ->> 'type', '') not in ('hero','benefits','product_rail','limited_edition','collection_tiles','editorial_promo','closing',
          'page_hero','feature_split','card_grid','process','size_table','fit_notes','contact_form','account_panel',
          'about_hero','about_intro','about_feature','about_banner','article_list','title_block')
       or (e ? 'banners' and (jsonb_typeof(e -> 'banners') <> 'array' or jsonb_array_length(e -> 'banners') > 7))
       or char_length(e::text) > 20000));
$$;
