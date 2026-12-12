-- Stage 5a / C: atomic CMS operations. All are SECURITY INVOKER: RLS still applies, plus an explicit staff check.
-- Rollback: supabase/rollback/20261120132000_cms_functions.down.sql

-- ---------- section validation at DB level (blocks bypass via direct PostgREST writes) ----------
create function public.valid_sections(s jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select s is null or (jsonb_typeof(s) = 'array' and not exists (
    select 1 from jsonb_array_elements(s) e
    where jsonb_typeof(e) <> 'object'
       or coalesce(e ->> 'type', '') not in ('hero','benefits','product_rail','limited_edition','collection_tiles','editorial_promo','closing',
          'page_hero','feature_split','card_grid','process','size_table','fit_notes','contact_form','account_panel',
          'about_hero','about_intro','about_feature','about_banner','article_list','title_block')
       or char_length(e::text) > 20000));
$$;
alter table public.pages add constraint pages_sections_valid check (public.valid_sections(sections) and public.valid_sections(draft -> 'sections'));

-- ---------- save product (create or update) in ONE transaction ----------
-- p: product fields + optional collection_ids[], attributes[], images[], variants[]; arrays present => replace that set.
create function public.admin_save_product(p jsonb, p_expected_version integer default null) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_ver integer;
  e jsonb; v_i integer; v_vid uuid; v_qty integer; v_cur integer;
  v_paths text[];
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;

  if v_id is null then
    insert into public.products (slug, name, gender, style, color, badge, description, material, occasion, price_paise,
      compare_at_price_paise, is_featured, is_new_arrival, featured_rank, seo_title, seo_description, sort_order)
    values (p ->> 'slug', p ->> 'name', (p ->> 'gender')::public.gender_t, p ->> 'style', p ->> 'color', p ->> 'badge',
      p ->> 'description', p ->> 'material', p ->> 'occasion', (p ->> 'price_paise')::integer,
      nullif(p ->> 'compare_at_price_paise', '')::integer, coalesce((p ->> 'is_featured')::boolean, false),
      coalesce((p ->> 'is_new_arrival')::boolean, false), nullif(p ->> 'featured_rank', '')::integer,
      p ->> 'seo_title', p ->> 'seo_description', coalesce((p ->> 'sort_order')::integer, 0))
    returning id into v_id;
  else
    if p_expected_version is null then raise exception 'version_required'; end if;
    update public.products set slug = p ->> 'slug', name = p ->> 'name', gender = (p ->> 'gender')::public.gender_t,
      style = p ->> 'style', color = p ->> 'color', badge = p ->> 'badge', description = p ->> 'description',
      material = p ->> 'material', occasion = p ->> 'occasion', price_paise = (p ->> 'price_paise')::integer,
      compare_at_price_paise = nullif(p ->> 'compare_at_price_paise', '')::integer,
      is_featured = coalesce((p ->> 'is_featured')::boolean, false), is_new_arrival = coalesce((p ->> 'is_new_arrival')::boolean, false),
      featured_rank = nullif(p ->> 'featured_rank', '')::integer, seo_title = p ->> 'seo_title', seo_description = p ->> 'seo_description',
      sort_order = coalesce((p ->> 'sort_order')::integer, sort_order),
      version = p_expected_version
    where id = v_id;
    if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  end if;

  -- collections
  if p ? 'collection_ids' then
    delete from public.product_collections where product_id = v_id
      and collection_id <> all (array(select jsonb_array_elements_text(p -> 'collection_ids')::uuid));
    insert into public.product_collections (product_id, collection_id, position)
      select v_id, c::uuid, (o - 1)::integer from jsonb_array_elements_text(p -> 'collection_ids') with ordinality as t(c, o)
      on conflict (product_id, collection_id) do update set position = excluded.position;
  end if;

  -- attributes
  if p ? 'attributes' then
    delete from public.product_attributes where product_id = v_id
      and key <> all (array(select a ->> 'key' from jsonb_array_elements(p -> 'attributes') a));
    insert into public.product_attributes (product_id, key, value, position)
      select v_id, a ->> 'key', a ->> 'value', (o - 1)::integer from jsonb_array_elements(p -> 'attributes') with ordinality as t(a, o)
      on conflict (product_id, key) do update set value = excluded.value, position = excluded.position;
  end if;

  -- images (array order = gallery order; flags choose hero/hover/card)
  if p ? 'images' then
    v_paths := array(select i ->> 'storage_path' from jsonb_array_elements(p -> 'images') i);
    delete from public.product_images where product_id = v_id and storage_path <> all (v_paths);
    update public.product_images set is_hero = false, is_hover = false, is_card = false where product_id = v_id;
    for e, v_i in select i, (o - 1)::integer + 1 from jsonb_array_elements(p -> 'images') with ordinality as t(i, o) loop
      insert into public.media_assets (bucket, path, alt_text, created_by)
        values ('product-images', e ->> 'storage_path', e ->> 'alt_text', (select auth.uid())) on conflict (bucket, path) do nothing;
      insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
        values (v_id, e ->> 'storage_path', e ->> 'alt_text', v_i, coalesce((e ->> 'is_hero')::boolean, false),
          coalesce((e ->> 'is_hover')::boolean, false), coalesce((e ->> 'is_card')::boolean, false),
          (select id from public.media_assets where bucket = 'product-images' and path = e ->> 'storage_path'))
      on conflict (product_id, storage_path) do update set position = excluded.position, alt_text = excluded.alt_text,
        is_hero = excluded.is_hero, is_hover = excluded.is_hover, is_card = excluded.is_card;
    end loop;
  end if;

  -- variants (+ inventory). Omitted variants are deactivated, never deleted (carts/orders may reference them).
  if p ? 'variants' then
    update public.product_variants set is_active = false where product_id = v_id
      and size_label <> all (array(select x ->> 'size_label' from jsonb_array_elements(p -> 'variants') x));
    for e in select x from jsonb_array_elements(p -> 'variants') x loop
      insert into public.product_variants (product_id, sku, size_label, price_override_paise, is_active)
        values (v_id, e ->> 'sku', e ->> 'size_label', nullif(e ->> 'price_override_paise', '')::integer, coalesce((e ->> 'is_active')::boolean, true))
      on conflict (product_id, size_label) do update set sku = excluded.sku, price_override_paise = excluded.price_override_paise, is_active = excluded.is_active
      returning id into v_vid;
      insert into public.inventory (variant_id) values (v_vid) on conflict do nothing;
      if nullif(e ->> 'quantity', '') is not null then
        v_qty := (e ->> 'quantity')::integer;
        select quantity into v_cur from public.inventory where variant_id = v_vid;
        if v_qty is distinct from v_cur then
          update public.inventory set quantity = v_qty where variant_id = v_vid;   -- CHECKs reject < reserved / negative
          insert into public.inventory_adjustments (variant_id, delta, quantity_after, reason, actor_id)
            values (v_vid, v_qty - v_cur, v_qty, 'admin product save', (select auth.uid()));
        end if;
      end if;
    end loop;
  end if;

  select version into v_ver from public.products where id = v_id;
  return jsonb_build_object('id', v_id, 'version', v_ver);
end $$;

-- ---------- publish / unpublish / archive a product (publishing is validated) ----------
create function public.admin_set_product_status(p_id uuid, p_status public.content_status, p_expected_version integer) returns jsonb
language plpgsql set search_path = '' as $$
declare r public.products; v_problems text[] := '{}';
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into r from public.products where id = p_id;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if p_status = 'published' then
    if r.price_paise <= 0 then v_problems := v_problems || 'price'; end if;
    if not exists (select 1 from public.product_images where product_id = p_id) then v_problems := v_problems || 'images'; end if;
    if not exists (select 1 from public.product_variants where product_id = p_id and is_active) then v_problems := v_problems || 'variants'; end if;
    if not exists (select 1 from public.product_collections where product_id = p_id) then v_problems := v_problems || 'collections'; end if;
    if array_length(v_problems, 1) > 0 then
      raise exception 'publish_requirements: missing %', array_to_string(v_problems, ', ') using errcode = '22023';
    end if;
  end if;
  update public.products set status = p_status,
    published_at = case when p_status = 'published' then coalesce(published_at, now()) else published_at end,
    archived_at = case when p_status = 'archived' then now() else null end,
    version = p_expected_version
  where id = p_id;
  return jsonb_build_object('id', p_id, 'status', p_status, 'version', (select version from public.products where id = p_id));
end $$;

-- ---------- publish a drafted page / article: copy draft -> live atomically ----------
create function public.admin_publish_page(p_id uuid, p_expected_version integer) returns jsonb
language plpgsql set search_path = '' as $$
declare d jsonb;
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  select draft into d from public.pages where id = p_id;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  update public.pages set
    title = coalesce(d ->> 'title', title), seo_title = case when d ? 'seo_title' then d ->> 'seo_title' else seo_title end,
    seo_description = case when d ? 'seo_description' then d ->> 'seo_description' else seo_description end,
    sections = coalesce(d -> 'sections', sections), draft = null, status = 'published',
    published_at = coalesce(published_at, now()), version = p_expected_version
  where id = p_id;
  return jsonb_build_object('id', p_id, 'version', (select version from public.pages where id = p_id));
end $$;

create function public.admin_publish_article(p_id uuid, p_expected_version integer) returns jsonb
language plpgsql set search_path = '' as $$
declare d jsonb;
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  select draft into d from public.journal_articles where id = p_id;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  update public.journal_articles set
    title = coalesce(d ->> 'title', title), excerpt = case when d ? 'excerpt' then d ->> 'excerpt' else excerpt end,
    body_md = coalesce(d ->> 'body_md', body_md), cover_path = case when d ? 'cover_path' then d ->> 'cover_path' else cover_path end,
    cover_alt = case when d ? 'cover_alt' then d ->> 'cover_alt' else cover_alt end, author = case when d ? 'author' then d ->> 'author' else author end,
    kicker = case when d ? 'kicker' then d ->> 'kicker' else kicker end,
    seo_title = case when d ? 'seo_title' then d ->> 'seo_title' else seo_title end,
    seo_description = case when d ? 'seo_description' then d ->> 'seo_description' else seo_description end,
    draft = null, status = 'published', published_at = coalesce(published_at, now()), version = p_expected_version
  where id = p_id;
  return jsonb_build_object('id', p_id, 'version', (select version from public.journal_articles where id = p_id));
end $$;

-- ---------- one-click archive of all demo (prototype) content, admin only ----------
create function public.admin_archive_demo_content() returns jsonb
language plpgsql set search_path = '' as $$
declare a int; b int; c int; d int;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.products set status = 'archived', archived_at = now() where is_demo and status <> 'archived'; get diagnostics a = row_count;
  update public.journal_articles set status = 'archived' where is_demo and status <> 'archived'; get diagnostics b = row_count;
  update public.banners set status = 'archived' where is_demo and status <> 'archived'; get diagnostics c = row_count;
  update public.collections set status = 'archived' where is_demo and status <> 'archived'; get diagnostics d = row_count;
  return jsonb_build_object('products', a, 'articles', b, 'banners', c, 'collections', d);
end $$;

revoke execute on function public.admin_save_product(jsonb, integer), public.admin_set_product_status(uuid, public.content_status, integer),
  public.admin_publish_page(uuid, integer), public.admin_publish_article(uuid, integer), public.admin_archive_demo_content() from public, anon;
grant execute on function public.admin_save_product(jsonb, integer), public.admin_set_product_status(uuid, public.content_status, integer),
  public.admin_publish_page(uuid, integer), public.admin_publish_article(uuid, integer), public.admin_archive_demo_content() to authenticated;
