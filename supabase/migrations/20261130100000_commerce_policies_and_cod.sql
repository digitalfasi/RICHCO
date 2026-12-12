-- Commerce Policies, Payment Architecture (COD + Provider-Independent Online), Shipping, Returns & Exchanges,
-- Item-Level Refunds/Restocking, and Order-Time Policy Snapshots
-- Rollback: supabase/rollback/20261130100000_commerce_policies_and_cod.down.sql

-- 1. Order status enum extensions for COD lifecycle
ALTER TYPE public.order_status ADD VALUE IF NOT EXISTS 'placed';
ALTER TYPE public.order_status ADD VALUE IF NOT EXISTS 'confirmed';

-- 2. Global settings keys (never invent prices, thresholds, estimates, or windows; unset values remain null)
INSERT INTO public.settings (key, value, is_public, status, description, staff_editable) VALUES
  ('payments.cod_enabled', 'true'::jsonb, true, 'confirmed', 'Allow Cash on Delivery (COD) at checkout', false),
  ('payments.online_enabled', 'false'::jsonb, true, 'confirmed', 'Allow Online Payment at checkout (requires configured and verified provider)', false),
  ('payments.online_provider', 'null'::jsonb, false, 'unconfirmed', 'Selected online payment gateway provider', false),
  ('payments.online_provider_ready', 'false'::jsonb, false, 'unconfirmed', 'Online payment provider credentials verified and ready', false),
  ('exchanges.enabled', 'false'::jsonb, true, 'unconfirmed', 'Allow exchanges by default across the store', false),
  ('exchanges.window_days', 'null'::jsonb, true, 'unconfirmed', 'Exchange eligibility period in days', false),
  ('returns.conditions', 'null'::jsonb, true, 'unconfirmed', 'Return conditions, packaging/tags requirements, exclusions, and instructions', false),
  ('exchanges.conditions', 'null'::jsonb, true, 'unconfirmed', 'Exchange conditions, packaging/tags requirements, exclusions, and instructions', false),
  ('shipping.enabled', 'true'::jsonb, true, 'confirmed', 'Allow shipping by default across the store', false),
  ('shipping.delivery_estimate', 'null'::jsonb, true, 'unconfirmed', 'Storefront delivery estimate text (shown only when configured)', false),
  ('shipping.service_areas', 'null'::jsonb, true, 'unconfirmed', 'Supported delivery locations or service areas', false),
  ('shipping.instructions', 'null'::jsonb, true, 'unconfirmed', 'Shipping policy details, instructions, and restrictions', false)
ON CONFLICT (key) DO NOTHING;

-- 3. Product-level policy overrides (NULL = Use store default)
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS payment_policy text CHECK (payment_policy IS NULL OR payment_policy IN ('both', 'cod_only', 'online_only', 'none')),
  ADD COLUMN IF NOT EXISTS return_exchange_policy text CHECK (return_exchange_policy IS NULL OR return_exchange_policy IN ('both', 'returns_only', 'exchanges_only', 'none')),
  ADD COLUMN IF NOT EXISTS shipping_policy text CHECK (shipping_policy IS NULL OR shipping_policy IN ('available', 'unavailable'));

-- 4. Orders, order_items, payments, and refunds extensions
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS payment_method text NOT NULL DEFAULT 'online' CHECK (payment_method IN ('online', 'cod')),
  ADD COLUMN IF NOT EXISTS amount_paid_paise integer NOT NULL DEFAULT 0 CHECK (amount_paid_paise >= 0),
  ADD COLUMN IF NOT EXISTS policy_snapshot jsonb,
  ADD COLUMN IF NOT EXISTS return_exchange_status text CHECK (return_exchange_status IS NULL OR return_exchange_status IN (
    'return_requested', 'return_approved', 'return_rejected', 'return_in_progress', 'returned', 'refund_pending', 'refund_processed',
    'exchange_requested', 'exchange_approved', 'exchange_rejected', 'exchange_in_progress', 'exchange_completed', 'mixed'
  )),
  ADD COLUMN IF NOT EXISTS return_exchange_note text,
  ADD COLUMN IF NOT EXISTS return_exchange_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS return_exchange_updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

UPDATE public.orders
SET amount_paid_paise = total_paise
WHERE payment_status IN ('paid', 'partially_refunded') AND amount_paid_paise = 0;

ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS policy_snapshot jsonb,
  ADD COLUMN IF NOT EXISTS restocked boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS return_exchange_status text CHECK (return_exchange_status IS NULL OR return_exchange_status IN (
    'return_requested', 'return_approved', 'return_rejected', 'return_in_progress', 'returned', 'refund_pending', 'refund_processed',
    'exchange_requested', 'exchange_approved', 'exchange_rejected', 'exchange_in_progress', 'exchange_completed'
  )),
  ADD COLUMN IF NOT EXISTS return_exchange_note text,
  ADD COLUMN IF NOT EXISTS return_exchange_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS return_exchange_updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.payments
  ALTER COLUMN provider_order_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS collected_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS collected_at timestamptz,
  ADD COLUMN IF NOT EXISTS collected_amount_paise integer CHECK (collected_amount_paise IS NULL OR collected_amount_paise >= 0);

