-- Phase 4: Enforce max 6 banners in hero.banners at the Postgres validation level.
-- Fully backward-compatible with existing single-image hero sections.

create or replace function public.valid_sections(s jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select s is null or (jsonb_typeof(s) = 'array' and not exists (
    select 1 from jsonb_array_elements(s) e
    where jsonb_typeof(e) <> 'object'
       or coalesce(e ->> 'type', '') not in ('hero','benefits','product_rail','limited_edition','collection_tiles','editorial_promo','closing',
          'page_hero','feature_split','card_grid','process','size_table','fit_notes','contact_form','account_panel',
          'about_hero','about_intro','about_feature','about_banner','article_list','title_block')
       or (e ? 'banners' and (jsonb_typeof(e -> 'banners') <> 'array' or jsonb_array_length(e -> 'banners') > 6))
       or char_length(e::text) > 20000));
$$;
