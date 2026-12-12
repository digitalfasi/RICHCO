-- Stage 8 integrity fix: two simultaneous refund requests (e.g. two admins) could both pass the "remaining amount" check and both call the provider.
-- A refund is now RESERVED (row-locked, capacity-checked) BEFORE the provider is called; the placeholder is replaced by the real refund afterwards.
-- Stale placeholders (crash between reserve and provider call) stop counting after 10 minutes and are purged by maintenance.
-- Rollback: supabase/rollback/20261121120000_refund_reservations.down.sql
create function public.reserve_refund(p_order uuid, p_amount integer, p_reason text, p_actor uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_pay public.payments; v_used integer; v_id uuid := gen_random_uuid();
begin
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if o.payment_status not in ('paid', 'partially_refunded') then raise exception 'nothing_to_refund' using errcode = '22023'; end if;
  select * into v_pay from public.payments where order_id = p_order;
  if not found or v_pay.provider_payment_id is null then raise exception 'no_captured_payment' using errcode = '22023'; end if;
  select coalesce(sum(amount_paise), 0) into v_used from public.refunds
    where order_id = p_order and status in ('processed', 'pending') and not (provider_refund_id like 'placeholder\_%' and created_at < now() - interval '10 minutes');
  if p_amount is null then p_amount := o.total_paise - v_used; end if;
  if p_amount <= 0 or p_amount > o.total_paise - v_used then raise exception 'invalid_refund_amount' using errcode = '22023'; end if;
  insert into public.refunds (id, order_id, payment_id, provider_refund_id, amount_paise, status, reason, created_by)
    values (v_id, p_order, v_pay.id, 'placeholder_' || v_id, p_amount, 'pending', p_reason, p_actor);
  return jsonb_build_object('refund_row', v_id, 'amount_paise', p_amount, 'provider_payment_id', v_pay.provider_payment_id, 'order_number', o.order_number);
end $$;

create function public.release_refund(p_row uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.refunds where id = p_row and provider_refund_id like 'placeholder\_%';
$$;

create function public.purge_stale_refund_placeholders() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  delete from public.refunds where provider_refund_id like 'placeholder\_%' and created_at < now() - interval '10 minutes';
  get diagnostics n = row_count; return n;
end $$;

-- record_refund now also consumes (deletes) the caller's placeholder
drop function public.record_refund(uuid, text, integer, text, text, uuid, boolean);
create function public.record_refund(p_order uuid, p_provider_refund text, p_amount integer, p_status text, p_reason text, p_actor uuid, p_restock boolean, p_placeholder uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_pay public.payments; v_refunded integer; i record; v_after integer; v_new public.order_payment_status; v_restocked boolean := false;
begin
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  select * into v_pay from public.payments where order_id = p_order;
  if not found then raise exception 'no_payment' using errcode = '22023'; end if;
  if p_placeholder is not null then delete from public.refunds where id = p_placeholder and provider_refund_id like 'placeholder\_%'; end if;
  insert into public.refunds (order_id, payment_id, provider_refund_id, amount_paise, status, reason, created_by)
    values (p_order, v_pay.id, p_provider_refund, p_amount, p_status, p_reason, p_actor)
  on conflict (provider_refund_id) do update set status = excluded.status;
  select coalesce(sum(amount_paise), 0) into v_refunded from public.refunds where order_id = p_order and status = 'processed';
  if p_status = 'processed' then
    v_new := case when v_refunded >= o.total_paise then 'refunded' else 'partially_refunded' end;
    update public.orders set payment_status = v_new, refund_required = false, version = o.version where id = p_order;
    if v_new = 'refunded' and p_restock and o.status in ('paid', 'processing') then
      for i in select variant_id, quantity from public.order_items where order_id = p_order order by variant_id loop
        update public.inventory set quantity = quantity + i.quantity where variant_id = i.variant_id returning quantity into v_after;
        insert into public.inventory_adjustments (variant_id, delta, quantity_after, reason, actor_id) values (i.variant_id, i.quantity, v_after, 'refund/cancel ' || o.order_number, p_actor);
      end loop;
      update public.orders set status = 'cancelled', cancelled_at = now(), cancel_reason = coalesce(p_reason, 'Cancelled and refunded') where id = p_order;
      perform public._history(p_order, o.status, 'cancelled', coalesce(p_reason, 'Cancelled and refunded'), p_actor);
      v_restocked := true;
    end if;
  end if;
  return jsonb_build_object('order_id', p_order, 'refunded_paise', v_refunded, 'restocked', v_restocked);
end $$;

revoke execute on function public.reserve_refund(uuid, integer, text, uuid), public.release_refund(uuid), public.purge_stale_refund_placeholders(),
  public.record_refund(uuid, text, integer, text, text, uuid, boolean, uuid) from public, anon, authenticated;
grant execute on function public.reserve_refund(uuid, integer, text, uuid), public.release_refund(uuid), public.purge_stale_refund_placeholders(),
  public.record_refund(uuid, text, integer, text, text, uuid, boolean, uuid) to service_role;