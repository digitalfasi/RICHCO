begin;
select * from no_plan();
delete from public.refunds; delete from public.payments; delete from public.orders; delete from auth.users;
insert into auth.users (id, email, is_anonymous) values
  ('00000000-0000-0000-0000-0000000000c1', 'c1@t.local', false), ('00000000-0000-0000-0000-0000000000c2', 'c2@t.local', false),
  ('00000000-0000-0000-0000-0000000000e5', 's@t.local', false), ('00000000-0000-0000-0000-0000000000a1', 'a@t.local', false);
insert into user_roles values ('00000000-0000-0000-0000-0000000000e5', 'staff'), ('00000000-0000-0000-0000-0000000000a1', 'admin');
update inventory set quantity = 0, reserved = 0;
update inventory set quantity = 5 where variant_id = (select id from product_variants where sku = 'OXFORD-8');
update inventory set quantity = 3 where variant_id = (select id from product_variants where sku = 'DERBY-8');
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

create function pg_temp.cart(p_user uuid, p_sku text, p_qty int) returns void language sql as $$
  insert into cart_items (user_id, variant_id, quantity) values (p_user, (select id from product_variants where sku = p_sku), p_qty) on conflict (user_id, variant_id) do update set quantity = excluded.quantity; $$;
create function pg_temp.addr() returns jsonb language sql as $$ select '{"recipient_name":"A","phone":"9876543210","line1":"1 St","city":"Pune","state":"MH","postal_code":"411001"}'::jsonb $$;
create function pg_temp.inv(p_sku text, p_col text) returns int language plpgsql as $$ declare v int; begin execute format('select %I from inventory where variant_id = (select id from product_variants where sku = %L)', p_col, p_sku) into v; return v; end $$;

-- ===== quote =====
select pg_temp.cart('00000000-0000-0000-0000-0000000000c1', 'OXFORD-8', 2); select pg_temp.cart('00000000-0000-0000-0000-0000000000c1', 'DERBY-8', 1);
select is((public.cart_quote('00000000-0000-0000-0000-0000000000c1') ->> 'subtotal_paise')::int, 899900 * 2 + 849900, 'quote subtotal from DB prices');
select is((public.cart_quote('00000000-0000-0000-0000-0000000000c1') ->> 'shipping_paise')::int, 0, 'unset shipping policy => no invented charge');
select is(jsonb_array_length(public.cart_quote('00000000-0000-0000-0000-0000000000c1') -> 'issues'), 0, 'valid cart has no issues');
update settings set value = '50000' where key = 'shipping.flat_fee_paise';
select is((public.cart_quote('00000000-0000-0000-0000-0000000000c1') ->> 'shipping_paise')::int, 50000, 'configured flat fee applies');
update settings set value = '2000000' where key = 'shipping.free_threshold_paise';
select is((public.cart_quote('00000000-0000-0000-0000-0000000000c1') ->> 'shipping_paise')::int, 0, 'free-shipping threshold reached');
update settings set value = null where key in ('shipping.flat_fee_paise', 'shipping.free_threshold_paise');

-- ===== online-payment readiness gate (COD stays eligible) =====
update public.settings set value = 'false'::jsonb where key = 'payments.online_enabled';
select is((public.cart_quote('00000000-0000-0000-0000-0000000000c1') ->> 'online_eligible')::boolean, false, 'online disabled => online_eligible is false');
select is((public.cart_quote('00000000-0000-0000-0000-0000000000c1') ->> 'cod_eligible')::boolean, true, 'online disabled => cod_eligible remains true');
select throws_ok($$select public.create_order_from_cart('00000000-0000-0000-0000-0000000000c1', pg_temp.addr(), 'idem-online-disabled', 'c1@t.local', null, 'online')$$, 'P0001', 'payment_method_ineligible:online', 'online checkout rejected when online_enabled is false');
update public.settings set value = 'true'::jsonb where key = 'payments.online_enabled';
update public.settings set value = 'false'::jsonb where key = 'payments.online_provider_ready';
select throws_ok($$select public.create_order_from_cart('00000000-0000-0000-0000-0000000000c1', pg_temp.addr(), 'idem-online-unready', 'c1@t.local', null, 'online')$$, 'P0001', 'payment_method_ineligible:online', 'online checkout rejected when provider is not ready');
update public.settings set value = 'true'::jsonb where key = 'payments.online_provider_ready';

