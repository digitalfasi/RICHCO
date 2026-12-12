begin;
select plan(29);

-- RLS enabled everywhere
select is((select count(*)::int from pg_tables t join pg_class c on c.relname = t.tablename and c.relnamespace = 'public'::regnamespace
           where t.schemaname = 'public' and not c.relrowsecurity), 0, 'every public table has RLS enabled');

-- seed verification against V23
select is((select count(*)::int from products where is_demo), 10, '10 demo products seeded');
select is((select count(*)::int from products where is_demo and gender = 'men'), 5, '5 men demo products');
select is((select count(*)::int from products where gender = 'women'), 5, '5 women products');
select is((select price_paise from products where slug = 'the-oxford'), 899900, 'Oxford = Rs 8,999 in paise');
select is((select price_paise from products where slug = 'the-chelsea'), 1099900, 'Chelsea = Rs 10,999 in paise');
select is((select count(*)::int from products where price_paise <= 0 or price_paise % 100 <> 0), 0, 'every price is a positive whole-rupee amount in paise (independent of admin price edits)');
select is((select count(*)::int from product_images i join products p on p.id = i.product_id where p.is_demo), 40, '40 demo image rows (10 x 4)');
select is((select count(*)::int from products p where p.is_demo and (select count(*) from product_images i where i.product_id = p.id and i.is_hero) <> 1), 0, 'one hero per demo product');
select is((select storage_path from product_images where is_hero and product_id = (select id from products where slug = 'the-loafer')), 'the-loafer-view-2.jpg', 'Loafer hero is view-2 (V23)');
select is((select storage_path from product_images where is_hover and product_id = (select id from products where slug = 'the-court')), 'the-court-view-1.jpg', 'Court hover is view-1 (V23)');
select is((select count(*)::int from product_variants v join products p on p.id = v.product_id where p.is_demo), 57, '57 demo variants (sizes) seeded');
select is((select array_agg(size_label order by size_label) from product_variants where product_id = (select id from products where slug = 'the-elevate')), array['4','5','6','7','8'], 'Elevate sizes 4-8');
select is(
  (select count(*)::int from product_variants v
   where not exists (select 1 from inventory i where i.variant_id = v.id))
  +
  (select count(*)::int from inventory i
   where not exists (select 1 from product_variants v where v.id = i.variant_id)),
  0,
  'every variant has exactly one inventory row and no orphan inventory exists'
);
select is(
  (select count(*)::int from inventory i
   where i.quantity <> 0
   and not exists (
     select 1 from inventory_adjustments a
     where a.variant_id = i.variant_id
   )),
  0,
  'every non-zero inventory row has an inventory_adjustments audit record'
);

-- constraints
select throws_ok($$insert into products (slug,name,gender,price_paise) values ('x-neg','X','men',-1)$$, '23514', null, 'negative price rejected');
select throws_ok($$insert into products (slug,name,gender,price_paise) values ('the-oxford','X','men',100)$$, '23505', null, 'duplicate slug rejected');
select throws_ok($$insert into products (slug,name,gender,price_paise) values ('Bad Slug','X','men',100)$$, '23514', null, 'bad slug rejected');
select throws_ok($$insert into product_collections (product_id,collection_id) values ((select id from products limit 1),gen_random_uuid())$$, '23503', null, 'FK: product_collections needs a real collection');
select throws_ok($$insert into product_variants (product_id,sku,size_label) values ((select id from products where slug='the-oxford'),'OXFORD-6','6')$$, '23505', null, 'duplicate SKU rejected');
select throws_ok($$insert into product_variants (product_id,sku,size_label) values (gen_random_uuid(),'ZZ-1','1')$$, '23503', null, 'FK: variant needs product');
select throws_ok($$insert into product_images (product_id,storage_path,position,is_hero) values ((select id from products where slug='the-oxford'),'extra.jpg',9,true)$$, '23505', null, 'second hero image rejected');
select throws_ok($$update inventory set quantity = -1 where variant_id = (select id from product_variants limit 1)$$, '23514', null, 'negative stock rejected');
select throws_ok($$update inventory set quantity = 1, reserved = 2 where variant_id = (select id from product_variants limit 1)$$, '23514', null, 'reserved > quantity rejected');
select throws_ok($$insert into settings (key,value,description) values ('BadKey',null,'x')$$, '23514', null, 'bad settings key rejected');

-- cascade
select lives_ok($$delete from products where slug = 'the-aura'$$, 'product delete succeeds');
select is((select count(*)::int from product_variants where sku like 'AURA-%'), 0, 'variants cascade-deleted');
select is((select count(*)::int from inventory i where not exists (select 1 from product_variants v where v.id = i.variant_id)), 0, 'no orphan inventory');

-- settings defaults: unconfirmed policies are null, not guessed
select is((select value from settings where key = 'shipping.free_threshold_paise'), null::jsonb, 'free-shipping threshold not hardcoded');

select * from finish();
rollback;
