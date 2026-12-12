-- Stage 6: database support for the Admin dashboard (users & roles, stats, media usage). Rollback: supabase/rollback/20261121100000_admin_dashboard_support.down.sql

-- Users & roles: Admin only, enforced in the DB. Roles are never writable by clients directly.
create function public.admin_list_users(p_q text default null, p_limit integer default 25, p_offset integer default 0)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_total integer; v_rows jsonb;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select count(*) into v_total from auth.users u where not u.is_anonymous and (p_q is null or u.email ilike '%' || p_q || '%');
  select coalesce(jsonb_agg(r), '[]') into v_rows from (
    select u.id, u.email, u.created_at, u.last_sign_in_at, u.email_confirmed_at is not null as verified,
           coalesce((select role::text from public.user_roles ur where ur.user_id = u.id order by (ur.role = 'admin') desc limit 1), 'customer') as role,
           (select full_name from public.profiles p where p.id = u.id) as full_name
    from auth.users u where not u.is_anonymous and (p_q is null or u.email ilike '%' || p_q || '%')
    order by u.created_at desc limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0)) r;
  return jsonb_build_object('users', v_rows, 'total', v_total);
end $$;

create function public.admin_set_role(p_user uuid, p_role text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_old text;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_role not in ('admin', 'staff', 'customer') then raise exception 'invalid_role' using errcode = '22023'; end if;
  if not exists (select 1 from auth.users where id = p_user and not is_anonymous) then raise exception 'not_found' using errcode = 'P0002'; end if;
  select coalesce((select role::text from public.user_roles where user_id = p_user order by (role = 'admin') desc limit 1), 'customer') into v_old;
  if p_user = (select auth.uid()) and p_role <> 'admin' then raise exception 'cannot_change_own_role' using errcode = '22023'; end if;
  if v_old = 'admin' and p_role <> 'admin' and (select count(*) from public.user_roles where role = 'admin') <= 1 then
    raise exception 'last_admin' using errcode = '22023';
  end if;
  delete from public.user_roles where user_id = p_user;
  if p_role <> 'customer' then insert into public.user_roles (user_id, role) values (p_user, p_role::public.app_role); end if;
  return jsonb_build_object('id', p_user, 'role', p_role, 'previous', v_old);
end $$;

-- Dashboard numbers (Staff and Admin).
create function public.admin_dashboard_stats() returns jsonb
language plpgsql security invoker set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'products', (select jsonb_build_object('published', count(*) filter (where status = 'published'), 'draft', count(*) filter (where status = 'draft'),
                   'archived', count(*) filter (where status = 'archived'), 'demo', count(*) filter (where is_demo and status <> 'archived')) from public.products),
    'pages', (select jsonb_build_object('published', count(*) filter (where status = 'published'), 'drafts', (select count(*) from public.content_drafts where kind = 'page')) from public.pages),
    'articles', (select jsonb_build_object('published', count(*) filter (where status = 'published'), 'drafts', (select count(*) from public.content_drafts where kind = 'article')) from public.journal_articles),
    'collections', (select count(*) from public.collections where status = 'published'),
    'low_stock', (select coalesce(jsonb_agg(x), '[]') from (
        select p.name, v.sku, v.size_label, i.quantity - i.reserved as available, p.slug
        from public.inventory i join public.product_variants v on v.id = i.variant_id join public.products p on p.id = v.product_id
        where p.status = 'published' and v.is_active and i.quantity - i.reserved <= greatest(i.low_stock_threshold, 2)
        order by i.quantity - i.reserved, p.name limit 10) x),
    'out_of_stock_variants', (select count(*) from public.inventory i join public.product_variants v on v.id = i.variant_id join public.products p on p.id = v.product_id
                              where p.status = 'published' and v.is_active and i.quantity - i.reserved <= 0)
  );
end $$;

-- Where is a media file used? (conservative text search of content that can reference it)
create function public.admin_media_usage(p_bucket text, p_path text) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare v_base text := regexp_replace(p_path, '^.*/', '');
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'products', case when p_bucket = 'product-images' then (select count(*) from public.product_images where storage_path = p_path) else 0 end,
    'pages', (select count(*) from public.pages where sections::text like '%' || v_base || '%')
           + (select count(*) from public.content_drafts where kind = 'page' and data::text like '%' || v_base || '%'),
    'articles', (select count(*) from public.journal_articles where cover_path like '%' || v_base || '%' or card_path like '%' || v_base || '%' or body_md like '%' || v_base || '%'),
    'collections', (select count(*) from public.collections where hero_path like '%' || v_base || '%'));
end $$;

revoke execute on function public.admin_list_users(text, integer, integer), public.admin_set_role(uuid, text), public.admin_dashboard_stats(), public.admin_media_usage(text, text) from public, anon;
grant execute on function public.admin_list_users(text, integer, integer), public.admin_set_role(uuid, text), public.admin_dashboard_stats(), public.admin_media_usage(text, text) to authenticated;