-- ===== create + reserve =====
select is((public.create_order_from_cart('00000000-0000-0000-0000-0000000000c1', pg_temp.addr(), 'idem-key-0001', 'c1@t.local', null) ->> 'replayed')::boolean, false, 'order created');
select is((select status::text from orders), 'pending_payment', 'new order awaits payment');
select is((select count(*)::int from order_items), 2, 'items snapshotted');
select is((select total_paise from orders), 899900 * 2 + 849900, 'total from server-side prices');
select is(pg_temp.inv('OXFORD-8', 'reserved'), 2, 'stock reserved'); select is(pg_temp.inv('OXFORD-8', 'quantity'), 5, 'on-hand unchanged until payment');
select is((public.create_order_from_cart('00000000-0000-0000-0000-0000000000c1', pg_temp.addr(), 'idem-key-0001', 'c1@t.local', null) ->> 'replayed')::boolean, true, 'same idempotency key returns the same order');
select is((select count(*)::int from orders), 1, 'no duplicate order'); select is(pg_temp.inv('OXFORD-8', 'reserved'), 2, 'no duplicate reservation');
select pg_temp.cart('00000000-0000-0000-0000-0000000000c2', 'OXFORD-8', 4);
select throws_ok($$select public.create_order_from_cart('00000000-0000-0000-0000-0000000000c2', pg_temp.addr(), 'idem-key-0002', 'c2@t.local', null)$$, 'P0001', null, 'cannot oversell reserved stock (3 left, wants 4)');
select throws_ok($$select public.create_order_from_cart('00000000-0000-0000-0000-0000000000e5', pg_temp.addr(), 'idem-key-0003', 's@t.local', null)$$, 'P0001', null, 'empty cart rejected');
select is((select count(*)::int from orders), 1, 'failed attempts create nothing');

-- ===== payment failure / success =====
select public.attach_provider_order((select id from orders), 'order_T1');
select is(public.mark_payment_failed('order_T1', 'pay_f1', 'BAD_REQUEST', 'card declined') ->> 'result', 'failed', 'failure recorded');
select is((select payment_status::text from orders), 'failed', 'order payment_status failed'); select is((select status::text from orders), 'pending_payment', 'order still payable');
select is(pg_temp.inv('OXFORD-8', 'quantity'), 5, 'failed payment deducts nothing'); select is(pg_temp.inv('OXFORD-8', 'reserved'), 2, 'reservation kept for retry');
select throws_ok($$select public.mark_order_paid('order_T1', 'pay_1', 1, 'card', true)$$, '22023', null, 'wrong amount rejected');
select is(pg_temp.inv('OXFORD-8', 'quantity'), 5, 'amount mismatch changed nothing');
select is(public.mark_order_paid('order_T1', 'pay_1', (select total_paise from orders), 'card', true) ->> 'result', 'paid', 'payment accepted');
select is((select status::text from orders), 'paid', 'order paid'); select is(pg_temp.inv('OXFORD-8', 'quantity'), 3, 'stock deducted'); select is(pg_temp.inv('OXFORD-8', 'reserved'), 0, 'reservation consumed');
select is((select count(*)::int from cart_items where user_id = '00000000-0000-0000-0000-0000000000c1'), 0, 'cart cleared after payment');
select is(public.mark_order_paid('order_T1', 'pay_1', (select total_paise from orders), 'card', false) ->> 'result', 'already_paid', 'duplicate payment event is a no-op');
select is(public.mark_order_paid('order_T1', 'pay_1', (select total_paise from orders), 'card', false) ->> 'result', 'already_paid', '...even repeatedly');
select is(pg_temp.inv('OXFORD-8', 'quantity'), 3, 'NO double deduction'); select is((select count(*)::int from inventory_adjustments where reason = 'order ' || (select order_number from orders where idempotency_key = 'idem-key-0001')), 2, 'one adjustment per line only');
select is(public.mark_order_paid('order_NOPE', 'pay_x', 1, 'card', true) ->> 'result', 'unknown_order', 'unknown provider order ignored');

-- ===== fulfilment =====
select throws_ok($$select public.update_order_status((select id from orders), 'delivered', null, null, null, null, null)$$, '22023', null, 'cannot skip to delivered');
select is(public.update_order_status((select id from orders), 'processing', '00000000-0000-0000-0000-0000000000e5', 'packing', null, null, null) ->> 'status', 'processing', 'paid -> processing');
select is(public.update_order_status((select id from orders), 'shipped', null, null, 'DTDC', 'AB123', null) ->> 'status', 'shipped', 'processing -> shipped');
select is((select tracking_number from orders), 'AB123', 'tracking stored');
select is(public.update_order_status((select id from orders), 'delivered', null, null, null, null, null) ->> 'status', 'delivered', 'shipped -> delivered');
select throws_ok($$select public.update_order_status((select id from orders), 'processing', null, null, null, null, null)$$, '22023', null, 'delivered is final');
select is((select count(*)::int from order_status_history), 5, 'history recorded each step');

