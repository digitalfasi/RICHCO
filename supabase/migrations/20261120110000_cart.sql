-- Server-backed cart. Works for signed-in users and Supabase anonymous (guest) sessions: both have auth.uid().
-- Rollback: supabase/rollback/20261120110000_cart.down.sql
create table public.cart_items (
  user_id uuid not null references auth.users (id) on delete cascade,
  variant_id uuid not null references public.product_variants (id) on delete cascade,
  quantity integer not null check (quantity between 1 and 99),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, variant_id)
);
create index cart_items_variant_idx on public.cart_items (variant_id);
create trigger trg_cart_items_upd before update on public.cart_items for each row execute function public.set_updated_at();

alter table public.cart_items enable row level security;
revoke all on public.cart_items from anon, authenticated;
grant select, delete on public.cart_items to authenticated;      -- writes go through set_cart_item()
create policy cart_own_r on public.cart_items for select to authenticated using (user_id = (select auth.uid()));
create policy cart_own_d on public.cart_items for delete to authenticated using (user_id = (select auth.uid()));

-- Sets (or adds to) a cart line after validating the variant is active and stock is sufficient.
-- p_qty = 0 with p_add = false removes the line. Returns the resulting quantity.
create function public.set_cart_item(p_variant uuid, p_qty integer, p_add boolean default false) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_current integer := 0;
  v_target integer;
  v_available integer;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if p_qty is null or p_qty < 0 or p_qty > 99 then raise exception 'invalid_quantity'; end if;

  select quantity into v_current from public.cart_items where user_id = v_uid and variant_id = p_variant;
  v_current := coalesce(v_current, 0);
  v_target := case when p_add then v_current + p_qty else p_qty end;

  if v_target <= 0 then
    delete from public.cart_items where user_id = v_uid and variant_id = p_variant;
    return 0;
  end if;
  if v_target > 99 then raise exception 'invalid_quantity'; end if;

  select i.quantity - i.reserved into v_available
  from public.product_variants v
  join public.products p on p.id = v.product_id and p.is_active
  join public.inventory i on i.variant_id = v.id
  where v.id = p_variant and v.is_active;
  if not found then raise exception 'variant_unavailable'; end if;
  if v_available < v_target then raise exception 'insufficient_stock:%', greatest(v_available, 0); end if;

  insert into public.cart_items (user_id, variant_id, quantity) values (v_uid, p_variant, v_target)
  on conflict (user_id, variant_id) do update set quantity = excluded.quantity;
  return v_target;
end $$;
revoke execute on function public.set_cart_item(uuid, integer, boolean) from public, anon;
grant execute on function public.set_cart_item(uuid, integer, boolean) to authenticated;
