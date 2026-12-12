-- Rollback: 20261130100000_commerce_policies_and_cod
-- Note: Postgres cannot remove 'placed' and 'confirmed' from public.order_status via ALTER TYPE DROP VALUE;
-- those enum labels remain harmlessly in pg_enum unless the enum type is recreated.

BEGIN;

-- Guard against data loss: abort rollback if any genuine post-migration data exists
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.orders
    WHERE payment_method = 'cod'
       OR status::text IN ('placed', 'confirmed')
       OR policy_snapshot IS NOT NULL
       OR return_exchange_status IS NOT NULL
       OR return_exchange_note IS NOT NULL
       OR return_exchange_updated_at IS NOT NULL
       OR return_exchange_updated_by IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Rollback aborted: orders contain post-migration COD, policy_snapshot, or return/exchange data.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.order_items
    WHERE policy_snapshot IS NOT NULL
       OR restocked = true
       OR return_exchange_status IS NOT NULL
       OR return_exchange_note IS NOT NULL
       OR return_exchange_updated_at IS NOT NULL
       OR return_exchange_updated_by IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Rollback aborted: order_items contain post-migration policy_snapshot, restocked, or return/exchange data.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.payments
    WHERE provider = 'cod'
       OR provider_order_id IS NULL
       OR collected_by IS NOT NULL
       OR collected_at IS NOT NULL
       OR collected_amount_paise IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Rollback aborted: payments contain post-migration COD or collection data.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.products
    WHERE payment_policy IS NOT NULL
       OR return_exchange_policy IS NOT NULL
       OR shipping_policy IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Rollback aborted: products contain post-migration payment/return/shipping policy overrides.';
  END IF;

  -- Allow historical backfill (status = 'processed' AND processed_at = created_at); abort only on genuine post-migration refund events
  IF EXISTS (
    SELECT 1 FROM public.refunds
    WHERE order_item_id IS NOT NULL
       OR provider_refund_id LIKE 'cod_refund_%'
       OR (status = 'processed' AND processed_at IS DISTINCT FROM created_at)
       OR (status <> 'processed' AND processed_at IS NOT NULL)
  ) THEN
    RAISE EXCEPTION 'Rollback aborted: refunds contain post-migration item-level, COD, or processed_at event data.';
  END IF;
END $$;

DROP FUNCTION IF EXISTS public.record_cod_refund(uuid, integer, text, uuid, boolean, uuid);
DROP FUNCTION IF EXISTS public.record_webhook_refund(uuid, text, integer, text, text, boolean);
DROP FUNCTION IF EXISTS public.request_return_exchange(uuid, uuid, text, uuid, text);
DROP FUNCTION IF EXISTS public.update_return_exchange_status(uuid, uuid, text, uuid, text);
DROP FUNCTION IF EXISTS public.cancel_cod_order(uuid, uuid, text);
DROP FUNCTION IF EXISTS public.record_cod_collection(uuid, uuid, integer, text);
DROP FUNCTION IF EXISTS public.create_order_from_cart(uuid, jsonb, text, text, text, text);
DROP FUNCTION IF EXISTS public.reserve_refund(uuid, integer, text, uuid, uuid);
DROP FUNCTION IF EXISTS public.record_refund(uuid, text, integer, text, text, uuid, boolean, uuid, uuid);