-- ===== cancel unpaid / supersede / expiry / late payment =====
select pg_temp.cart('00000000-0000-0000-0000-0000000000c1', 'DERBY-8', 1);
select public.create_order_from_cart('00000000-0000-0000-0000-0000000000c1', pg_temp.addr(), 'idem-key-0010', 'c1@t.local', null);
select public.attach_provider_order((select id from orders where idempotency_key = 'idem-key-0010'), 'order_T2');
select is(pg_temp.inv('DERBY-8', 'reserved'), 1, 'second order reserves');
select public.create_order_from_cart('00000000-0000-0000-0000-0000000000c1', pg_temp.addr(), 'idem-key-0011', 'c1@t.local', null);
select is((select status::text from orders where idempotency_key = 'idem-key-0010'), 'cancelled', 'older unpaid order superseded');
select is(pg_temp.inv('DERBY-8', 'reserved'), 1, 'reservation moved, not duplicated');
select is(public.mark_order_paid('order_T2', 'pay_late', (select total_paise from orders where idempotency_key = 'idem-key-0010'), 'upi', true) ->> 'result', 'paid_after_cancel', 'late payment on a cancelled order is flagged');
select is((select refund_required from orders where idempotency_key = 'idem-key-0010'), true, 'refund required flag set');
select is(pg_temp.inv('DERBY-8', 'quantity'), 2, 'late payment did not deduct stock (still 2 after the first paid order)');
select is(public.cancel_unpaid_order((select id from orders where idempotency_key = 'idem-key-0011'), null, 'changed my mind') ->> 'status', 'cancelled', 'customer cancels unpaid order');
select is(pg_temp.inv('DERBY-8', 'reserved'), 0, 'reservation released');
select throws_ok($$select public.cancel_unpaid_order((select id from orders where idempotency_key = 'idem-key-0011'), null, 'again')$$, '22023', null, 'cannot cancel twice');
select pg_temp.cart('00000000-0000-0000-0000-0000000000c1', 'DERBY-8', 2);
select public.create_order_from_cart('00000000-0000-0000-0000-0000000000c1', pg_temp.addr(), 'idem-key-0012', 'c1@t.local', null);
update orders set created_at = now() - interval '2 hours' where idempotency_key = 'idem-key-0012';
select is(public.expire_unpaid_orders(30), 1, 'stale unpaid order expires'); select is(pg_temp.inv('DERBY-8', 'reserved'), 0, 'expiry released stock');
select is(public.expire_unpaid_orders(30), 0, 'expiry is idempotent');

-- ===== refund + restock (once) =====
select pg_temp.cart('00000000-0000-0000-0000-0000000000c2', 'OXFORD-8', 1);
select public.create_order_from_cart('00000000-0000-0000-0000-0000000000c2', pg_temp.addr(), 'idem-key-0020', 'c2@t.local', null);
select public.attach_provider_order((select id from orders where idempotency_key = 'idem-key-0020'), 'order_T3');
select public.mark_order_paid('order_T3', 'pay_3', (select total_paise from orders where idempotency_key = 'idem-key-0020'), 'card', true);
select is(pg_temp.inv('OXFORD-8', 'quantity'), 2, 'stock after 2nd paid order');
select is((public.record_refund((select id from orders where idempotency_key = 'idem-key-0020'), 'rfnd_1', (select total_paise from orders where idempotency_key = 'idem-key-0020'), 'processed', 'customer request', '00000000-0000-0000-0000-0000000000a1', true) ->> 'restocked')::boolean, true, 'full refund cancels + restocks');
select is(pg_temp.inv('OXFORD-8', 'quantity'), 3, 'stock restored');
select is((select payment_status::text from orders where idempotency_key = 'idem-key-0020'), 'refunded', 'payment_status refunded');
select lives_ok($$select public.record_refund((select id from orders where idempotency_key = 'idem-key-0020'), 'rfnd_1', (select total_paise from orders where idempotency_key = 'idem-key-0020'), 'processed', 'dup', '00000000-0000-0000-0000-0000000000a1', true)$$, 'duplicate refund event accepted');
select is(pg_temp.inv('OXFORD-8', 'quantity'), 3, 'duplicate refund event does NOT restock twice');
select is((select count(*)::int from refunds where provider_refund_id = 'rfnd_1'), 1, 'one refund row');

