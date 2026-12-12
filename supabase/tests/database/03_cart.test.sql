begin;
select plan(12);
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1','a@t.local'), ('00000000-0000-0000-0000-0000000000b2','b@t.local');
update inventory set quantity = 5 where variant_id = (select id from product_variants where sku = 'OXFORD-8');
update inventory set quantity = 0 where variant_id = (select id from product_variants where sku = 'OXFORD-9');

set local role anon; select set_config('request.jwt.claims','',true);
select throws_ok($$select * from cart_items$$, '42501', null, 'anon: cart_items denied');
select throws_ok($$select public.set_cart_item((select id from product_variants limit 1), 1)$$, '42501', null, 'anon cannot call set_cart_item');

reset role; set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}',true);
select is(public.set_cart_item((select id from product_variants where sku='OXFORD-8'), 2), 2, 'add creates line');
select is(public.set_cart_item((select id from product_variants where sku='OXFORD-8'), 3, true), 5, 'add increments to stock limit');
select throws_ok($$select public.set_cart_item((select id from product_variants where sku='OXFORD-8'), 1, true)$$, 'P0001', null, 'cannot exceed stock');
select throws_ok($$select public.set_cart_item((select id from product_variants where sku='OXFORD-9'), 1)$$, 'P0001', null, 'out-of-stock variant rejected');
select throws_ok($$insert into cart_items (user_id, variant_id, quantity) values ('00000000-0000-0000-0000-0000000000a1', (select id from product_variants limit 1), 1)$$, '42501', null, 'direct insert denied (must use function)');
select throws_ok($$update cart_items set quantity = 99$$, '42501', null, 'direct update denied');
select is((select count(*)::int from cart_items), 1, 'alice sees her line');

reset role; set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}',true);
select is((select count(*)::int from cart_items), 0, 'bob cannot see alice''s cart');
select is(public.set_cart_item((select id from product_variants where sku='OXFORD-8'), 0), 0, 'qty 0 on empty line is a no-op');
select lives_ok($$delete from cart_items$$, 'bob delete affects only his rows');

select * from finish();
rollback;
