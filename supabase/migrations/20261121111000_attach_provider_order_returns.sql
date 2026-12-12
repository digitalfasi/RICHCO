-- Race fix: two concurrent replays of one checkout may each create a Razorpay order; only the first is stored. Return the STORED id
-- so every caller hands the browser the same (recorded) provider order. Rollback: supabase/rollback/20261121111000_attach_provider_order_returns.down.sql
drop function public.attach_provider_order(uuid, text);
create function public.attach_provider_order(p_order uuid, p_provider_order text) returns text
language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_id text;
begin
  select * into o from public.orders where id = p_order for update;
  insert into public.payments (order_id, provider_order_id, amount_paise) values (p_order, p_provider_order, o.total_paise) on conflict (order_id) do nothing;
  select provider_order_id into v_id from public.payments where order_id = p_order;
  return v_id;
end $$;
revoke execute on function public.attach_provider_order(uuid, text) from public, anon, authenticated;
grant execute on function public.attach_provider_order(uuid, text) to service_role;