-- ===== refund reservations (no double refund) =====
select pg_temp.cart('00000000-0000-0000-0000-0000000000c2', 'DERBY-8', 1);
select public.create_order_from_cart('00000000-0000-0000-0000-0000000000c2', pg_temp.addr(), 'idem-key-0030', 'c2@t.local', null);
select public.attach_provider_order((select id from orders where idempotency_key = 'idem-key-0030'), 'order_T4');
select public.mark_order_paid('order_T4', 'pay_4', (select total_paise from orders where idempotency_key = 'idem-key-0030'), 'card', true);
select is((public.reserve_refund((select id from orders where idempotency_key = 'idem-key-0030'), 1000, 'part', '00000000-0000-0000-0000-0000000000a1') ->> 'amount_paise')::int, 1000, 'refund reserved');
select throws_ok($$select public.reserve_refund((select id from orders where idempotency_key = 'idem-key-0030'), (select total_paise from orders where idempotency_key = 'idem-key-0030'), 'whole', '00000000-0000-0000-0000-0000000000a1')$$, '22023', null, 'second reservation cannot exceed the remainder (no double refund)');
select is((public.reserve_refund((select id from orders where idempotency_key = 'idem-key-0030'), null, 'rest', '00000000-0000-0000-0000-0000000000a1') ->> 'amount_paise')::int, (select total_paise - 1000 from orders where idempotency_key = 'idem-key-0030'), 'remainder can be reserved exactly');
select throws_ok($$select public.reserve_refund((select id from orders where idempotency_key = 'idem-key-0030'), null, 'more', '00000000-0000-0000-0000-0000000000a1')$$, '22023', null, 'nothing left to reserve');
update refunds set created_at = now() - interval '20 minutes' where provider_refund_id like 'placeholder\_%';
select is(public.purge_stale_refund_placeholders(), 2, 'stale placeholders are purged');
select is((public.reserve_refund((select id from orders where idempotency_key = 'idem-key-0030'), null, 'again', '00000000-0000-0000-0000-0000000000a1') ->> 'amount_paise')::int, (select total_paise from orders where idempotency_key = 'idem-key-0030'), 'capacity is available again after purge');
select lives_ok($$select public.release_refund((select id from refunds where provider_refund_id like 'placeholder\_%' limit 1))$$, 'failed provider call releases the reservation');
select is((select count(*)::int from refunds where provider_refund_id like 'placeholder\_%'), 0, 'no placeholder left');