-- Restore original 5-argument create_order_from_cart
CREATE OR REPLACE FUNCTION public.create_order_from_cart(p_user uuid, p_address jsonb, p_idem text, p_email text, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_o public.orders; r record; q jsonb; v_avail integer; v_total integer;
begin
  if not exists (select 1 from auth.users where id = p_user and not is_anonymous) then raise exception 'not_a_customer' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 7));
  if p_idem is not null then
    select * into v_o from public.orders where user_id = p_user and idempotency_key = p_idem;
    if found then return jsonb_build_object('order_id', v_o.id, 'order_number', v_o.order_number, 'total_paise', v_o.total_paise, 'status', v_o.status, 'replayed', true); end if;
  end if;
  for r in select id from public.orders where user_id = p_user and status = 'pending_payment' and payment_status in ('unpaid', 'failed') loop
    perform public._release_order(r.id, 'superseded by a new checkout', null);
  end loop;

  q := public.cart_quote(p_user);
  if jsonb_array_length(q -> 'issues') > 0 then
    raise exception 'cart_invalid:%', (q -> 'issues')::text using errcode = 'P0001';
  end if;
  v_total := (q ->> 'total_paise')::integer;
  insert into public.orders (user_id, email, subtotal_paise, shipping_paise, tax_included_paise, total_paise, shipping_address, idempotency_key, customer_note)
  values (p_user, p_email, (q ->> 'subtotal_paise')::integer, (q ->> 'shipping_paise')::integer, (q ->> 'tax_included_paise')::integer, v_total, p_address, p_idem, p_note)
  returning * into v_o;

  for r in
    select c.variant_id, c.quantity, v.sku, v.size_label, p.id as pid, p.name, p.color, coalesce(v.price_override_paise, p.price_paise) as unit,
           (select pi.storage_path from public.product_images pi where pi.product_id = p.id order by pi.is_card desc, pi.position limit 1) as img
    from public.cart_items c join public.product_variants v on v.id = c.variant_id
    join public.products p on p.id = v.product_id where c.user_id = p_user order by c.variant_id
  loop
    select quantity - reserved into v_avail from public.inventory where variant_id = r.variant_id for update;
    if v_avail < r.quantity then raise exception 'cart_invalid:insufficient_stock %', r.sku using errcode = 'P0001'; end if;
    update public.inventory set reserved = reserved + r.quantity where variant_id = r.variant_id;
    insert into public.order_items (order_id, variant_id, product_id, product_name, size_label, sku, color, image_path, unit_price_paise, quantity)
      values (v_o.id, r.variant_id, r.pid, r.name, r.size_label, r.sku, r.color, r.img, r.unit, r.quantity);
  end loop;
  perform public._history(v_o.id, null, 'pending_payment', 'Order placed, awaiting payment', p_user);
  return jsonb_build_object('order_id', v_o.id, 'order_number', v_o.order_number, 'total_paise', v_o.total_paise, 'status', v_o.status, 'replayed', false);
end $function$;

