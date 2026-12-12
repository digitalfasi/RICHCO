begin;
select * from no_plan();
-- A0: only an Admin can refund or cancel PAID orders; Staff may cancel eligible UNPAID orders; nothing can be bypassed through database functions.
delete from public.refunds; delete from public.payments; delete from public.orders; delete from auth.users;
insert into auth.users (id, email, is_anonymous) values
  ('00000000-0000-0000-0000-0000000000c1', 'c1@t.local', false), ('00000000-0000-0000-0000-0000000000c2', 'c2@t.local', false),
  ('00000000-0000-0000-0000-0000000000e5', 's@t.local', false), ('00000000-0000-0000-0000-0000000000a1', 'a@t.local', false);
insert into user_roles values ('00000000-0000-0000-0000-0000000000e5', 'staff'), ('00000000-0000-0000-0000-0000000000a1', 'admin');
update inventory set quantity = 0, reserved = 0;
update inventory set quantity = 20 where variant_id = (select id from product_variants where sku = 'OXFORD-8');
update settings set value = null where key in ('shipping.flat_fee_paise', 'shipping.free_threshold_paise', 'tax.gst_rate_percent');
do $$
declare v_cnt int;
begin
  update public.settings set value = 'true'::jsonb where key = 'payments.online_enabled';
  get diagnostics v_cnt = row_count;
  if v_cnt <> 1 then raise exception 'expected 1 row for payments.online_enabled, got %', v_cnt; end if;

  update public.settings set value = '"razorpay"'::jsonb where key = 'payments.online_provider';
  get diagnostics v_cnt = row_count;
  if v_cnt <> 1 then raise exception 'expected 1 row for payments.online_provider, got %', v_cnt; end if;

  update public.settings set value = 'true'::jsonb where key = 'payments.online_provider_ready';
  get diagnostics v_cnt = row_count;
  if v_cnt <> 1 then raise exception 'expected 1 row for payments.online_provider_ready, got %', v_cnt; end if;
end $$;

create function pg_temp.addr() returns jsonb language sql as $$ select '{"recipient_name":"A","phone":"9876543210","line1":"1 St","city":"Pune","state":"MH","postal_code":"411001"}'::jsonb $$;
-- creates an order for c1 with the given idempotency key and provider order id; returns the order id
create function pg_temp.mk(p_key text, p_rzp text) returns uuid language plpgsql as $$
declare v uuid;
begin
  delete from cart_items where user_id = '00000000-0000-0000-0000-0000000000c1';
  insert into cart_items (user_id, variant_id, quantity) values ('00000000-0000-0000-0000-0000000000c1', (select id from product_variants where sku = 'OXFORD-8'), 1);
  perform public.create_order_from_cart('00000000-0000-0000-0000-0000000000c1', pg_temp.addr(), p_key, 'c1@t.local', null);
  select id into v from orders where idempotency_key = p_key;
  perform public.attach_provider_order(v, p_rzp);
  return v;
end $$;
create function pg_temp.pay(p_rzp text, p_pay text) returns void language plpgsql as $$
begin perform public.mark_order_paid(p_rzp, p_pay, (select o.total_paise from orders o join payments p on p.order_id = o.id where p.provider_order_id = p_rzp), 'card', true); end $$;