-- ===== payment-safe order superseding =====
select pg_temp.cart('00000000-0000-0000-0000-0000000000c2', 'OXFORD-8', 1);
select public.create_order_from_cart('00000000-0000-0000-0000-0000000000c2', pg_temp.addr(), 'idem-key-0040', 'c2@t.local', null);
select public.attach_provider_order((select id from orders where idempotency_key = 'idem-key-0040'), 'order_T5');
-- created (unpaid) payment can be superseded
select is((public.create_order_from_cart('00000000-0000-0000-0000-0000000000c2', pg_temp.addr(), 'idem-key-0041', 'c2@t.local', null) ->> 'replayed')::boolean, false, 'created payment order superseded by new checkout');
select is((select status::text from orders where idempotency_key = 'idem-key-0040'), 'cancelled', 'superseded created-payment order cancelled');
select is(pg_temp.inv('OXFORD-8', 'reserved'), 1, 'reservation moved cleanly on created-payment supersede');
-- failed payment can be superseded
select public.attach_provider_order((select id from orders where idempotency_key = 'idem-key-0041'), 'order_T5b');
select public.mark_payment_failed('order_T5b', 'pay_f5b', 'BAD_REQUEST', 'declined');
select is((public.create_order_from_cart('00000000-0000-0000-0000-0000000000c2', pg_temp.addr(), 'idem-key-0042', 'c2@t.local', null) ->> 'replayed')::boolean, false, 'failed payment order superseded by new checkout');
select is((select status::text from orders where idempotency_key = 'idem-key-0041'), 'cancelled', 'superseded failed-payment order cancelled');
select is(pg_temp.inv('OXFORD-8', 'reserved'), 1, 'reservation moved cleanly on failed-payment supersede');
-- authorized payment blocks superseding
select public.attach_provider_order((select id from orders where idempotency_key = 'idem-key-0042'), 'order_T6');
update payments set status = 'authorized' where provider_order_id = 'order_T6';
select throws_ok($$select public.create_order_from_cart('00000000-0000-0000-0000-0000000000c2', pg_temp.addr(), 'idem-key-0043', 'c2@t.local', null)$$, '22023', 'payment_in_progress', 'authorized payment blocks superseding checkout');
select is((select status::text from orders where idempotency_key = 'idem-key-0042'), 'pending_payment', 'order with authorized payment stays pending_payment');
select is((select status::text from payments where provider_order_id = 'order_T6'), 'authorized', 'payment stays authorized');
select is(pg_temp.inv('OXFORD-8', 'reserved'), 1, 'reservation preserved for authorized payment');
select is((select count(*)::int from orders where idempotency_key = 'idem-key-0043'), 0, 'rejected checkout creates no new order');
-- captured payment blocks superseding
update payments set status = 'captured' where provider_order_id = 'order_T6';
select throws_ok($$select public.create_order_from_cart('00000000-0000-0000-0000-0000000000c2', pg_temp.addr(), 'idem-key-0044', 'c2@t.local', null)$$, '22023', 'payment_in_progress', 'captured payment blocks superseding checkout');
select is((select status::text from orders where idempotency_key = 'idem-key-0042'), 'pending_payment', 'order with captured payment stays pending_payment');
select is((select status::text from payments where provider_order_id = 'order_T6'), 'captured', 'payment stays captured');
select is(pg_temp.inv('OXFORD-8', 'reserved'), 1, 'reservation preserved for captured payment');
select is((select count(*)::int from orders where idempotency_key = 'idem-key-0044'), 0, 'rejected checkout creates no new order');
-- settle T6 and verify single stock deduction
select is(public.mark_order_paid('order_T6', 'pay_6', (select total_paise from orders where idempotency_key = 'idem-key-0042'), 'card', true) ->> 'result', 'paid', 'protected order settles cleanly');
select is(pg_temp.inv('OXFORD-8', 'quantity'), 2, 'single stock deduction after protected settlement');
select is(pg_temp.inv('OXFORD-8', 'reserved'), 0, 'reservation cleared after protected settlement');

-- ===== security =====
set local role authenticated; select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);
select ok((select count(*) from orders) >= 3 and (select bool_and(user_id = '00000000-0000-0000-0000-0000000000c1') from orders), 'customer sees only their own orders');
select ok((select count(*) from order_items) > 0, 'customer sees their order items');
select is((select count(*)::int from payments), 0, 'customers cannot read payment records');
select throws_ok($$select public.create_order_from_cart('00000000-0000-0000-0000-0000000000c1', '{}'::jsonb, 'idem-key-9999', null, null)$$, '42501', null, 'customers cannot call order functions');
select throws_ok($$select public.mark_order_paid('order_T1', 'x', 1, 'x', true)$$, '42501', null, 'customers cannot mark orders paid');
select throws_ok($$update orders set status = 'paid'$$, '42501', null, 'customers cannot update orders');
select throws_ok($$insert into orders (user_id, subtotal_paise, total_paise, shipping_address) values ('00000000-0000-0000-0000-0000000000c1', 1, 1, '{}')$$, '42501', null, 'customers cannot insert orders');
reset role; set local role authenticated; select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c2","role":"authenticated"}', true);
select ok((select bool_and(user_id = '00000000-0000-0000-0000-0000000000c2') from orders), 'another customer sees only theirs');
reset role; set local role authenticated; select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e5","role":"authenticated"}', true);
select ok((select count(*) from orders) >= 4, 'staff see all orders'); select ok((select count(*) from payments) >= 1, 'staff see payments');
select is((select count(*)::int from payment_webhook_events), 0, 'staff cannot read webhook payloads (admin only)');
select throws_ok($$update orders set status = 'shipped'$$, '42501', null, 'staff cannot bypass the state machine with direct updates');
reset role; set local role anon; select set_config('request.jwt.claims', '', true);
select throws_ok($$select * from orders$$, '42501', null, 'anon cannot read orders');
reset role;
select throws_ok($$update orders set total_paise = total_paise + 1 where idempotency_key = 'idem-key-0001'$$, '23514', null, 'total must equal subtotal + shipping - discount');
select * from finish();
rollback;