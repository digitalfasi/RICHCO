-- Stage 5b: customer addresses (default handling, limit) + atomic guest->customer cart/wishlist merge.
-- Rollback: supabase/rollback/20261120140000_accounts_and_guest_merge.down.sql

-- ---------- addresses: at most one default, first address is default, max 10 per customer ----------
create function public.address_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if (select count(*) from public.addresses where user_id = new.user_id) >= 10 then
      raise exception 'address_limit' using errcode = '22023';
    end if;
    if not exists (select 1 from public.addresses where user_id = new.user_id) then new.is_default := true; end if;
  end if;
  if new.is_default then
    update public.addresses set is_default = false where user_id = new.user_id and id <> new.id and is_default;
  end if;
  return new;
end $$;
create trigger trg_addresses_guard before insert or update of is_default on public.addresses for each row execute function public.address_guard();

create function public.address_promote_default() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.is_default then
    update public.addresses set is_default = true
    where id = (select id from public.addresses where user_id = old.user_id order by created_at limit 1);
  end if;
  return old;
end $$;
revoke execute on function public.address_promote_default() from public, anon, authenticated;
create trigger trg_addresses_promote after delete on public.addresses for each row execute function public.address_promote_default();
revoke execute on function public.address_guard() from public, anon, authenticated;

-- ---------- guest -> customer merge (service role only; the caller derives p_guest from a verified server session) ----------
create function public.merge_guest_into_user(p_guest uuid, p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r record; v_avail integer; v_cur integer; v_target integer;
  n_merged integer := 0; n_capped integer := 0; n_dropped integer := 0; n_wish integer := 0;
begin
  if p_guest = p_user then return jsonb_build_object('skipped', 'same_user'); end if;
  if not exists (select 1 from auth.users where id = p_guest and is_anonymous) then raise exception 'not_a_guest' using errcode = '22023'; end if;
  if not exists (select 1 from auth.users where id = p_user and not is_anonymous) then raise exception 'not_a_customer' using errcode = '22023'; end if;

  -- serialise concurrent/retried merges (always guest lock first, then customer lock)
  perform pg_advisory_xact_lock(hashtextextended(p_guest::text, 0));
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 1));

  for r in select variant_id, quantity from public.cart_items where user_id = p_guest order by variant_id loop
    select i.quantity - i.reserved into v_avail
    from public.product_variants v
    join public.products p on p.id = v.product_id and p.status = 'published'
    join public.inventory i on i.variant_id = v.id
    where v.id = r.variant_id and v.is_active;
    if not found or v_avail <= 0 then n_dropped := n_dropped + 1; continue; end if;   -- unpublished / inactive / sold out
    select quantity into v_cur from public.cart_items where user_id = p_user and variant_id = r.variant_id;
    v_cur := coalesce(v_cur, 0);
    v_target := least(v_cur + r.quantity, v_avail, 99);                                -- never oversell
    if v_target < v_cur + r.quantity then n_capped := n_capped + 1; end if;
    if v_target > v_cur then
      insert into public.cart_items (user_id, variant_id, quantity) values (p_user, r.variant_id, v_target)
      on conflict (user_id, variant_id) do update set quantity = excluded.quantity;
      n_merged := n_merged + 1;
    end if;
  end loop;
  delete from public.cart_items where user_id = p_guest;

  insert into public.wishlist_items (user_id, product_id)
    select p_user, w.product_id from public.wishlist_items w
    join public.products p on p.id = w.product_id and p.status = 'published' where w.user_id = p_guest
  on conflict do nothing;
  get diagnostics n_wish = row_count;
  delete from public.wishlist_items where user_id = p_guest;

  return jsonb_build_object('merged', n_merged, 'capped', n_capped, 'dropped', n_dropped, 'wishlist_added', n_wish);
end $$;
revoke execute on function public.merge_guest_into_user(uuid, uuid) from public, anon, authenticated;
grant execute on function public.merge_guest_into_user(uuid, uuid) to service_role;