ALTER TABLE public.refunds
  ADD COLUMN IF NOT EXISTS order_item_id uuid REFERENCES public.order_items(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS processed_at timestamptz;

UPDATE public.refunds
SET processed_at = created_at
WHERE status = 'processed' AND processed_at IS NULL;

-- 5. Update admin_save_product with explicit row lock + version validation (trg_products_version increments once)
CREATE OR REPLACE FUNCTION public.admin_save_product(p jsonb, p_expected_version integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_ver integer;
  v_cur_ver integer;
  e jsonb; v_i integer; v_vid uuid; v_qty integer; v_cur integer;
  v_paths text[];
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;

  if v_id is null then
    insert into public.products (slug, name, gender, style, color, badge, description, material, occasion, price_paise,
      compare_at_price_paise, is_featured, is_new_arrival, featured_rank, seo_title, seo_description, sort_order,
      payment_policy, return_exchange_policy, shipping_policy)
    values (p ->> 'slug', p ->> 'name', (p ->> 'gender')::public.gender_t, p ->> 'style', p ->> 'color', p ->> 'badge',
      p ->> 'description', p ->> 'material', p ->> 'occasion', (p ->> 'price_paise')::integer,
      nullif(p ->> 'compare_at_price_paise', '')::integer, coalesce((p ->> 'is_featured')::boolean, false),
      coalesce((p ->> 'is_new_arrival')::boolean, false), nullif(p ->> 'featured_rank', '')::integer,
      p ->> 'seo_title', p ->> 'seo_description', coalesce((p ->> 'sort_order')::integer, 0),
      nullif(p ->> 'payment_policy', ''), nullif(p ->> 'return_exchange_policy', ''), nullif(p ->> 'shipping_policy', ''))
    returning id into v_id;
  else
    if p_expected_version is null then raise exception 'version_required' using errcode = '22023'; end if;
    select version into v_cur_ver from public.products where id = v_id for update;
    if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
    if v_cur_ver is distinct from p_expected_version then
      raise exception 'stale_version' using errcode = '40001', detail = 'product was changed by someone else';
    end if;

    update public.products set slug = p ->> 'slug', name = p ->> 'name', gender = (p ->> 'gender')::public.gender_t,
      style = p ->> 'style', color = p ->> 'color', badge = p ->> 'badge', description = p ->> 'description',
      material = p ->> 'material', occasion = p ->> 'occasion', price_paise = (p ->> 'price_paise')::integer,
      compare_at_price_paise = nullif(p ->> 'compare_at_price_paise', '')::integer,
      is_featured = coalesce((p ->> 'is_featured')::boolean, false), is_new_arrival = coalesce((p ->> 'is_new_arrival')::boolean, false),
      featured_rank = nullif(p ->> 'featured_rank', '')::integer, seo_title = p ->> 'seo_title', seo_description = p ->> 'seo_description',
      sort_order = coalesce((p ->> 'sort_order')::integer, sort_order),
      payment_policy = case when p ? 'payment_policy' then nullif(p ->> 'payment_policy', '') else payment_policy end,
      return_exchange_policy = case when p ? 'return_exchange_policy' then nullif(p ->> 'return_exchange_policy', '') else return_exchange_policy end,
      shipping_policy = case when p ? 'shipping_policy' then nullif(p ->> 'shipping_policy', '') else shipping_policy end,
      version = p_expected_version -- trg_products_version (enforce_version) validates and increments version by 1
    where id = v_id;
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

-- 6. Update cart_quote: authoritative global switches + verified online provider readiness + mixed-cart intersection
CREATE OR REPLACE FUNCTION public.cart_quote(p_user uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_sub integer := 0; v_items jsonb := '[]'; v_issues jsonb := '[]'; r record;
  v_cart integer; v_ok integer := 0; v_rate integer; v_total integer; v_ship integer;
  v_global_cod boolean; v_global_online boolean; v_global_ship boolean;
  v_global_ret boolean; v_global_exc boolean;
  v_ret_days integer; v_exc_days integer; v_ret_cond text; v_exc_cond text;
  v_cod_ok boolean; v_online_ok boolean; v_ship_ok boolean := true;
  v_item_cod boolean; v_item_online boolean; v_item_ship boolean;
  v_item_ret boolean; v_item_exc boolean;
begin
  select coalesce((select value = 'true'::jsonb from public.settings where key = 'payments.cod_enabled'), true) into v_global_cod;
  select coalesce((select value = 'true'::jsonb from public.settings where key = 'payments.online_enabled'), false)
     and coalesce(nullif(btrim((select value #>> '{}' from public.settings where key = 'payments.online_provider')), ''), '') <> ''
     and coalesce((select value = 'true'::jsonb from public.settings where key = 'payments.online_provider_ready'), false)
    into v_global_online;
  select coalesce((select value = 'true'::jsonb from public.settings where key = 'shipping.enabled'), true) into v_global_ship;
  select coalesce((select value = 'true'::jsonb from public.settings where key = 'returns.enabled'), true) into v_global_ret;
  select coalesce((select value = 'true'::jsonb from public.settings where key = 'exchanges.enabled'), false) into v_global_exc;
  v_ret_days := public._setting_int('returns.window_days');
  v_exc_days := public._setting_int('exchanges.window_days');
  select nullif(btrim((select value #>> '{}' from public.settings where key = 'returns.conditions')), '') into v_ret_cond;
  select nullif(btrim((select value #>> '{}' from public.settings where key = 'exchanges.conditions')), '') into v_exc_cond;

  v_cod_ok := v_global_cod;
  v_online_ok := v_global_online;

  select count(*) into v_cart from public.cart_items where user_id = p_user;
  for r in
    select c.variant_id, c.quantity, v.sku, v.size_label, p.id as pid, p.name,
           p.payment_policy, p.return_exchange_policy, p.shipping_policy,
           coalesce(v.price_override_paise, p.price_paise) as unit, (i.quantity - i.reserved) as avail
    from public.cart_items c join public.product_variants v on v.id = c.variant_id and v.is_active
    join public.products p on p.id = v.product_id and p.status = 'published' join public.inventory i on i.variant_id = v.id
    where c.user_id = p_user order by c.variant_id
  loop
    v_ok := v_ok + 1; v_sub := v_sub + r.unit * r.quantity;
    v_item_cod := v_global_cod and (case r.payment_policy
      when 'both' then true when 'cod_only' then true when 'online_only' then false when 'none' then false else true end);
    v_item_online := v_global_online and (case r.payment_policy
      when 'both' then true when 'cod_only' then false when 'online_only' then true when 'none' then false else true end);
    v_item_ship := v_global_ship and (case r.shipping_policy
      when 'available' then true when 'unavailable' then false else true end);
    v_item_ret := v_global_ret and (case r.return_exchange_policy
      when 'both' then true when 'returns_only' then true when 'exchanges_only' then false when 'none' then false else true end);
    v_item_exc := v_global_exc and (case r.return_exchange_policy
      when 'both' then true when 'returns_only' then false when 'exchanges_only' then true when 'none' then false else true end);

    if not v_item_cod then v_cod_ok := false; end if;
    if not v_item_online then v_online_ok := false; end if;
    if not v_item_ship then
      v_ship_ok := false;
      v_issues := v_issues || jsonb_build_object('sku', r.sku, 'product_name', r.name, 'issue', 'shipping_unavailable');
    end if;

    v_items := v_items || jsonb_build_object(
      'variant_id', r.variant_id, 'product_id', r.pid, 'name', r.name, 'size', r.size_label, 'sku', r.sku,
      'quantity', r.quantity, 'unit_price_paise', r.unit,
      'cod_eligible', v_item_cod, 'online_eligible', v_item_online, 'shipping_eligible', v_item_ship,
      'returns_eligible', v_item_ret, 'exchanges_eligible', v_item_exc,
      'returns_window_days', case when v_item_ret then v_ret_days else null end,
      'exchanges_window_days', case when v_item_exc then v_exc_days else null end,
      'returns_conditions', case when v_item_ret then v_ret_cond else null end,
      'exchanges_conditions', case when v_item_exc then v_exc_cond else null end
    );
    if r.avail < r.quantity then v_issues := v_issues || jsonb_build_object('sku', r.sku, 'product_name', r.name, 'issue', 'insufficient_stock', 'available', greatest(r.avail, 0)); end if;
  end loop;

  if v_cart = 0 then v_issues := v_issues || jsonb_build_object('issue', 'cart_empty'); end if;
  if v_cart > v_ok then v_issues := v_issues || jsonb_build_object('issue', 'unavailable_items', 'count', v_cart - v_ok); end if;
  if v_ok > 0 and not v_cod_ok and not v_online_ok then
    v_issues := v_issues || jsonb_build_object('issue', 'no_common_payment_method');
  end if;

  v_ship := case when v_ship_ok then public.compute_shipping(v_sub) else 0 end;
  v_total := v_sub + v_ship;
  v_rate := public._setting_int('tax.gst_rate_percent');
  return jsonb_build_object(
    'items', v_items, 'subtotal_paise', v_sub, 'shipping_paise', v_ship, 'total_paise', v_total,
    'tax_included_paise', case when v_rate is not null and (select value from public.settings where key = 'tax.prices_include_tax') = 'true'::jsonb then v_total - round(v_total * 100.0 / (100 + v_rate))::integer else 0 end,
    'cod_eligible', (v_ok > 0 and v_cod_ok), 'online_eligible', (v_ok > 0 and v_online_ok), 'shipping_eligible', (v_ok > 0 and v_ship_ok),
    'issues', v_issues
  );
end $function$;

-- 7. Update create_order_from_cart to support COD, server-side eligibility, and order-time policy snapshots
DROP FUNCTION IF EXISTS public.create_order_from_cart(uuid, jsonb, text, text, text);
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

  for r in select id from public.orders where user_id = p_user and status = 'pending_payment' and payment_status in ('unpaid', 'failed') loop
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

-- 8. Update mark_order_paid to also set amount_paid_paise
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
    update public.orders set status = 'paid', payment_status = 'paid', amount_paid_paise = o.total_paise, paid_at = now(), version = o.version where id = o.id;
    delete from public.cart_items where user_id = o.user_id and variant_id in (select variant_id from public.order_items where order_id = o.id);
    perform public._history(o.id, 'pending_payment', 'paid', 'Payment captured', null);
    return jsonb_build_object('result', 'paid', 'order_id', o.id);
  end if;
  update public.orders set payment_status = 'paid', amount_paid_paise = o.total_paise, paid_at = now(), refund_required = true, version = o.version where id = o.id;
  perform public._history(o.id, o.status, o.status, 'Payment received after the order was cancelled — refund required', null);
  return jsonb_build_object('result', 'paid_after_cancel', 'order_id', o.id);
end $function$;

-- 9. Update update_order_status to support COD fulfilment without auto-marking paid
CREATE OR REPLACE FUNCTION public.update_order_status(p_order uuid, p_to order_status, p_actor uuid, p_note text, p_carrier text, p_tracking text, p_version integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare o public.orders; v_ok boolean := false;
begin
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if p_version is not null and p_version <> o.version then raise exception 'stale_version' using errcode = '40001'; end if;

  if o.payment_method = 'cod' then
    v_ok := (o.status = 'placed' and p_to in ('confirmed', 'processing', 'shipped'))
         or (o.status = 'confirmed' and p_to in ('processing', 'shipped'))
         or (o.status = 'processing' and p_to = 'shipped')
         or (o.status = 'shipped' and p_to = 'delivered');
  else
    v_ok := o.payment_status = 'paid' and (
         (o.status = 'paid' and p_to in ('processing', 'shipped'))
      or (o.status = 'processing' and p_to = 'shipped')
      or (o.status = 'shipped' and p_to = 'delivered'));
  end if;

  if not v_ok then raise exception 'invalid_transition:% -> %', o.status, p_to using errcode = '22023'; end if;

  update public.orders set status = p_to, version = o.version,
    shipped_at = case when p_to = 'shipped' then now() else shipped_at end,
    delivered_at = case when p_to = 'delivered' then now() else delivered_at end,
    tracking_carrier = coalesce(nullif(p_carrier, ''), tracking_carrier),
    tracking_number = coalesce(nullif(p_tracking, ''), tracking_number)
  where id = p_order;
  perform public._history(p_order, o.status, p_to, p_note, p_actor);
  return jsonb_build_object('order_id', p_order, 'status', p_to);
end $function$;

-- 10. Admin-only COD payment collection RPC (requires delivered status, verifies COD payment record, prevents duplicates, logs audit)
CREATE OR REPLACE FUNCTION public.record_cod_collection(p_order uuid, p_actor uuid, p_amount integer, p_note text DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare o public.orders; v_pay public.payments;
begin
  if p_actor is null or not public.is_admin_user(p_actor) then
    raise exception 'admin_required' using errcode = '42501';
  end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if o.payment_method <> 'cod' then raise exception 'not_a_cod_order' using errcode = '22023'; end if;
  if o.status <> 'delivered' then raise exception 'order_not_delivered' using errcode = '22023'; end if;
  if o.payment_status <> 'unpaid' then raise exception 'already_collected' using errcode = '22023'; end if;
  if p_amount is distinct from o.total_paise then raise exception 'amount_mismatch' using errcode = '22023'; end if;

  select * into v_pay from public.payments where order_id = o.id for update;
  if found then
    if v_pay.provider <> 'cod' or coalesce(v_pay.method, 'cod') <> 'cod' or v_pay.status <> 'created' then
      raise exception 'invalid_cod_payment_record' using errcode = '22023';
    end if;
    if v_pay.amount_paise is distinct from o.total_paise then
      raise exception 'amount_mismatch' using errcode = '22023';
    end if;
    if v_pay.collected_at is not null then
      raise exception 'already_collected' using errcode = '22023';
    end if;
    update public.payments set status = 'captured', collected_by = p_actor, collected_at = now(), collected_amount_paise = p_amount where id = v_pay.id;
  else
    insert into public.payments (order_id, provider, provider_order_id, status, amount_paise, currency, method, signature_verified, collected_by, collected_at, collected_amount_paise)
      values (o.id, 'cod', null, 'captured', p_amount, 'INR', 'cod', false, p_actor, now(), p_amount);
  end if;

  update public.orders set payment_status = 'paid', amount_paid_paise = p_amount, paid_at = now(), version = o.version where id = o.id;
  perform public._history(o.id, o.status, o.status, coalesce(nullif(p_note, ''), 'COD payment collected'), p_actor);
  insert into public.audit_logs (actor_id, action, table_name, row_key, old_data, new_data)
  values (
    p_actor,
    'COD_COLLECTION',
    'orders',
    o.id::text,
    jsonb_build_object('payment_status', o.payment_status, 'amount_paid_paise', o.amount_paid_paise),
    jsonb_build_object('payment_status', 'paid', 'amount_paid_paise', p_amount, 'collected_by', p_actor, 'note', nullif(p_note, ''))
  );
  return jsonb_build_object('order_id', o.id, 'payment_status', 'paid', 'amount_paid_paise', p_amount);
end $function$;

-- 11. Cancel COD order before shipping (rejects NULL actor, restores inventory, preserves A0)
CREATE OR REPLACE FUNCTION public.cancel_cod_order(p_order uuid, p_actor uuid, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare o public.orders; i record; v_after integer;
begin
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if p_actor is null or (not public.is_staff_user(p_actor) and o.user_id <> p_actor) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if o.payment_method <> 'cod' or o.payment_status <> 'unpaid' then raise exception 'not_unpaid_cod' using errcode = '22023'; end if;
  if o.status in ('shipped', 'delivered', 'cancelled') then raise exception 'cannot_cancel_after_shipping' using errcode = '22023'; end if;

  for i in select variant_id, quantity from public.order_items where order_id = o.id order by variant_id loop
    update public.inventory set quantity = quantity + i.quantity where variant_id = i.variant_id returning quantity into v_after;
    insert into public.inventory_adjustments (variant_id, delta, quantity_after, reason, actor_id)
      values (i.variant_id, i.quantity, v_after, 'cancelled cod order ' || o.order_number, p_actor);
  end loop;

  update public.orders set status = 'cancelled', cancel_reason = p_reason, cancelled_at = now(), version = o.version where id = o.id;
  update public.payments set status = 'failed', error_description = p_reason where order_id = o.id and status = 'created';
  perform public._history(o.id, o.status, 'cancelled', p_reason, p_actor);
  return jsonb_build_object('order_id', o.id, 'status', 'cancelled');
end $function$;

-- 12. Customer item-level return/exchange request (enforces ownership, delivered state, item snapshot, and captured window)
CREATE OR REPLACE FUNCTION public.request_return_exchange(p_order uuid, p_order_item uuid, p_type text, p_actor uuid, p_note text DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  o public.orders;
  oi public.order_items;
  v_eligible boolean := false;
  v_days integer;
  v_next_status text;
begin
  if p_actor is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_type not in ('return', 'exchange') then raise exception 'invalid_request_type' using errcode = '22023'; end if;

  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if o.user_id <> p_actor then raise exception 'forbidden' using errcode = '42501'; end if;
  if o.status <> 'delivered' or o.delivered_at is null then
    raise exception 'order_not_delivered' using errcode = 'P0001';
  end if;

  select * into oi from public.order_items where id = p_order_item and order_id = o.id for update;
  if not found then raise exception 'order_item_not_found' using errcode = 'P0002'; end if;
  if oi.return_exchange_status is not null then
    raise exception 'request_already_exists' using errcode = '22023';
  end if;

  if p_type = 'return' then
    v_eligible := coalesce((oi.policy_snapshot ->> 'returns_eligible')::boolean, false);
    v_days := nullif(oi.policy_snapshot ->> 'returns_window_days', '')::integer;
    if not v_eligible then raise exception 'returns_not_eligible_for_item' using errcode = 'P0001'; end if;
    if v_days is null then raise exception 'return_window_unconfigured' using errcode = 'P0001'; end if;
    if now() > o.delivered_at + make_interval(days => v_days) then
      raise exception 'return_window_expired' using errcode = 'P0001';
    end if;
    v_next_status := 'return_requested';
  else
    v_eligible := coalesce((oi.policy_snapshot ->> 'exchanges_eligible')::boolean, false);
    v_days := nullif(oi.policy_snapshot ->> 'exchanges_window_days', '')::integer;
    if not v_eligible then raise exception 'exchanges_not_eligible_for_item' using errcode = 'P0001'; end if;
    if v_days is null then raise exception 'exchange_window_unconfigured' using errcode = 'P0001'; end if;
    if now() > o.delivered_at + make_interval(days => v_days) then
      raise exception 'exchange_window_expired' using errcode = 'P0001';
    end if;
    v_next_status := 'exchange_requested';
  end if;

  update public.order_items
  set return_exchange_status = v_next_status,
      return_exchange_note = coalesce(nullif(p_note, ''), return_exchange_note),
      return_exchange_updated_at = now(),
      return_exchange_updated_by = p_actor
  where id = oi.id;

  update public.orders
  set return_exchange_status = (
        select case
          when count(*) filter (where return_exchange_status is not null) = 0 then null
          when count(distinct coalesce(return_exchange_status, '')) = 1 then max(return_exchange_status)
          else 'mixed'
        end
        from public.order_items where order_id = o.id
      ),
      return_exchange_note = coalesce(nullif(p_note, ''), return_exchange_note),
      return_exchange_updated_at = now(),
      return_exchange_updated_by = p_actor,
      version = o.version
  where id = o.id;

  perform public._history(o.id, o.status, o.status, 'Customer requested ' || p_type || ' (' || oi.sku || ')' || coalesce(' — ' || nullif(p_note, ''), ''), p_actor);
  return jsonb_build_object('order_id', o.id, 'order_item_id', oi.id, 'return_exchange_status', v_next_status);
end $function$;

-- 13. Staff/Admin item-level return / exchange workflow status update (enforces transitions, snapshot, and item refund proof)
CREATE OR REPLACE FUNCTION public.update_return_exchange_status(p_order uuid, p_order_item uuid, p_status text, p_actor uuid, p_note text DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  o public.orders;
  oi public.order_items;
  v_is_return boolean := p_status like 'return_%' or p_status in ('returned', 'refund_pending', 'refund_processed');
  v_is_exchange boolean := p_status like 'exchange_%';
  v_ret_allowed boolean := false;
  v_exc_allowed boolean := false;
  v_valid_jump boolean := false;
begin
  if p_actor is null or not public.is_staff_user(p_actor) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_status not in (
    'return_requested', 'return_approved', 'return_rejected', 'return_in_progress', 'returned', 'refund_pending', 'refund_processed',
    'exchange_requested', 'exchange_approved', 'exchange_rejected', 'exchange_in_progress', 'exchange_completed'
  ) then
    raise exception 'invalid_return_exchange_status' using errcode = '22023';
  end if;

  if p_status = 'refund_processed' then
    if not public.is_admin_user(p_actor) then
      raise exception 'admin_required' using errcode = '42501';
    end if;
    if not exists (select 1 from public.refunds where order_item_id = p_order_item and status = 'processed') then
      raise exception 'no_processed_item_refund' using errcode = 'P0001';
    end if;
  end if;

  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if o.status <> 'delivered' then raise exception 'order_not_delivered' using errcode = '22023'; end if;

  select * into oi from public.order_items where id = p_order_item and order_id = o.id for update;
  if not found then raise exception 'order_item_not_found' using errcode = 'P0002'; end if;

  v_ret_allowed := coalesce((oi.policy_snapshot ->> 'returns_eligible')::boolean, false);
  v_exc_allowed := coalesce((oi.policy_snapshot ->> 'exchanges_eligible')::boolean, false);
  if v_is_return and not v_ret_allowed then raise exception 'returns_not_eligible_for_item' using errcode = 'P0001'; end if;
  if v_is_exchange and not v_exc_allowed then raise exception 'exchanges_not_eligible_for_item' using errcode = 'P0001'; end if;

  v_valid_jump :=
       (oi.return_exchange_status is null and p_status in ('return_requested', 'exchange_requested'))
    or (oi.return_exchange_status = 'return_requested' and p_status in ('return_approved', 'return_rejected'))
    or (oi.return_exchange_status = 'return_approved' and p_status in ('return_in_progress', 'return_rejected'))
    or (oi.return_exchange_status = 'return_in_progress' and p_status = 'returned')
    or (oi.return_exchange_status = 'returned' and p_status in ('refund_pending', 'refund_processed'))
    or (oi.return_exchange_status = 'refund_pending' and p_status = 'refund_processed')
    or (oi.return_exchange_status = 'exchange_requested' and p_status in ('exchange_approved', 'exchange_rejected'))
    or (oi.return_exchange_status = 'exchange_approved' and p_status in ('exchange_in_progress', 'exchange_rejected'))
    or (oi.return_exchange_status = 'exchange_in_progress' and p_status = 'exchange_completed');

  if not v_valid_jump then
    raise exception 'invalid_return_exchange_transition:% -> %', coalesce(oi.return_exchange_status, 'none'), p_status using errcode = '22023';
  end if;

  update public.order_items
  set return_exchange_status = p_status,
      return_exchange_note = coalesce(nullif(p_note, ''), return_exchange_note),
      return_exchange_updated_at = now(),
      return_exchange_updated_by = p_actor
  where id = oi.id;

  update public.orders
  set return_exchange_status = (
        select case
          when count(*) filter (where return_exchange_status is not null) = 0 then null
          when count(distinct coalesce(return_exchange_status, '')) = 1 then max(return_exchange_status)
          else 'mixed'
        end
        from public.order_items where order_id = o.id
      ),
      return_exchange_note = coalesce(nullif(p_note, ''), return_exchange_note),
      return_exchange_updated_at = now(),
      return_exchange_updated_by = p_actor,
      version = o.version
  where id = o.id;

  perform public._history(o.id, o.status, o.status, 'Return/Exchange (' || oi.sku || '): ' || p_status || coalesce(' — ' || nullif(p_note, ''), ''), p_actor);
  return jsonb_build_object('order_id', o.id, 'order_item_id', oi.id, 'return_exchange_status', p_status);
end $function$;

-- 14. Admin-only reserve_refund & record_refund (strict non-null Admin actor, item-safe validation and restocking, processed_at tracking)
DROP FUNCTION IF EXISTS public.reserve_refund(uuid, integer, text, uuid);
CREATE OR REPLACE FUNCTION public.reserve_refund(
  p_order uuid, p_amount integer, p_reason text, p_actor uuid, p_order_item uuid DEFAULT NULL::uuid
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  o public.orders; oi public.order_items; v_pay public.payments;
  v_used integer; v_item_used integer; v_id uuid := gen_random_uuid();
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

  if p_order_item is not null then
    select * into oi from public.order_items where id = p_order_item and order_id = p_order for update;
    if not found then raise exception 'order_item_not_found' using errcode = 'P0002'; end if;
    select coalesce(sum(amount_paise), 0) into v_item_used from public.refunds
      where order_item_id = p_order_item and status in ('processed', 'pending') and not (provider_refund_id like 'placeholder\_%' and created_at < now() - interval '10 minutes');
    if p_amount is null then p_amount := least(oi.line_total_paise - v_item_used, o.total_paise - v_used); end if;
    if p_amount <= 0 or p_amount > (oi.line_total_paise - v_item_used) or p_amount > (o.total_paise - v_used) then
      raise exception 'invalid_refund_amount' using errcode = '22023';
    end if;
  else
    if p_amount is null then p_amount := o.total_paise - v_used; end if;
    if p_amount <= 0 or p_amount > o.total_paise - v_used then raise exception 'invalid_refund_amount' using errcode = '22023'; end if;
  end if;

  insert into public.refunds (id, order_id, payment_id, order_item_id, provider_refund_id, amount_paise, status, reason, created_by)
    values (v_id, p_order, v_pay.id, p_order_item, 'placeholder_' || v_id, p_amount, 'pending', p_reason, p_actor);
  return jsonb_build_object('refund_row', v_id, 'amount_paise', p_amount, 'provider_payment_id', v_pay.provider_payment_id, 'order_number', o.order_number);
end $function$;

DROP FUNCTION IF EXISTS public.record_refund(uuid, text, integer, text, text, uuid, boolean, uuid);
CREATE OR REPLACE FUNCTION public.record_refund(
  p_order uuid, p_provider_refund text, p_amount integer, p_status text, p_reason text, p_actor uuid, p_restock boolean,
  p_placeholder uuid DEFAULT NULL::uuid, p_order_item uuid DEFAULT NULL::uuid
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  o public.orders; oi public.order_items; v_pay public.payments; v_existing public.refunds;
  v_used integer; v_refunded integer; v_item_refunded integer; i record; v_after integer;
  v_new public.order_payment_status; v_restocked boolean := false;
begin
  if p_actor is null or not public.is_admin_user(p_actor) then
    raise exception 'admin_required' using errcode = '42501', detail = 'only a verified Admin may process a refund';
  end if;
  if p_status is null or p_status not in ('pending', 'processed', 'failed') then
    raise exception 'invalid_refund_status' using errcode = '22023';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'invalid_refund_amount' using errcode = '22023';
  end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if o.payment_status not in ('paid', 'partially_refunded', 'refunded') then
    raise exception 'nothing_to_refund' using errcode = '22023';
  end if;
  select * into v_pay from public.payments where order_id = p_order;
  if not found or v_pay.provider = 'cod' or v_pay.provider_payment_id is null then
    raise exception 'no_captured_payment' using errcode = '22023';
  end if;

  select * into v_existing from public.refunds where provider_refund_id = p_provider_refund for update;
  if found then
    if v_existing.order_id <> p_order or v_existing.amount_paise <> p_amount then
      raise exception 'refund_conflict' using errcode = '22023';
    end if;
    if (v_existing.status = 'processed' and p_status <> 'processed')
       or (v_existing.status = 'failed' and p_status = 'pending')
       or (v_existing.status = 'processed' and p_status = 'processed') then
      select coalesce(sum(amount_paise), 0) into v_refunded from public.refunds where order_id = p_order and status = 'processed';
      return jsonb_build_object('order_id', p_order, 'refunded_paise', v_refunded, 'restocked', false);
    end if;
  end if;

  select coalesce(sum(amount_paise), 0) into v_used from public.refunds
    where order_id = p_order
      and status in ('processed', 'pending')
      and id is distinct from p_placeholder
      and provider_refund_id <> p_provider_refund
      and not (provider_refund_id like 'placeholder\_%' and created_at < now() - interval '10 minutes');
  if p_amount <= 0 or v_used + p_amount > o.total_paise then
    raise exception 'invalid_refund_amount' using errcode = '22023';
  end if;

  if p_order_item is not null then
    select * into oi from public.order_items where id = p_order_item and order_id = p_order for update;
    if not found then raise exception 'order_item_not_found' using errcode = 'P0002'; end if;
    select coalesce(sum(amount_paise), 0) into v_item_refunded from public.refunds
      where order_item_id = p_order_item and status in ('processed', 'pending')
        and id is distinct from p_placeholder
        and provider_refund_id <> p_provider_refund
        and not (provider_refund_id like 'placeholder\_%' and created_at < now() - interval '10 minutes');
    if v_item_refunded + p_amount > oi.line_total_paise then
      raise exception 'invalid_refund_amount' using errcode = '22023';
    end if;
  end if;

  if p_placeholder is not null then delete from public.refunds where id = p_placeholder and provider_refund_id like 'placeholder\_%'; end if;

  insert into public.refunds (order_id, payment_id, order_item_id, provider_refund_id, amount_paise, status, reason, created_by, processed_at)
    values (p_order, v_pay.id, p_order_item, p_provider_refund, p_amount, p_status, p_reason, p_actor, case when p_status = 'processed' then now() else null end)
  on conflict (provider_refund_id) do update
    set status = excluded.status,
        order_item_id = coalesce(public.refunds.order_item_id, excluded.order_item_id),
        processed_at = case when excluded.status = 'processed' then coalesce(public.refunds.processed_at, now()) else null end;

  select coalesce(sum(amount_paise), 0) into v_refunded from public.refunds where order_id = p_order and status = 'processed';
  if p_status = 'processed' then
    v_new := case when v_refunded >= o.total_paise then 'refunded' else 'partially_refunded' end;
    update public.orders set payment_status = v_new, refund_required = false, version = o.version where id = p_order;

    if p_restock then
      if p_order_item is not null then
        -- Item-level refund: restock ONLY when this item is fully refunded (never on partial monetary refund, never unrelated items)
        select coalesce(sum(amount_paise), 0) into v_item_refunded from public.refunds where order_item_id = p_order_item and status = 'processed';
        if not oi.restocked and v_item_refunded >= oi.line_total_paise then
          update public.inventory set quantity = quantity + oi.quantity where variant_id = oi.variant_id returning quantity into v_after;
          insert into public.inventory_adjustments (variant_id, delta, quantity_after, reason, actor_id)
            values (oi.variant_id, oi.quantity, v_after, 'item refund ' || o.order_number || ' (' || oi.sku || ')', p_actor);
          update public.order_items set restocked = true where id = oi.id;
          v_restocked := true;
        end if;
      elsif v_new = 'refunded' and o.status in ('paid', 'processing') then
        for i in select id, variant_id, quantity from public.order_items where order_id = p_order and not restocked order by variant_id loop
          update public.inventory set quantity = quantity + i.quantity where variant_id = i.variant_id returning quantity into v_after;
          insert into public.inventory_adjustments (variant_id, delta, quantity_after, reason, actor_id)
            values (i.variant_id, i.quantity, v_after, 'refund/cancel ' || o.order_number, p_actor);
          update public.order_items set restocked = true where id = i.id;
        end loop;
        update public.orders set status = 'cancelled', cancelled_at = now(), cancel_reason = coalesce(p_reason, 'Cancelled and refunded') where id = p_order;
        perform public._history(p_order, o.status, 'cancelled', coalesce(p_reason, 'Cancelled and refunded'), p_actor);
        v_restocked := true;
      end if;
    end if;
  end if;
  return jsonb_build_object('order_id', p_order, 'refund_paise', p_amount, 'refunded_paise', v_refunded, 'restocked', v_restocked);
end $function$;

-- 15. Update admin_dashboard_overview: awaiting_prep includes COD placed/confirmed; net_sales uses actual collection & processed_at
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

  select coalesce(sum(amount_paid_paise), 0), count(*)
    into v_collected, v_paid_orders
    from public.orders
    where paid_at >= v_start and paid_at < v_end and payment_status in ('paid', 'partially_refunded', 'refunded');

  select coalesce(sum(amount_paise), 0)
    into v_refunded
    from public.refunds
    where status = 'processed' and processed_at >= v_start and processed_at < v_end;

  select coalesce(sum(total_paise), 0), count(*)
    into v_aov_sum, v_aov_count
    from public.orders
    where created_at >= v_start and created_at < v_end and paid_at is not null;

  return jsonb_build_object(
    'period', jsonb_build_object('from', v_from, 'to', v_to),
    'orders', jsonb_build_object(
      'new_orders', (select count(*) from public.orders where created_at >= v_start and created_at < v_end),
      'awaiting_payment', (select count(*) from public.orders where status = 'pending_payment'),
      'awaiting_prep', (select count(*) from public.orders where status in ('paid', 'placed', 'confirmed')),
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
                 coalesce(sum(amount_paid_paise), 0) as collected_paise,
                 count(*) as paid_orders
          from public.orders
          where paid_at >= v_start and paid_at < v_end and payment_status in ('paid', 'partially_refunded', 'refunded')
          group by 1
        ),
        ref_by_day as (
          select (processed_at at time zone 'Asia/Kolkata')::date as day,
                 coalesce(sum(amount_paise), 0) as refunded_paise
          from public.refunds
          where status = 'processed' and processed_at >= v_start and processed_at < v_end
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

REVOKE ALL ON FUNCTION public.cart_quote(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cart_quote(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.mark_order_paid(text, text, integer, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_order_paid(text, text, integer, text, boolean) TO service_role;
REVOKE ALL ON FUNCTION public.update_order_status(uuid, order_status, uuid, text, text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_order_status(uuid, order_status, uuid, text, text, text, integer) TO service_role;
REVOKE ALL ON FUNCTION public.record_cod_collection(uuid, uuid, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_cod_collection(uuid, uuid, integer, text) TO service_role;
REVOKE ALL ON FUNCTION public.cancel_cod_order(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_cod_order(uuid, uuid, text) TO service_role;
REVOKE ALL ON FUNCTION public.request_return_exchange(uuid, uuid, text, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_return_exchange(uuid, uuid, text, uuid, text) TO service_role;
REVOKE ALL ON FUNCTION public.update_return_exchange_status(uuid, uuid, text, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_return_exchange_status(uuid, uuid, text, uuid, text) TO service_role;
REVOKE ALL ON FUNCTION public.create_order_from_cart(uuid, jsonb, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_order_from_cart(uuid, jsonb, text, text, text, text) TO service_role;
REVOKE ALL ON FUNCTION public.reserve_refund(uuid, integer, text, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_refund(uuid, integer, text, uuid, uuid) TO service_role;
REVOKE ALL ON FUNCTION public.record_refund(uuid, text, integer, text, text, uuid, boolean, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_refund(uuid, text, integer, text, text, uuid, boolean, uuid, uuid) TO service_role;

-- System-only webhook refund sync (called exclusively after verified provider webhook signature check)
CREATE OR REPLACE FUNCTION public.record_webhook_refund(p_order uuid, p_provider_refund text, p_amount integer, p_status text, p_reason text, p_restock boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  o public.orders; v_pay public.payments; v_existing public.refunds;
  v_used integer; v_refunded integer; i record; v_after integer;
  v_new public.order_payment_status; v_restocked boolean := false;
begin
  if p_status is null or p_status not in ('pending', 'processed', 'failed') then raise exception 'invalid_refund_status' using errcode = '22023'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'invalid_refund_amount' using errcode = '22023'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if o.payment_status not in ('paid', 'partially_refunded', 'refunded') then raise exception 'nothing_to_refund' using errcode = '22023'; end if;
  select * into v_pay from public.payments where order_id = p_order;
  if not found or v_pay.provider = 'cod' or v_pay.provider_payment_id is null then
    raise exception 'no_captured_online_payment' using errcode = '22023';
  end if;

  select * into v_existing from public.refunds where provider_refund_id = p_provider_refund for update;
  if found then
    if v_existing.order_id <> p_order or v_existing.amount_paise <> p_amount then
      raise exception 'refund_conflict' using errcode = '22023';
    end if;
    if (v_existing.status = 'processed' and p_status <> 'processed')
       or (v_existing.status = 'failed' and p_status = 'pending')
       or (v_existing.status = 'processed' and p_status = 'processed') then
      select coalesce(sum(amount_paise), 0) into v_refunded from public.refunds where order_id = p_order and status = 'processed';
      return jsonb_build_object('order_id', p_order, 'refunded_paise', v_refunded, 'restocked', false);
    end if;
  end if;

  select coalesce(sum(amount_paise), 0) into v_used from public.refunds
    where order_id = p_order and status in ('processed', 'pending')
      and provider_refund_id <> p_provider_refund
      and not (provider_refund_id like 'placeholder\_%' and created_at < now() - interval '10 minutes');
  if p_amount <= 0 or v_used + p_amount > o.total_paise then
    raise exception 'invalid_refund_amount' using errcode = '22023';
  end if;

  insert into public.refunds (order_id, payment_id, provider_refund_id, amount_paise, status, reason, processed_at)
    values (p_order, v_pay.id, p_provider_refund, p_amount, p_status, p_reason, case when p_status = 'processed' then now() else null end)
  on conflict (provider_refund_id) do update
    set status = excluded.status,
        processed_at = case when excluded.status = 'processed' then coalesce(public.refunds.processed_at, now()) else null end;

  select coalesce(sum(amount_paise), 0) into v_refunded from public.refunds where order_id = p_order and status = 'processed';
  if p_status = 'processed' then
    v_new := case when v_refunded >= o.total_paise then 'refunded' else 'partially_refunded' end;
    update public.orders set payment_status = v_new, refund_required = false, version = o.version where id = p_order;
    if v_new = 'refunded' and p_restock and o.status in ('paid', 'processing') then
      for i in select id, variant_id, quantity from public.order_items where order_id = p_order and not restocked order by variant_id loop
        update public.inventory set quantity = quantity + i.quantity where variant_id = i.variant_id returning quantity into v_after;
        insert into public.inventory_adjustments (variant_id, delta, quantity_after, reason) values (i.variant_id, i.quantity, v_after, 'webhook refund ' || o.order_number);
        update public.order_items set restocked = true where id = i.id;
      end loop;
      update public.orders set status = 'cancelled', cancelled_at = now(), cancel_reason = coalesce(p_reason, 'Cancelled and refunded') where id = p_order;
      perform public._history(p_order, o.status, 'cancelled', coalesce(p_reason, 'Cancelled and refunded'), null);
      v_restocked := true;
    end if;
  end if;
  return jsonb_build_object('order_id', p_order, 'refund_paise', p_amount, 'refunded_paise', v_refunded, 'restocked', v_restocked);
end $function$;

REVOKE ALL ON FUNCTION public.record_webhook_refund(uuid, text, integer, text, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_webhook_refund(uuid, text, integer, text, text, boolean) TO service_role;

-- Admin-only COD refund workflow (no fake provider IDs; requires paid COD order; item-safe restock)
CREATE OR REPLACE FUNCTION public.record_cod_refund(
  p_order uuid, p_amount integer, p_reason text, p_actor uuid, p_restock boolean DEFAULT false, p_order_item uuid DEFAULT NULL::uuid
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  o public.orders; oi public.order_items; v_pay public.payments;
  v_used integer; v_item_used integer; v_refunded integer;
  v_after integer; v_new public.order_payment_status; v_restocked boolean := false;
  v_ref_id text := 'cod_refund_' || gen_random_uuid()::text;
begin
  if p_actor is null or not public.is_admin_user(p_actor) then
    raise exception 'admin_required' using errcode = '42501', detail = 'only a verified Admin may process a COD refund';
  end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if o.payment_method <> 'cod' then raise exception 'not_a_cod_order' using errcode = '22023'; end if;
  if o.payment_status not in ('paid', 'partially_refunded') then raise exception 'nothing_to_refund' using errcode = '22023'; end if;
  select * into v_pay from public.payments where order_id = p_order for update;
  if not found or v_pay.provider <> 'cod' then raise exception 'invalid_cod_payment_record' using errcode = '22023'; end if;

  select coalesce(sum(amount_paise), 0) into v_used from public.refunds where order_id = p_order and status in ('processed', 'pending');
  if p_order_item is not null then
    select * into oi from public.order_items where id = p_order_item and order_id = p_order for update;
    if not found then raise exception 'order_item_not_found' using errcode = 'P0002'; end if;
    select coalesce(sum(amount_paise), 0) into v_item_used from public.refunds where order_item_id = p_order_item and status in ('processed', 'pending');
    if p_amount is null then p_amount := least(oi.line_total_paise - v_item_used, o.total_paise - v_used); end if;
    if p_amount <= 0 or p_amount > (oi.line_total_paise - v_item_used) or p_amount > (o.total_paise - v_used) then
      raise exception 'invalid_refund_amount' using errcode = '22023';
    end if;
  else
    if p_amount is null then p_amount := o.total_paise - v_used; end if;
    if p_amount <= 0 or p_amount > (o.total_paise - v_used) then raise exception 'invalid_refund_amount' using errcode = '22023'; end if;
  end if;

  insert into public.refunds (order_id, payment_id, order_item_id, provider_refund_id, amount_paise, status, reason, created_by, processed_at)
    values (p_order, v_pay.id, p_order_item, v_ref_id, p_amount, 'processed', p_reason, p_actor, now());

  select coalesce(sum(amount_paise), 0) into v_refunded from public.refunds where order_id = p_order and status = 'processed';
  v_new := case when v_refunded >= o.total_paise then 'refunded' else 'partially_refunded' end;
  update public.orders set payment_status = v_new, refund_required = false, version = o.version where id = p_order;

  if p_restock and p_order_item is not null then
    select coalesce(sum(amount_paise), 0) into v_item_used from public.refunds where order_item_id = p_order_item and status = 'processed';
    if not oi.restocked and v_item_used >= oi.line_total_paise then
      update public.inventory set quantity = quantity + oi.quantity where variant_id = oi.variant_id returning quantity into v_after;
      insert into public.inventory_adjustments (variant_id, delta, quantity_after, reason, actor_id)
        values (oi.variant_id, oi.quantity, v_after, 'cod item refund ' || o.order_number || ' (' || oi.sku || ')', p_actor);
      update public.order_items set restocked = true where id = oi.id;
      v_restocked := true;
    end if;
  end if;

  perform public._history(p_order, o.status, o.status, coalesce(nullif(p_reason, ''), 'COD refund recorded'), p_actor);
  insert into public.audit_logs (actor_id, action, table_name, row_key, old_data, new_data)
  values (
    p_actor, 'COD_REFUND', 'orders', o.id::text,
    jsonb_build_object('payment_status', o.payment_status),
    jsonb_build_object('payment_status', v_new, 'refund_paise', p_amount, 'order_item_id', p_order_item, 'reason', p_reason)
  );
  return jsonb_build_object('order_id', p_order, 'refund_paise', p_amount, 'refunded_paise', v_refunded, 'restocked', v_restocked);
end $function$;

REVOKE ALL ON FUNCTION public.record_cod_refund(uuid, integer, text, uuid, boolean, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_cod_refund(uuid, integer, text, uuid, boolean, uuid) TO service_role;