-- ===== helpers and privileges =====
select ok(public.is_admin_user('00000000-0000-0000-0000-0000000000a1'), 'admin recognised');
select ok(not public.is_admin_user('00000000-0000-0000-0000-0000000000e5'), 'staff is not an admin');
select ok(not public.is_admin_user('00000000-0000-0000-0000-0000000000c1'), 'customer is not an admin');
select ok(public.is_staff_user('00000000-0000-0000-0000-0000000000e5') and public.is_staff_user('00000000-0000-0000-0000-0000000000a1'), 'staff and admin are staff');
select ok(not public.is_staff_user('00000000-0000-0000-0000-0000000000c1'), 'customer is not staff');
select ok(not has_function_privilege('authenticated', 'public.reserve_refund(uuid,integer,text,uuid,uuid)', 'execute') and not has_function_privilege('anon', 'public.reserve_refund(uuid,integer,text,uuid,uuid)', 'execute'), 'reserve_refund not callable by API roles');
select ok(not has_function_privilege('authenticated', 'public.record_refund(uuid,text,integer,text,text,uuid,boolean,uuid,uuid)', 'execute'), 'record_refund not callable by API roles');
select ok(has_function_privilege('service_role', 'public.record_webhook_refund(uuid,text,integer,text,text,boolean)', 'execute') and not has_function_privilege('authenticated', 'public.record_webhook_refund(uuid,text,integer,text,text,boolean)', 'execute') and not has_function_privilege('anon', 'public.record_webhook_refund(uuid,text,integer,text,text,boolean)', 'execute'), 'record_webhook_refund callable by service_role only');
select ok(not has_function_privilege('authenticated', 'public.cancel_unpaid_order(uuid,uuid,text)', 'execute') and not has_function_privilege('anon', 'public.cancel_unpaid_order(uuid,uuid,text)', 'execute'), 'cancel_unpaid_order not callable by API roles');
select ok(not has_function_privilege('authenticated', 'public.is_admin_user(uuid)', 'execute') and not has_function_privilege('authenticated', 'public.is_staff_user(uuid)', 'execute'), 'role helpers not callable by API roles');
select ok(not has_function_privilege('authenticated', 'public.update_order_status(uuid,public.order_status,uuid,text,text,text,integer)', 'execute'), 'status function not callable by API roles');
select ok(not (has_table_privilege('authenticated', 'public.orders', 'insert') or has_table_privilege('authenticated', 'public.orders', 'update') or has_table_privilege('authenticated', 'public.orders', 'delete')), 'API roles cannot write orders');
select ok(not (has_table_privilege('authenticated', 'public.payments', 'insert') or has_table_privilege('authenticated', 'public.payments', 'update') or has_table_privilege('authenticated', 'public.payments', 'delete')), 'API roles cannot write payments');
select ok(not (has_table_privilege('authenticated', 'public.refunds', 'insert') or has_table_privilege('authenticated', 'public.refunds', 'update') or has_table_privilege('authenticated', 'public.refunds', 'delete')), 'API roles cannot write refunds');
select ok(not (has_table_privilege('authenticated', 'public.order_status_history', 'insert') or has_table_privilege('authenticated', 'public.order_status_history', 'update') or has_table_privilege('authenticated', 'public.order_status_history', 'delete')), 'API roles cannot write order history');

-- ===== cancelling UNPAID orders =====
select pg_temp.mk('a0-unpaid-1', 'order_A1');
select throws_ok($$select public.cancel_unpaid_order((select id from orders where idempotency_key = 'a0-unpaid-1'), '00000000-0000-0000-0000-0000000000c2', 'not mine')$$, '42501', null, 'another customer cannot cancel it');
select is(public.cancel_unpaid_order((select id from orders where idempotency_key = 'a0-unpaid-1'), '00000000-0000-0000-0000-0000000000e5', 'customer asked by phone') ->> 'status', 'cancelled', 'STAFF can cancel an unpaid order');
select is((select actor_id::text from order_status_history where order_id = (select id from orders where idempotency_key = 'a0-unpaid-1') and to_status = 'cancelled'), '00000000-0000-0000-0000-0000000000e5', 'the cancellation is recorded in the order history with the staff actor');
select is((select count(*)::int from audit_logs where table_name = 'orders' and row_key = (select id::text from orders where idempotency_key = 'a0-unpaid-1') and action = 'UPDATE'), 1, 'and in the audit log');
select throws_ok($$select public.cancel_unpaid_order((select id from orders where idempotency_key = 'a0-unpaid-1'), '00000000-0000-0000-0000-0000000000e5', 'again')$$, '22023', null, 'cannot cancel twice');

