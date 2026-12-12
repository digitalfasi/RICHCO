begin;
select plan(45);

-- clean slate inside this rolled-back transaction (local DB may hold dev guests/stock)
delete from public.refunds; delete from public.payments; delete from public.orders; delete from auth.users;
update inventory set quantity = 0, reserved = 0;
-- fixtures (as postgres)
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'alice@test.local'),
  ('00000000-0000-0000-0000-0000000000b2', 'bob@test.local'),
  ('00000000-0000-0000-0000-0000000000ad', 'admin@test.local');
insert into user_roles (user_id, role) values ('00000000-0000-0000-0000-0000000000ad', 'admin');
insert into addresses (user_id, recipient_name, phone, line1, city, state, postal_code)
  values ('00000000-0000-0000-0000-0000000000a1', 'Alice', '9876543210', '1 Main', 'Pune', 'MH', '411001'),
         ('00000000-0000-0000-0000-0000000000b2', 'Bob',   '9876543211', '2 Main', 'Pune', 'MH', '411001');
insert into wishlist_items (user_id, product_id) values ('00000000-0000-0000-0000-0000000000a1', (select id from products where slug='the-oxford'));
update products set status = 'draft' where slug = 'the-derby';
update settings set is_public = false where key = 'returns.enabled';

select is((select count(*)::int from profiles), 3, 'signup trigger created profiles');

-- ===== ANON =====
set local role anon;
select set_config('request.jwt.claims', '', true);
select is((select count(*)::int from products where slug in ('the-oxford', 'the-derby')), 1, 'anon sees only published products, not draft the-derby');
select is((select count(*)::int from product_variants where sku like 'DERBY-%'), 0, 'anon sees no variants of draft the-derby');
select is((select count(*)::int from product_images where product_id = (select id from products where slug='the-oxford')), 4, 'anon reads images');
select is((select count(*)::int from settings where not is_public), 0, 'anon cannot read private settings');
select ok((select count(*) from settings) > 0, 'anon can read public settings');
select throws_ok($$select * from profiles$$, '42501', null, 'anon: profiles denied');
select throws_ok($$select * from addresses$$, '42501', null, 'anon: addresses denied');
select throws_ok($$select * from inventory$$, '42501', null, 'anon: raw inventory denied');
select throws_ok($$select * from audit_logs$$, '42501', null, 'anon: audit logs denied');
select throws_ok($$select * from user_roles$$, '42501', null, 'anon: roles denied');
select throws_ok($$select * from wishlist_items$$, '42501', null, 'anon: wishlist denied');
select throws_ok($$update products set price_paise = 1$$, '42501', null, 'anon cannot update products');
select throws_ok($$update settings set value = '1'$$, '42501', null, 'anon cannot update settings');
select ok((select count(*) from public.variant_availability va join public.product_variants v on v.id = va.variant_id where v.sku like 'OXFORD-%') > 0 and (select count(*) from public.variant_availability va join public.product_variants v on v.id = va.variant_id where v.sku like 'DERBY-%') = 0, 'anon reads availability view (published only, no quantities)');
select throws_ok($$select public.adjust_inventory((select id from product_variants limit 1), 5, 'x')$$, '42501', null, 'anon cannot call adjust_inventory');

-- ===== CUSTOMER alice =====
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select is((select count(*)::int from addresses), 1, 'alice sees only her address');
select is((select count(*)::int from profiles), 1, 'alice sees only her profile');
select is((select count(*)::int from wishlist_items), 1, 'alice sees her wishlist');
select is((select count(*)::int from user_roles), 0, 'alice sees no roles');
select is((select count(*)::int from audit_logs), 0, 'alice sees no audit logs');
select is((select count(*)::int from inventory), 0, 'alice cannot read raw inventory');
select is((select count(*)::int from settings where not is_public), 0, 'alice cannot read private settings');
select throws_ok($$insert into addresses (user_id,recipient_name,phone,line1,city,state,postal_code) values ('00000000-0000-0000-0000-0000000000b2','X','9876543210','x','x','x','411001')$$, '42501', null, 'alice cannot create address for bob');
select lives_ok($$update products set price_paise = 1 where slug='the-oxford'$$,'alice price update is silently filtered by RLS (0 rows)');
select is((select price_paise from (select price_paise from products where slug='the-oxford') s), 899900, 'price unchanged');
select throws_ok($$insert into user_roles (user_id, role) values ('00000000-0000-0000-0000-0000000000a1','admin')$$, '42501', null, 'alice cannot grant herself admin');
select throws_ok($$select public.adjust_inventory((select id from product_variants limit 1), 5, 'x')$$, '42501', null, 'alice cannot adjust inventory');
select throws_ok($$update profiles set id = '00000000-0000-0000-0000-0000000000b2'$$, '42501', null, 'alice cannot change profile id (column grant)');

-- ===== ADMIN =====
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000ad","role":"authenticated"}', true);
select is((select count(*)::int from products where slug in ('the-oxford', 'the-derby')), 2, 'admin sees inactive products too');
select is((select count(*)::int from addresses), 2, 'admin can read addresses (support)');
select lives_ok($$update products set price_paise = 900000 where slug='the-oxford'$$, 'admin can update price');
select is((select price_paise from products where slug='the-oxford'), 900000, 'admin price change persisted');
select ok((select count(*) from audit_logs where table_name='products' and action='UPDATE') >= 1, 'price change audited');
select lives_ok($$update settings set value = '9900' where key = 'shipping.flat_fee_paise'$$, 'admin can update settings');
select is((select value from settings where key='shipping.flat_fee_paise'), '9900'::jsonb, 'setting persisted');
select ok((select updated_by from settings where key='shipping.flat_fee_paise') = '00000000-0000-0000-0000-0000000000ad', 'setting updated_by stamped');
select throws_ok($$delete from settings where key='store.currency'$$, '42501', null, 'admin cannot delete settings via API');
select is((select public.adjust_inventory((select id from product_variants where sku='OXFORD-6'), 10, 'initial stock')), 10, 'admin adjust_inventory returns new qty');
select is((select count(*)::int from inventory_adjustments where reason='initial stock'), 1, 'adjustment logged');
select throws_ok($$select public.adjust_inventory((select id from product_variants where sku='OXFORD-6'), -11, 'oversell')$$, '23514', null, 'cannot drive stock negative');
select throws_ok($$select public.adjust_inventory(gen_random_uuid(), 1, 'x')$$, 'P0001', null, 'unknown variant rejected');
select ok((select quantity from inventory where variant_id=(select id from product_variants where sku='OXFORD-6')) = 10, 'stock intact after failed oversell');

-- public availability reflects stock (as anon)
reset role; set local role anon; select set_config('request.jwt.claims', '', true);
select is((select in_stock from variant_availability where variant_id=(select id from product_variants where sku='OXFORD-6')), true, 'availability shows in-stock');
select is((select in_stock from variant_availability where variant_id=(select id from product_variants where sku='OXFORD-7')), false, 'availability shows out-of-stock');

select * from finish();
rollback;
