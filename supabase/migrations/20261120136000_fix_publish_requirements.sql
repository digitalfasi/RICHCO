-- Fix: text[] || 'literal' is parsed as an array literal; use array_append.
create or replace function public.admin_set_product_status(p_id uuid, p_status public.content_status, p_expected_version integer) returns jsonb
language plpgsql set search_path = '' as $$
declare r public.products; v_problems text[] := '{}';
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into r from public.products where id = p_id;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if p_status = 'published' then
    if r.price_paise <= 0 then v_problems := array_append(v_problems, 'price'); end if;
    if not exists (select 1 from public.product_images where product_id = p_id) then v_problems := array_append(v_problems, 'images'); end if;
    if not exists (select 1 from public.product_variants where product_id = p_id and is_active) then v_problems := array_append(v_problems, 'variants'); end if;
    if not exists (select 1 from public.product_collections where product_id = p_id) then v_problems := array_append(v_problems, 'collections'); end if;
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