-- Restore original cart_quote
CREATE OR REPLACE FUNCTION public.cart_quote(p_user uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_sub integer := 0; v_items jsonb := '[]'; v_issues jsonb := '[]'; r record; v_cart integer; v_ok integer := 0; v_rate integer; v_total integer; v_ship integer;
begin
  select count(*) into v_cart from public.cart_items where user_id = p_user;
  for r in
    select c.variant_id, c.quantity, v.sku, v.size_label, p.name, coalesce(v.price_override_paise, p.price_paise) as unit, (i.quantity - i.reserved) as avail
    from public.cart_items c join public.product_variants v on v.id = c.variant_id and v.is_active
    join public.products p on p.id = v.product_id and p.status = 'published' join public.inventory i on i.variant_id = v.id
    where c.user_id = p_user order by c.variant_id
  loop
    v_ok := v_ok + 1; v_sub := v_sub + r.unit * r.quantity;
    v_items := v_items || jsonb_build_object('variant_id', r.variant_id, 'name', r.name, 'size', r.size_label, 'sku', r.sku, 'quantity', r.quantity, 'unit_price_paise', r.unit);
    if r.avail < r.quantity then v_issues := v_issues || jsonb_build_object('sku', r.sku, 'issue', 'insufficient_stock', 'available', greatest(r.avail, 0)); end if;
  end loop;
  if v_cart = 0 then v_issues := v_issues || jsonb_build_object('issue', 'cart_empty'); end if;
  if v_cart > v_ok then v_issues := v_issues || jsonb_build_object('issue', 'unavailable_items', 'count', v_cart - v_ok); end if;
  v_ship := public.compute_shipping(v_sub); v_total := v_sub + v_ship;
  v_rate := public._setting_int('tax.gst_rate_percent');
  return jsonb_build_object('items', v_items, 'subtotal_paise', v_sub, 'shipping_paise', v_ship, 'total_paise', v_total,
    'tax_included_paise', case when v_rate is not null and (select value from public.settings where key = 'tax.prices_include_tax') = 'true'::jsonb then v_total - round(v_total * 100.0 / (100 + v_rate))::integer else 0 end,
    'issues', v_issues);
end $function$;

-- Restore original mark_order_paid
CREATE OR REPLACE FUNCTION public.mark_order_paid(p_provider_order text, p_provider_payment text, p_amount integer, p_method text, p_sig_verified boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_pay public.payments; o public.orders; i record; v_after integer;
begin
  select * into v_pay from public.payments where provider_order_id = p_provider_order;
  if not found then return jsonb_build_object('result', 'unknown_order'); end if;
  select * into o from public.orders where id = v_pay.order_id for update;
  if p_amount is distinct from o.total_paise then raise exception 'amount_mismatch' using errcode = '22023'; end if;
  if o.payment_status in ('paid', 'refunded', 'partially_refunded') then
    update public.payments set provider_payment_id = coalesce(provider_payment_id, p_provider_payment), signature_verified = signature_verified or p_sig_verified where id = v_pay.id;
    return jsonb_build_object('result', 'already_paid', 'order_id', o.id);
  end if;
  update public.payments set status = 'captured', provider_payment_id = coalesce(p_provider_payment, provider_payment_id), method = coalesce(p_method, method),
    signature_verified = signature_verified or p_sig_verified, error_code = null, error_description = null where id = v_pay.id;
  if o.status = 'pending_payment' then
    for i in select variant_id, quantity from public.order_items where order_id = o.id order by variant_id loop
      update public.inventory set quantity = quantity - i.quantity, reserved = greatest(reserved - i.quantity, 0) where variant_id = i.variant_id returning quantity into v_after;
      insert into public.inventory_adjustments (variant_id, delta, quantity_after, reason) values (i.variant_id, -i.quantity, v_after, 'order ' || o.order_number);
    end loop;
    update public.orders set status = 'paid', payment_status = 'paid', paid_at = now(), version = o.version where id = o.id;
    delete from public.cart_items where user_id = o.user_id and variant_id in (select variant_id from public.order_items where order_id = o.id);
    perform public._history(o.id, 'pending_payment', 'paid', 'Payment captured', null);
    return jsonb_build_object('result', 'paid', 'order_id', o.id);
  end if;
  update public.orders set payment_status = 'paid', paid_at = now(), refund_required = true, version = o.version where id = o.id;
  perform public._history(o.id, o.status, o.status, 'Payment received after the order was cancelled — refund required', null);
  return jsonb_build_object('result', 'paid_after_cancel', 'order_id', o.id);
end $function$;

-- Restore original update_order_status
CREATE OR REPLACE FUNCTION public.update_order_status(p_order uuid, p_to order_status, p_actor uuid, p_note text, p_carrier text, p_tracking text, p_version integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if p_version is not null and p_version <> o.version then raise exception 'stale_version' using errcode = '40001'; end if;
  if o.payment_status <> 'paid' or not (
       (o.status = 'paid' and p_to in ('processing', 'shipped')) or (o.status = 'processing' and p_to = 'shipped') or (o.status = 'shipped' and p_to = 'delivered'))
  then raise exception 'invalid_transition:% -> %', o.status, p_to using errcode = '22023'; end if;
  update public.orders set status = p_to, version = o.version,
    shipped_at = case when p_to = 'shipped' then now() else shipped_at end, delivered_at = case when p_to = 'delivered' then now() else delivered_at end,
    tracking_carrier = coalesce(nullif(p_carrier, ''), tracking_carrier), tracking_number = coalesce(nullif(p_tracking, ''), tracking_number)
  where id = p_order;
  perform public._history(p_order, o.status, p_to, p_note, p_actor);
  return jsonb_build_object('order_id', p_order, 'status', p_to);
end $function$;

-- Restore original admin_save_product
CREATE OR REPLACE FUNCTION public.admin_save_product(p jsonb, p_expected_version integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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

  if p ? 'collection_ids' then
    delete from public.product_collections where product_id = v_id
      and collection_id <> all (array(select jsonb_array_elements_text(p -> 'collection_ids')::uuid));
    insert into public.product_collections (product_id, collection_id, position)
      select v_id, c::uuid, (o - 1)::integer from jsonb_array_elements_text(p -> 'collection_ids') with ordinality as t(c, o)
      on conflict (product_id, collection_id) do update set position = excluded.position;
  end if;

  if p ? 'attributes' then
    delete from public.product_attributes where product_id = v_id
      and key <> all (array(select a ->> 'key' from jsonb_array_elements(p -> 'attributes') a));
    insert into public.product_attributes (product_id, key, value, position)
      select v_id, a ->> 'key', a ->> 'value', (o - 1)::integer from jsonb_array_elements(p -> 'attributes') with ordinality as t(a, o)
      on conflict (product_id, key) do update set value = excluded.value, position = excluded.position;
  end if;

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
          update public.inventory set quantity = v_qty where variant_id = v_vid;
          insert into public.inventory_adjustments (variant_id, delta, quantity_after, reason, actor_id)
            values (v_vid, v_qty - v_cur, v_qty, 'admin product save', (select auth.uid()));
        end if;
      end if;
    end loop;
  end if;

  select version into v_ver from public.products where id = v_id;
  return jsonb_build_object('id', v_id, 'version', v_ver);
end $function$;

-- Restore original admin_dashboard_overview
CREATE OR REPLACE FUNCTION public.admin_dashboard_overview(p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  v_to date := coalesce(p_to, (now() at time zone 'Asia/Kolkata')::date);
  v_from date := coalesce(p_from, v_to - 29);
  v_start timestamptz := (v_from::timestamp at time zone 'Asia/Kolkata');
  v_end timestamptz := ((v_to + 1)::timestamp at time zone 'Asia/Kolkata');
  v_collected bigint := 0;
  v_refunded bigint := 0;
  v_paid_orders bigint := 0;
  v_aov_sum bigint := 0;
  v_aov_count bigint := 0;
begin
  if not public.is_staff() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_from > v_to then
    v_from := v_to;
    v_start := (v_from::timestamp at time zone 'Asia/Kolkata');
  end if;

  select coalesce(sum(total_paise), 0), count(*)
    into v_collected, v_paid_orders
    from public.orders
    where paid_at >= v_start and paid_at < v_end;

  select coalesce(sum(amount_paise), 0)
    into v_refunded
    from public.refunds
    where status = 'processed' and created_at >= v_start and created_at < v_end;

  select coalesce(sum(total_paise), 0), count(*)
    into v_aov_sum, v_aov_count
    from public.orders
    where created_at >= v_start and created_at < v_end and paid_at is not null;

  return jsonb_build_object(
    'period', jsonb_build_object('from', v_from, 'to', v_to),
    'orders', jsonb_build_object(
      'new_orders', (select count(*) from public.orders where created_at >= v_start and created_at < v_end),
      'awaiting_payment', (select count(*) from public.orders where status = 'pending_payment'),
      'awaiting_prep', (select count(*) from public.orders where status = 'paid'),
      'being_prepared', (select count(*) from public.orders where status = 'processing'),
      'shipped', (select count(*) from public.orders where status = 'shipped'),
      'refund_required', (select count(*) from public.orders where refund_required = true),
      'paid_orders', v_paid_orders,
      'collected_paise', v_collected,
      'refunded_paise', v_refunded,
      'net_sales_paise', v_collected - v_refunded,
      'aov_paise', case when v_aov_count > 0 then round(v_aov_sum::numeric / v_aov_count)::bigint else 0 end,
      'aov_count', v_aov_count
    ),
    'products', (select jsonb_build_object(
      'published', count(*) filter (where status = 'published'),
      'draft', count(*) filter (where status = 'draft'),
      'archived', count(*) filter (where status = 'archived'),
      'demo', count(*) filter (where is_demo and status <> 'archived')
    ) from public.products),
    'inventory', (select jsonb_build_object(
      'low_stock_count', (
        select count(*)
        from public.inventory i
        join public.product_variants v on v.id = i.variant_id
        join public.products p on p.id = v.product_id
        where p.status = 'published' and v.is_active
          and (i.quantity - i.reserved) > 0
          and (i.quantity - i.reserved) <= i.low_stock_threshold
      ),
      'out_of_stock_count', (
        select count(*)
        from public.inventory i
        join public.product_variants v on v.id = i.variant_id
        join public.products p on p.id = v.product_id
        where p.status = 'published' and v.is_active
          and (i.quantity - i.reserved) <= 0
      ),
      'alerts', (
        select coalesce(jsonb_agg(x), '[]'::jsonb) from (
          select p.id as product_id, p.name, p.slug, v.sku, v.size_label, (i.quantity - i.reserved) as available, i.low_stock_threshold
          from public.inventory i
          join public.product_variants v on v.id = i.variant_id
          join public.products p on p.id = v.product_id
          where p.status = 'published' and v.is_active
            and (i.quantity - i.reserved) <= i.low_stock_threshold
          order by (i.quantity - i.reserved) asc, p.name asc
          limit 10
        ) x
      )
    )),
    'trend', (
      select coalesce(jsonb_agg(t order by t.day), '[]'::jsonb) from (
        with days as (
          select generate_series(v_from, v_to, interval '1 day')::date as day
        ),
        paid_by_day as (
          select (paid_at at time zone 'Asia/Kolkata')::date as day,
                 coalesce(sum(total_paise), 0) as collected_paise,
                 count(*) as paid_orders
          from public.orders
          where paid_at >= v_start and paid_at < v_end
          group by 1
        ),
        ref_by_day as (
          select (created_at at time zone 'Asia/Kolkata')::date as day,
                 coalesce(sum(amount_paise), 0) as refunded_paise
          from public.refunds
          where status = 'processed' and created_at >= v_start and created_at < v_end
          group by 1
        )
        select d.day,
               coalesce(p.paid_orders, 0) as paid_orders,
               coalesce(p.collected_paise, 0) - coalesce(r.refunded_paise, 0) as net_sales_paise
        from days d
        left join paid_by_day p on p.day = d.day
        left join ref_by_day r on r.day = d.day
      ) t
    )
  );
end;
$function$;

-- Restore Admin-only A0-hardened reserve_refund and record_refund (never restore an insecure customer-bypass definition)
CREATE OR REPLACE FUNCTION public.reserve_refund(p_order uuid, p_amount integer, p_reason text, p_actor uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare o public.orders; v_pay public.payments; v_used integer; v_id uuid := gen_random_uuid();
begin
  if p_actor is null or not public.is_admin_user(p_actor) then
    raise exception 'admin_required' using errcode = '42501', detail = 'only a verified Admin may reserve or process a refund';
  end if;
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
end $function$;

CREATE OR REPLACE FUNCTION public.record_refund(p_order uuid, p_provider_refund text, p_amount integer, p_status text, p_reason text, p_actor uuid, p_restock boolean, p_placeholder uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare o public.orders; v_pay public.payments; v_refunded integer; i record; v_after integer; v_new public.order_payment_status; v_restocked boolean := false;
begin
  if p_actor is null or not public.is_admin_user(p_actor) then
    raise exception 'admin_required' using errcode = '42501', detail = 'only a verified Admin may process a refund';
  end if;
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
end $function$;

-- Restore original function grants (service_role only; explicitly revoke PUBLIC, anon, authenticated)
REVOKE ALL ON FUNCTION public.reserve_refund(uuid, integer, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_refund(uuid, integer, text, uuid) TO service_role;
REVOKE ALL ON FUNCTION public.record_refund(uuid, text, integer, text, text, uuid, boolean, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_refund(uuid, text, integer, text, text, uuid, boolean, uuid) TO service_role;
REVOKE ALL ON FUNCTION public.create_order_from_cart(uuid, jsonb, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_order_from_cart(uuid, jsonb, text, text, text) TO service_role;
REVOKE ALL ON FUNCTION public.cart_quote(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cart_quote(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.mark_order_paid(text, text, integer, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_order_paid(text, text, integer, text, boolean) TO service_role;
REVOKE ALL ON FUNCTION public.update_order_status(uuid, order_status, uuid, text, text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_order_status(uuid, order_status, uuid, text, text, text, integer) TO service_role;

-- Safe to restore NOT NULL: top guard already aborted if any NULL provider_order_id exists
ALTER TABLE public.payments ALTER COLUMN provider_order_id SET NOT NULL;

ALTER TABLE public.refunds
  DROP COLUMN IF EXISTS processed_at,
  DROP COLUMN IF EXISTS order_item_id;

ALTER TABLE public.payments
  DROP COLUMN IF EXISTS collected_amount_paise,
  DROP COLUMN IF EXISTS collected_at,
  DROP COLUMN IF EXISTS collected_by;

ALTER TABLE public.order_items
  DROP COLUMN IF EXISTS return_exchange_updated_by,
  DROP COLUMN IF EXISTS return_exchange_updated_at,
  DROP COLUMN IF EXISTS return_exchange_note,
  DROP COLUMN IF EXISTS return_exchange_status,
  DROP COLUMN IF EXISTS restocked,
  DROP COLUMN IF EXISTS policy_snapshot;

ALTER TABLE public.orders
  DROP COLUMN IF EXISTS return_exchange_updated_by,
  DROP COLUMN IF EXISTS return_exchange_updated_at,
  DROP COLUMN IF EXISTS return_exchange_note,
  DROP COLUMN IF EXISTS return_exchange_status,
  DROP COLUMN IF EXISTS policy_snapshot,
  DROP COLUMN IF EXISTS amount_paid_paise,
  DROP COLUMN IF EXISTS payment_method;

ALTER TABLE public.products
  DROP COLUMN IF EXISTS shipping_policy,
  DROP COLUMN IF EXISTS return_exchange_policy,
  DROP COLUMN IF EXISTS payment_policy;

-- Preserve all rows in public.settings during rollback:
-- Because the forward migration uses ON CONFLICT (key) DO NOTHING without per-row insertion tracking,
-- deleting keys by name/value could remove pre-existing settings with matching defaults.
-- Retaining these rows is harmless (unused keys are ignored by prior application code, and re-applying is idempotent).

COMMIT;
