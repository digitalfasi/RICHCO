begin;
select * from no_plan();
delete from public.refunds; delete from public.payments; delete from public.orders; delete from auth.users;
insert into auth.users (id, email, is_anonymous) values
  ('00000000-0000-0000-0000-0000000000a0', null, true),
  ('00000000-0000-0000-0000-0000000000c1', 'c1@t.local', false),
  ('00000000-0000-0000-0000-0000000000c2', 'c2@t.local', false);
update inventory set quantity = 0, reserved = 0;
update inventory set quantity = 5 where variant_id = (select id from product_variants where sku = 'OXFORD-8');
update inventory set quantity = 3 where variant_id = (select id from product_variants where sku = 'DERBY-8');
insert into cart_items (user_id, variant_id, quantity) values
  ('00000000-0000-0000-0000-0000000000a0', (select id from product_variants where sku = 'OXFORD-8'), 4),
  ('00000000-0000-0000-0000-0000000000a0', (select id from product_variants where sku = 'OXFORD-9'), 1),
  ('00000000-0000-0000-0000-0000000000a0', (select id from product_variants where sku = 'DERBY-8'), 2),
  ('00000000-0000-0000-0000-0000000000c1', (select id from product_variants where sku = 'OXFORD-8'), 3);
insert into wishlist_items (user_id, product_id) values
  ('00000000-0000-0000-0000-0000000000a0', (select id from products where slug = 'the-oxford')),
  ('00000000-0000-0000-0000-0000000000a0', (select id from products where slug = 'the-derby')),
  ('00000000-0000-0000-0000-0000000000c1', (select id from products where slug = 'the-oxford'));

-- ===== merge =====
select is(public.merge_guest_into_user('00000000-0000-0000-0000-0000000000a0', '00000000-0000-0000-0000-0000000000c1'),
  '{"merged":2,"capped":1,"dropped":1,"wishlist_added":1}'::jsonb, 'merge: duplicates summed+capped to stock, sold-out dropped, wishlist deduped');
select is((select quantity from cart_items where user_id = '00000000-0000-0000-0000-0000000000c1' and variant_id = (select id from product_variants where sku='OXFORD-8')), 5, 'duplicate line capped at available stock (never oversell)');
select is((select quantity from cart_items where user_id = '00000000-0000-0000-0000-0000000000c1' and variant_id = (select id from product_variants where sku='DERBY-8')), 2, 'new line preserved');
select is((select count(*)::int from cart_items where user_id = '00000000-0000-0000-0000-0000000000c1'), 2, 'sold-out line not copied');
select is((select count(*)::int from wishlist_items where user_id = '00000000-0000-0000-0000-0000000000c1'), 2, 'wishlist merged without duplicates');
select is((select count(*)::int from cart_items where user_id = '00000000-0000-0000-0000-0000000000a0') + (select count(*)::int from wishlist_items where user_id = '00000000-0000-0000-0000-0000000000a0'), 0, 'guest rows cleared');
select is(public.merge_guest_into_user('00000000-0000-0000-0000-0000000000a0', '00000000-0000-0000-0000-0000000000c1'),
  '{"merged":0,"capped":0,"dropped":0,"wishlist_added":0}'::jsonb, 'retry is a no-op (idempotent)');
select is((select quantity from cart_items where user_id = '00000000-0000-0000-0000-0000000000c1' and variant_id = (select id from product_variants where sku='OXFORD-8')), 5, 'retry did not double quantities');
select throws_ok($$select public.merge_guest_into_user('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000c1')$$, '22023', null, 'a real customer cannot be merged as a guest');
select is(public.merge_guest_into_user('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000c1') ->> 'skipped', 'same_user', 'same id is skipped');

-- only the service role may call it
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c2","role":"authenticated"}', true);
select throws_ok($$select public.merge_guest_into_user('00000000-0000-0000-0000-0000000000a0', '00000000-0000-0000-0000-0000000000c2')$$, '42501', null, 'customers cannot call merge directly');
reset role; set local role anon;
select throws_ok($$select public.merge_guest_into_user('00000000-0000-0000-0000-0000000000a0', '00000000-0000-0000-0000-0000000000c2')$$, '42501', null, 'anon cannot call merge');

-- ===== addresses =====
reset role; set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);
insert into addresses (user_id, recipient_name, phone, line1, city, state, postal_code) values ('00000000-0000-0000-0000-0000000000c1', 'A', '9876543210', '1 St', 'Pune', 'MH', '411001');
select is((select is_default from addresses), true, 'first address becomes default');
insert into addresses (user_id, recipient_name, phone, line1, city, state, postal_code, is_default) values ('00000000-0000-0000-0000-0000000000c1', 'B', '9876543210', '2 St', 'Pune', 'MH', '411001', true);
select is((select count(*)::int from addresses where is_default), 1, 'only one default after switching');
select is((select recipient_name from addresses where is_default), 'B', 'new default is B');
delete from addresses where recipient_name = 'B';
select is((select recipient_name from addresses where is_default), 'A', 'deleting the default promotes another');
select throws_ok($$insert into addresses (user_id, recipient_name, phone, line1, city, state, postal_code) values ('00000000-0000-0000-0000-0000000000c2', 'X', '9876543210', '1', 'x', 'x', '411001')$$, '42501', null, 'cannot add an address for another user');
select throws_ok($$insert into addresses (user_id, recipient_name, phone, line1, city, state, postal_code) values ('00000000-0000-0000-0000-0000000000c1', 'X', '123', '1', 'x', 'x', '411001')$$, '23514', null, 'invalid phone rejected');
select throws_ok($$insert into addresses (user_id, recipient_name, phone, line1, city, state, postal_code) values ('00000000-0000-0000-0000-0000000000c1', 'X', '9876543210', '1', 'x', 'x', '41')$$, '23514', null, 'invalid PIN rejected');
do $$ begin for i in 1..9 loop insert into addresses (user_id, recipient_name, phone, line1, city, state, postal_code) values ('00000000-0000-0000-0000-0000000000c1', 'N' || i, '9876543210', 'l', 'c', 's', '411001'); end loop; end $$;
select throws_ok($$insert into addresses (user_id, recipient_name, phone, line1, city, state, postal_code) values ('00000000-0000-0000-0000-0000000000c1', 'Over', '9876543210', 'l', 'c', 's', '411001')$$, '22023', null, '11th address rejected');

reset role; set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c2","role":"authenticated"}', true);
select is((select count(*)::int from addresses), 0, 'other customer sees none of c1 addresses');
update addresses set recipient_name = 'hacked';
delete from addresses;
select is((select count(*)::int from profiles), 1, 'customer sees only their profile');
select throws_ok($$update profiles set id = '00000000-0000-0000-0000-0000000000c1'$$, '42501', null, 'cannot hijack another profile id');
select throws_ok($$insert into user_roles (user_id, role) values ('00000000-0000-0000-0000-0000000000c2', 'admin')$$, '42501', null, 'customer cannot grant themselves a role');
reset role;
select is((select count(*)::int from addresses where recipient_name = 'hacked') + (select count(*)::int from addresses where user_id = '00000000-0000-0000-0000-0000000000c1'), 10, 'c1 addresses untouched by c2 update/delete attempts');
select * from finish();
rollback;