-- a payment exists (captured/authorised) although the order row has not caught up: cancelling as "unpaid" is refused
select pg_temp.mk('a0-unpaid-2', 'order_A2');
update payments set status = 'captured', provider_payment_id = 'pay_race' where provider_order_id = 'order_A2';
select throws_ok($$select public.cancel_unpaid_order((select id from orders where idempotency_key = 'a0-unpaid-2'), '00000000-0000-0000-0000-0000000000e5', 'x')$$, '22023', 'payment_in_progress', 'captured payment blocks unpaid cancellation');
update payments set status = 'authorized' where provider_order_id = 'order_A2';
select throws_ok($$select public.cancel_unpaid_order((select id from orders where idempotency_key = 'a0-unpaid-2'), '00000000-0000-0000-0000-0000000000a1', 'x')$$, '22023', 'payment_in_progress', 'authorised payment blocks it too (even for an Admin)');
select is((select status::text from orders where idempotency_key = 'a0-unpaid-2'), 'pending_payment', 'order untouched');
update payments set status = 'failed' where provider_order_id = 'order_A2';
select is(public.cancel_unpaid_order((select id from orders where idempotency_key = 'a0-unpaid-2'), '00000000-0000-0000-0000-0000000000e5', 'failed attempt only') ->> 'status', 'cancelled', 'a FAILED attempt does not block cancellation');

-- ===== refunds / paid cancellation =====
select pg_temp.mk('a0-paid-1', 'order_P1'); select pg_temp.pay('order_P1', 'pay_P1');
select throws_ok($$select public.cancel_unpaid_order((select id from orders where idempotency_key = 'a0-paid-1'), '00000000-0000-0000-0000-0000000000e5', 'x')$$, '22023', null, 'a paid order can never be cancelled through the unpaid path');
select throws_ok($$select public.reserve_refund((select id from orders where idempotency_key = 'a0-paid-1'), 1000, 'staff try', '00000000-0000-0000-0000-0000000000e5')$$, '42501', 'admin_required', 'STAFF cannot reserve (start) a refund');
select throws_ok($$select public.reserve_refund((select id from orders where idempotency_key = 'a0-paid-1'), 1000, 'other customer', '00000000-0000-0000-0000-0000000000c2')$$, '42501', 'admin_required', 'a different customer cannot either');
select throws_ok($$select public.record_refund((select id from orders where idempotency_key = 'a0-paid-1'), 'rfnd_staff', 1000, 'processed', 'staff try', '00000000-0000-0000-0000-0000000000e5', false)$$, '42501', 'admin_required', 'STAFF cannot record a refund or cancel-and-restock');
select throws_ok($$select public.record_refund((select id from orders where idempotency_key = 'a0-paid-1'), 'rfnd_staff2', 1000, 'processed', 'staff try', '00000000-0000-0000-0000-0000000000e5', true)$$, '42501', 'admin_required', '...with restock either');
select is((select count(*)::int from refunds where order_id = (select id from orders where idempotency_key = 'a0-paid-1')), 0, 'no refund row was created by the refused attempts');
select is((select status::text || '/' || payment_status::text from orders where idempotency_key = 'a0-paid-1'), 'paid/paid', 'order unchanged by refused attempts');
select is((public.reserve_refund((select id from orders where idempotency_key = 'a0-paid-1'), 1000, 'admin ok', '00000000-0000-0000-0000-0000000000a1') ->> 'amount_paise')::int, 1000, 'ADMIN can reserve a refund');
select lives_ok($$select public.record_refund((select id from orders where idempotency_key = 'a0-paid-1'), 'rfnd_admin', 1000, 'processed', 'admin ok', '00000000-0000-0000-0000-0000000000a1', false, (select id from refunds where provider_refund_id like 'placeholder\_%' limit 1))$$, 'ADMIN can record it');
select is((select payment_status::text from orders where idempotency_key = 'a0-paid-1'), 'partially_refunded', 'partial refund handled');
-- customer and null-actor paths are blocked on reserve_refund/record_refund; webhooks use record_webhook_refund
select throws_ok($$select public.reserve_refund((select id from orders where idempotency_key = 'a0-paid-1'), 500, 'owner try', '00000000-0000-0000-0000-0000000000c1')$$, '42501', 'admin_required', 'order owner cannot reserve_refund directly');
select throws_ok($$select public.record_refund((select id from orders where idempotency_key = 'a0-paid-1'), 'rfnd_null', 700, 'processed', 'null try', null, false)$$, '42501', 'admin_required', 'null actor cannot call record_refund');
select lives_ok($$select public.record_webhook_refund((select id from orders where idempotency_key = 'a0-paid-1'), 'rfnd_sys', 700, 'processed', 'webhook', false)$$, 'system webhook sync via record_webhook_refund succeeds');

select * from finish();
rollback;
