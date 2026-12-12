-- Stage 7: orders, payments (Razorpay), webhooks, refunds, email outbox, and stock-safe order functions.
-- All state changes go through SECURITY DEFINER functions executable by the service role ONLY (the app server, after authenticating the user).
-- Inventory model: reserve at order creation -> deduct on verified payment -> release on failure/cancel/expiry -> restock on refunded cancellation.
-- Rollback: supabase/rollback/20261121110000_orders_payments.down.sql

create type public.order_status as enum ('pending_payment', 'paid', 'processing', 'shipped', 'delivered', 'cancelled');
create type public.order_payment_status as enum ('unpaid', 'paid', 'failed', 'refunded', 'partially_refunded');
create type public.payment_state as enum ('created', 'authorized', 'captured', 'failed');
create sequence public.order_number_seq start 10001;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique default ('RC-' || nextval('public.order_number_seq')),
  user_id uuid not null references auth.users (id) on delete restrict,
  email text,
  status public.order_status not null default 'pending_payment',
  payment_status public.order_payment_status not null default 'unpaid',
  currency char(3) not null default 'INR' check (currency = 'INR'),
  subtotal_paise integer not null check (subtotal_paise >= 0),
  shipping_paise integer not null default 0 check (shipping_paise >= 0),
  discount_paise integer not null default 0 check (discount_paise >= 0),
  tax_included_paise integer not null default 0 check (tax_included_paise >= 0),   -- informational (prices are tax-inclusive)
  total_paise integer not null check (total_paise >= 0),
  shipping_address jsonb not null check (jsonb_typeof(shipping_address) = 'object'),
  idempotency_key text check (idempotency_key is null or char_length(idempotency_key) between 8 and 100),
  refund_required boolean not null default false,
  customer_note text check (char_length(customer_note) <= 1000),
  cancel_reason text,
  cancelled_at timestamptz, paid_at timestamptz, shipped_at timestamptz, delivered_at timestamptz,
  tracking_carrier text, tracking_number text,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (total_paise = subtotal_paise + shipping_paise - discount_paise),
  unique (user_id, idempotency_key)
);
create index orders_user_idx on public.orders (user_id, created_at desc);
create index orders_status_idx on public.orders (status, created_at desc);
create index orders_pending_idx on public.orders (created_at) where status = 'pending_payment';

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  variant_id uuid not null references public.product_variants (id) on delete restrict,
  product_id uuid not null references public.products (id) on delete restrict,
  product_name text not null, size_label text not null, sku text not null, color text, image_path text,
  unit_price_paise integer not null check (unit_price_paise >= 0),
  quantity integer not null check (quantity between 1 and 99),
  line_total_paise integer generated always as (unit_price_paise * quantity) stored
);
create index order_items_order_idx on public.order_items (order_id);

create table public.order_status_history (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  from_status public.order_status, to_status public.order_status not null,
  note text, actor_id uuid, created_at timestamptz not null default now()
);
create index order_history_order_idx on public.order_status_history (order_id, id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders (id) on delete restrict,
  provider text not null default 'razorpay',
  provider_order_id text not null unique,
  provider_payment_id text unique,
  status public.payment_state not null default 'created',
  amount_paise integer not null check (amount_paise >= 0),
  currency char(3) not null default 'INR',
  method text, error_code text, error_description text,
  signature_verified boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete restrict,
  payment_id uuid not null references public.payments (id) on delete restrict,
  provider_refund_id text not null unique,
  amount_paise integer not null check (amount_paise > 0),
  status text not null check (status in ('pending', 'processed', 'failed')),
  reason text, created_by uuid, created_at timestamptz not null default now()
);
create index refunds_order_idx on public.refunds (order_id);

create table public.payment_webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider_event_id text not null unique,                       -- idempotency key (x-razorpay-event-id)
  event_type text not null,
  payload jsonb not null,
  status text not null default 'received' check (status in ('received', 'processed', 'ignored', 'failed')),
  error text, attempts integer not null default 0,
  received_at timestamptz not null default now(), processed_at timestamptz
);

create table public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders (id) on delete set null,
  to_email text not null, template text not null, subject text not null, html text not null, text_body text not null,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'not_sent')),
  attempts integer not null default 0, last_error text, provider_id text,
  next_attempt_at timestamptz not null default now(),
  created_at timestamptz not null default now(), sent_at timestamptz
);
create index email_outbox_due_idx on public.email_outbox (next_attempt_at) where status in ('pending', 'failed');

