-- Payment-safe order superseding: never cancel/release an existing pending_payment order
-- when an associated payment row already has status 'authorized' or 'captured'.
-- Rollback: supabase/rollback/20261203100000_payment_safe_order_superseding.down.sql

CREATE OR REPLACE FUNCTION public.create_order_from_cart(
  p_user uuid, p_address jsonb, p_idem text, p_email text, p_note text, p_payment_method text DEFAULT 'online'
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_o public.orders; r record; q jsonb; v_avail integer; v_total integer; v_after integer;
  v_policy jsonb; v_item_snap jsonb; v_init_status public.order_status;
begin
  if p_payment_method not in ('online', 'cod') then raise exception 'invalid_payment_method' using errcode = '22023'; end if;
  if not exists (select 1 from auth.users where id = p_user and not is_anonymous) then raise exception 'not_a_customer' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 7));
  if p_idem is not null then
    select * into v_o from public.orders where user_id = p_user and idempotency_key = p_idem;
    if found then return jsonb_build_object('order_id', v_o.id, 'order_number', v_o.order_number, 'total_paise', v_o.total_paise, 'status', v_o.status, 'payment_method', v_o.payment_method, 'replayed', true); end if;
  end if;

  for r in
    select id
    from public.orders
    where user_id = p_user
      and status = 'pending_payment'
      and payment_status in ('unpaid', 'failed')
    order by id
    for update
  loop
    if exists (
      select 1
      from public.payments
      where order_id = r.id
        and status in ('authorized', 'captured')
    ) then
      raise exception 'payment_in_progress'
        using errcode = '22023',
              detail = 'a payment exists for this order; complete or resolve it before starting a new checkout';
    end if;
    perform public._release_order(r.id, 'superseded by a new checkout', null);
  end loop;

  q := public.cart_quote(p_user);
  if jsonb_array_length(q -> 'issues') > 0 then
    raise exception 'cart_invalid:%', (q -> 'issues')::text using errcode = 'P0001';
  end if;
  if p_payment_method = 'cod' and not coalesce((q ->> 'cod_eligible')::boolean, false) then
    raise exception 'payment_method_ineligible:cod' using errcode = 'P0001';
  end if;
  if p_payment_method = 'online' and not coalesce((q ->> 'online_eligible')::boolean, false) then
    raise exception 'payment_method_ineligible:online' using errcode = 'P0001';
  end if;

  select jsonb_build_object(
    'captured_at', now(),
    'payment_method', p_payment_method,
    'shipping_paise', (q ->> 'shipping_paise')::integer,
    'shipping_free_threshold_paise', (select value from public.settings where key = 'shipping.free_threshold_paise'),
    'shipping_flat_fee_paise', (select value from public.settings where key = 'shipping.flat_fee_paise'),
    'shipping_delivery_estimate', (select value from public.settings where key = 'shipping.delivery_estimate'),
    'returns_enabled', (select value from public.settings where key = 'returns.enabled'),
    'returns_window_days', (select value from public.settings where key = 'returns.window_days'),
    'returns_conditions', (select value from public.settings where key = 'returns.conditions'),
    'exchanges_enabled', (select value from public.settings where key = 'exchanges.enabled'),
    'exchanges_window_days', (select value from public.settings where key = 'exchanges.window_days'),
    'exchanges_conditions', (select value from public.settings where key = 'exchanges.conditions'),
    'cancellation_window_hours', (select value from public.settings where key = 'orders.cancellation_window_hours')
  ) into v_policy;

  v_total := (q ->> 'total_paise')::integer;
  v_init_status := case when p_payment_method = 'cod' then 'placed'::public.order_status else 'pending_payment'::public.order_status end;

  insert into public.orders (user_id, email, status, payment_status, payment_method, amount_paid_paise, subtotal_paise, shipping_paise, tax_included_paise, total_paise, shipping_address, idempotency_key, customer_note, policy_snapshot)
  values (p_user, p_email, v_init_status, 'unpaid', p_payment_method, 0, (q ->> 'subtotal_paise')::integer, (q ->> 'shipping_paise')::integer, (q ->> 'tax_included_paise')::integer, v_total, p_address, p_idem, p_note, v_policy)
  returning * into v_o;

  for r in
    select c.variant_id, c.quantity, v.sku, v.size_label, p.id as pid, p.name, p.color,
           coalesce(v.price_override_paise, p.price_paise) as unit,
           (select pi.storage_path from public.product_images pi where pi.product_id = p.id order by pi.is_card desc, pi.position limit 1) as img
    from public.cart_items c join public.product_variants v on v.id = c.variant_id
    join public.products p on p.id = v.product_id where c.user_id = p_user order by c.variant_id
  loop
    select quantity - reserved into v_avail from public.inventory where variant_id = r.variant_id for update;
    if v_avail < r.quantity then raise exception 'cart_invalid:insufficient_stock %', r.sku using errcode = 'P0001'; end if;

    if p_payment_method = 'cod' then
      update public.inventory set quantity = quantity - r.quantity where variant_id = r.variant_id returning quantity into v_after;
      insert into public.inventory_adjustments (variant_id, delta, quantity_after, reason, actor_id)
        values (r.variant_id, -r.quantity, v_after, 'cod order ' || v_o.order_number, p_user);
    else
      update public.inventory set reserved = reserved + r.quantity where variant_id = r.variant_id;
    end if;

    select elem into v_item_snap from jsonb_array_elements(q -> 'items') elem where (elem ->> 'variant_id')::uuid = r.variant_id limit 1;
    insert into public.order_items (order_id, variant_id, product_id, product_name, size_label, sku, color, image_path, unit_price_paise, quantity, policy_snapshot)
      values (v_o.id, r.variant_id, r.pid, r.name, r.size_label, r.sku, r.color, r.img, r.unit, r.quantity, v_item_snap);
  end loop;

  if p_payment_method = 'cod' then
    insert into public.payments (order_id, provider, provider_order_id, status, amount_paise, currency, method, signature_verified)
      values (v_o.id, 'cod', null, 'created', v_total, 'INR', 'cod', false);
    delete from public.cart_items where user_id = p_user and variant_id in (select variant_id from public.order_items where order_id = v_o.id);
    perform public._history(v_o.id, null, 'placed', 'COD order placed (payment due on delivery)', p_user);
  else
    perform public._history(v_o.id, null, 'pending_payment', 'Order placed, awaiting payment', p_user);
  end if;

  return jsonb_build_object('order_id', v_o.id, 'order_number', v_o.order_number, 'total_paise', v_o.total_paise, 'status', v_o.status, 'payment_method', v_o.payment_method, 'replayed', false);
end $function$;

REVOKE ALL ON FUNCTION public.create_order_from_cart(uuid, jsonb, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_order_from_cart(uuid, jsonb, text, text, text, text) TO service_role;