create trigger trg_orders_upd before update on public.orders for each row execute function public.set_updated_at();
create trigger trg_orders_version before update on public.orders for each row execute function public.enforce_version();
create trigger trg_payments_upd before update on public.payments for each row execute function public.set_updated_at();
create trigger audit_orders after insert or update or delete on public.orders for each row execute function public.audit_row_change();
create trigger audit_refunds after insert or update on public.refunds for each row execute function public.audit_row_change();

-- ---------- RLS: customers read their own; staff read all; NOBODY writes directly ----------
do $$ declare t text; begin
  foreach t in array array['orders','order_items','order_status_history','payments','refunds','payment_webhook_events','email_outbox'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
grant select on public.orders, public.order_items, public.order_status_history, public.payments, public.refunds, public.email_outbox, public.payment_webhook_events to authenticated;
create policy orders_own_r on public.orders for select to authenticated using (user_id = (select auth.uid()));
create policy orders_staff_r on public.orders for select to authenticated using (public.is_staff());
create policy items_own_r on public.order_items for select to authenticated using (exists (select 1 from public.orders o where o.id = order_id and o.user_id = (select auth.uid())));
create policy items_staff_r on public.order_items for select to authenticated using (public.is_staff());
create policy history_own_r on public.order_status_history for select to authenticated using (exists (select 1 from public.orders o where o.id = order_id and o.user_id = (select auth.uid())));
create policy history_staff_r on public.order_status_history for select to authenticated using (public.is_staff());
create policy payments_staff_r on public.payments for select to authenticated using (public.is_staff());
create policy refunds_staff_r on public.refunds for select to authenticated using (public.is_staff());
create policy outbox_staff_r on public.email_outbox for select to authenticated using (public.is_staff());
create policy webhooks_admin_r on public.payment_webhook_events for select to authenticated using (public.is_admin());

-- ---------- pricing helpers ----------
create function public._setting_int(p_key text) returns integer
language sql stable security definer set search_path = '' as $$
  select case when jsonb_typeof(value) = 'number' then (value #>> '{}')::numeric::integer end from public.settings where key = p_key;
$$;
create function public.compute_shipping(p_subtotal integer) returns integer
language sql stable security definer set search_path = '' as $$
  select case when public._setting_int('shipping.free_threshold_paise') is not null and p_subtotal >= public._setting_int('shipping.free_threshold_paise') then 0
              else coalesce(public._setting_int('shipping.flat_fee_paise'), 0) end;   -- unset policy => no charge (never invented)
$$;

-- ---------- internal: release / restock ----------
create function public._history(p_order uuid, p_from public.order_status, p_to public.order_status, p_note text, p_actor uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.order_status_history (order_id, from_status, to_status, note, actor_id) values (p_order, p_from, p_to, p_note, p_actor);
$$;

create function public._release_order(p_order uuid, p_reason text, p_actor uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders; i record;
begin
  select * into o from public.orders where id = p_order for update;
  if o.status <> 'pending_payment' then return; end if;                       -- idempotent
  for i in select variant_id, quantity from public.order_items where order_id = p_order order by variant_id loop
    update public.inventory set reserved = greatest(reserved - i.quantity, 0) where variant_id = i.variant_id;
  end loop;
  update public.orders set status = 'cancelled', cancelled_at = now(), cancel_reason = p_reason, version = o.version where id = p_order;
  perform public._history(p_order, 'pending_payment', 'cancelled', p_reason, p_actor);
end $$;

-- ---------- quote & create ----------
create function public.cart_quote(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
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
end $$;

create function public.create_order_from_cart(p_user uuid, p_address jsonb, p_idem text, p_email text, p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_o public.orders; r record; q jsonb; v_avail integer; v_total integer;
begin
  if not exists (select 1 from auth.users where id = p_user and not is_anonymous) then raise exception 'not_a_customer' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 7));          -- one checkout at a time per customer (blocks double-submit races)
  if p_idem is not null then
    select * into v_o from public.orders where user_id = p_user and idempotency_key = p_idem;
    if found then return jsonb_build_object('order_id', v_o.id, 'order_number', v_o.order_number, 'total_paise', v_o.total_paise, 'status', v_o.status, 'replayed', true); end if;
  end if;
  -- only one live unpaid order per customer: supersede older ones (releases their reservations)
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
    select quantity - reserved into v_avail from public.inventory where variant_id = r.variant_id for update;     -- lock the stock row
    if v_avail < r.quantity then raise exception 'cart_invalid:insufficient_stock %', r.sku using errcode = 'P0001'; end if;
    update public.inventory set reserved = reserved + r.quantity where variant_id = r.variant_id;
    insert into public.order_items (order_id, variant_id, product_id, product_name, size_label, sku, color, image_path, unit_price_paise, quantity)
      values (v_o.id, r.variant_id, r.pid, r.name, r.size_label, r.sku, r.color, r.img, r.unit, r.quantity);
  end loop;
  perform public._history(v_o.id, null, 'pending_payment', 'Order placed, awaiting payment', p_user);
  return jsonb_build_object('order_id', v_o.id, 'order_number', v_o.order_number, 'total_paise', v_o.total_paise, 'status', v_o.status, 'replayed', false);
end $$;

-- ---------- payment outcomes (idempotent, row-locked) ----------
create function public.mark_order_paid(p_provider_order text, p_provider_payment text, p_amount integer, p_method text, p_sig_verified boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_pay public.payments; o public.orders; i record; v_after integer;
begin
  select * into v_pay from public.payments where provider_order_id = p_provider_order;
  if not found then return jsonb_build_object('result', 'unknown_order'); end if;
  select * into o from public.orders where id = v_pay.order_id for update;      -- serialises verify vs webhook vs retries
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
  -- the order was cancelled/expired before the payment arrived: keep the money visible and flag a refund
  update public.orders set payment_status = 'paid', paid_at = now(), refund_required = true, version = o.version where id = o.id;
  perform public._history(o.id, o.status, o.status, 'Payment received after the order was cancelled — refund required', null);
  return jsonb_build_object('result', 'paid_after_cancel', 'order_id', o.id);
end $$;

create function public.mark_payment_failed(p_provider_order text, p_provider_payment text, p_code text, p_desc text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_pay public.payments; o public.orders;
begin
  select * into v_pay from public.payments where provider_order_id = p_provider_order;
  if not found then return jsonb_build_object('result', 'unknown_order'); end if;
  select * into o from public.orders where id = v_pay.order_id for update;
  if o.payment_status in ('paid', 'refunded', 'partially_refunded') then return jsonb_build_object('result', 'ignored_already_paid'); end if;
  update public.payments set status = 'failed', error_code = left(p_code, 100), error_description = left(p_desc, 500) where id = v_pay.id;
  update public.orders set payment_status = 'failed', version = o.version where id = o.id;     -- stays pending_payment: the customer may retry
  return jsonb_build_object('result', 'failed', 'order_id', o.id);
end $$;

create function public.attach_provider_order(p_order uuid, p_provider_order text) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order for update;
  insert into public.payments (order_id, provider_order_id, amount_paise) values (p_order, p_provider_order, o.total_paise)
  on conflict (order_id) do nothing;
end $$;

-- ---------- cancellation / refund / status ----------
create function public.cancel_unpaid_order(p_order uuid, p_actor uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if o.status <> 'pending_payment' or o.payment_status in ('paid', 'refunded', 'partially_refunded') then raise exception 'not_cancellable' using errcode = '22023'; end if;
  perform public._release_order(p_order, coalesce(p_reason, 'Cancelled'), p_actor);
  return jsonb_build_object('order_id', p_order, 'status', 'cancelled');
end $$;

create function public.record_refund(p_order uuid, p_provider_refund text, p_amount integer, p_status text, p_reason text, p_actor uuid, p_restock boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_pay public.payments; v_refunded integer; i record; v_after integer; v_new public.order_payment_status; v_restocked boolean := false;
begin
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  select * into v_pay from public.payments where order_id = p_order;
  if not found then raise exception 'no_payment' using errcode = '22023'; end if;
  insert into public.refunds (order_id, payment_id, provider_refund_id, amount_paise, status, reason, created_by)
    values (p_order, v_pay.id, p_provider_refund, p_amount, p_status, p_reason, p_actor)
  on conflict (provider_refund_id) do update set status = excluded.status;
  select coalesce(sum(amount_paise), 0) into v_refunded from public.refunds where order_id = p_order and status = 'processed';
  if p_status = 'processed' then
    v_new := case when v_refunded >= o.total_paise then 'refunded' else 'partially_refunded' end;
    update public.orders set payment_status = v_new, refund_required = false, version = o.version where id = p_order;
    if v_new = 'refunded' and p_restock and o.status in ('paid', 'processing') then      -- cancelled before shipping: put the stock back (once)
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

create function public.update_order_status(p_order uuid, p_to public.order_status, p_actor uuid, p_note text, p_carrier text, p_tracking text, p_version integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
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
end $$;

create function public.expire_unpaid_orders(p_minutes integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare r record; n integer := 0;
begin
  for r in select id from public.orders where status = 'pending_payment' and payment_status in ('unpaid', 'failed') and created_at < now() - make_interval(mins => p_minutes) loop
    perform public._release_order(r.id, 'Payment not completed in time', null); n := n + 1;
  end loop;
  return n;
end $$;

-- service role only
revoke execute on function public._setting_int(text), public.compute_shipping(integer), public._history(uuid, public.order_status, public.order_status, text, uuid),
  public._release_order(uuid, text, uuid), public.cart_quote(uuid), public.create_order_from_cart(uuid, jsonb, text, text, text),
  public.mark_order_paid(text, text, integer, text, boolean), public.mark_payment_failed(text, text, text, text), public.attach_provider_order(uuid, text),
  public.cancel_unpaid_order(uuid, uuid, text), public.record_refund(uuid, text, integer, text, text, uuid, boolean),
  public.update_order_status(uuid, public.order_status, uuid, text, text, text, integer), public.expire_unpaid_orders(integer) from public, anon, authenticated;
grant execute on function public._setting_int(text), public.compute_shipping(integer), public._history(uuid, public.order_status, public.order_status, text, uuid),
  public._release_order(uuid, text, uuid), public.cart_quote(uuid), public.create_order_from_cart(uuid, jsonb, text, text, text),
  public.mark_order_paid(text, text, integer, text, boolean), public.mark_payment_failed(text, text, text, text), public.attach_provider_order(uuid, text),
  public.cancel_unpaid_order(uuid, uuid, text), public.record_refund(uuid, text, integer, text, text, uuid, boolean),
  public.update_order_status(uuid, public.order_status, uuid, text, text, text, integer), public.expire_unpaid_orders(integer) to service_role;

-- dashboard: order counts for staff
create or replace function public.admin_dashboard_stats() returns jsonb
language plpgsql security invoker set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'products', (select jsonb_build_object('published', count(*) filter (where status = 'published'), 'draft', count(*) filter (where status = 'draft'),
                   'archived', count(*) filter (where status = 'archived'), 'demo', count(*) filter (where is_demo and status <> 'archived')) from public.products),
    'pages', (select jsonb_build_object('published', count(*) filter (where status = 'published'), 'drafts', (select count(*) from public.content_drafts where kind = 'page')) from public.pages),
    'articles', (select jsonb_build_object('published', count(*) filter (where status = 'published'), 'drafts', (select count(*) from public.content_drafts where kind = 'article')) from public.journal_articles),
    'collections', (select count(*) from public.collections where status = 'published'),
    'orders', (select jsonb_build_object('to_fulfil', count(*) filter (where status in ('paid', 'processing')), 'pending_payment', count(*) filter (where status = 'pending_payment'),
                 'refund_required', count(*) filter (where refund_required), 'revenue_30d_paise', coalesce(sum(total_paise) filter (where payment_status = 'paid' and paid_at > now() - interval '30 days'), 0)) from public.orders),
    'low_stock', (select coalesce(jsonb_agg(x), '[]') from (
        select p.name, v.sku, v.size_label, i.quantity - i.reserved as available, p.slug
        from public.inventory i join public.product_variants v on v.id = i.variant_id join public.products p on p.id = v.product_id
        where p.status = 'published' and v.is_active and i.quantity - i.reserved <= greatest(i.low_stock_threshold, 2)
        order by i.quantity - i.reserved, p.name limit 10) x),
    'out_of_stock_variants', (select count(*) from public.inventory i join public.product_variants v on v.id = i.variant_id join public.products p on p.id = v.product_id
                              where p.status = 'published' and v.is_active and i.quantity - i.reserved <= 0)
  );
end $$;
