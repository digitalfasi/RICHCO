begin;
select * from no_plan();

-- clean slate inside this rolled-back transaction
delete from public.refunds; delete from public.payments; delete from public.orders; delete from auth.users;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000ad', 'admin@t.local'),
  ('00000000-0000-0000-0000-0000000000e5', 'staff@t.local'),
  ('00000000-0000-0000-0000-0000000000c1', 'cust@t.local');
insert into user_roles (user_id, role) values ('00000000-0000-0000-0000-0000000000ad', 'admin'), ('00000000-0000-0000-0000-0000000000e5', 'staff');
insert into pages (slug, title, sections, status) values
  ('t-live', 'Live', '[{"type":"title_block","kicker":"k"}]', 'published'),
  ('t-draft', 'Draft', '[]', 'draft');
insert into banners (placement, message, status, starts_at) values
  ('topbar_left', 'now', 'published', now() - interval '1 hour'),
  ('topbar_left', 'future', 'published', now() + interval '1 day'),
  ('topbar_left', 'hidden', 'draft', null);
insert into journal_articles (slug, title, status) values ('t-art-pub', 'P', 'published'), ('t-art-draft', 'D', 'draft');

-- ===== ANON: only published / in-schedule content =====
set local role anon; select set_config('request.jwt.claims', '', true);
select is((select count(*)::int from pages where slug like 't-%'), 1, 'anon sees only published pages');
select is((select count(*)::int from banners where placement = 'topbar_left' and message in ('now', 'future', 'hidden')), 1, 'anon sees only published, in-schedule banners');
select is((select count(*)::int from journal_articles where slug like 't-%'), 1, 'anon sees only published articles');
select ok((select count(*) from media_assets) > 0, 'anon can read media metadata');
select throws_ok($$insert into pages (slug, title) values ('t-anon', 'x')$$, '42501', null, 'anon cannot create pages');
select throws_ok($$select * from content_drafts$$, '42501', null, 'anon cannot read drafts');
select throws_ok($$update banners set message = 'x'$$, '42501', null, 'anon cannot edit banners');
select throws_ok($$select public.admin_save_product('{"slug":"t-a","name":"A","gender":"men","price_paise":100}'::jsonb)$$, '42501', null, 'anon cannot call admin_save_product');

-- ===== CUSTOMER =====
reset role; set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);
select throws_ok($$insert into pages (slug, title) values ('t-c', 'x')$$, '42501', null, 'customer cannot create pages');
select is((select count(*)::int from content_drafts), 0, 'customer sees no drafts');
select throws_ok($$select public.admin_save_draft('page', (select id from pages where slug='t-live'), '{}'::jsonb, 1)$$, '42501', null, 'customer cannot save drafts');
select throws_ok($$select public.admin_save_product('{"slug":"t-c","name":"A","gender":"men","price_paise":100}'::jsonb)$$, '42501', null, 'customer cannot save products');
select throws_ok($$select public.admin_publish_page((select id from pages where slug='t-live'), 1)$$, '42501', null, 'customer cannot publish pages');
select throws_ok($$select public.admin_archive_demo_content()$$, '42501', null, 'customer cannot archive demo content');
select throws_ok($$insert into media_assets (bucket, path) values ('site-media', 'cms/x.png')$$, '42501', null, 'customer cannot add media');
select is((select count(*)::int from settings where staff_editable and key = 'contact.hours'), 1, 'customer can read public staff-editable setting');
update settings set value = '"hacked"' where key = 'contact.hours';
select isnt((select value from settings where key = 'contact.hours'), '"hacked"'::jsonb, 'customer update of a setting is filtered by RLS');

-- ===== STAFF =====
reset role; set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e5","role":"authenticated"}', true);
select is(public.is_staff(), true, 'staff is_staff');
select is(public.is_admin(), false, 'staff is not admin');
select is((select count(*)::int from pages where slug like 't-%'), 2, 'staff sees draft pages too');
select lives_ok($$select public.admin_save_product('{"slug":"t-boot","name":"Boot","gender":"men","price_paise":100000}'::jsonb)$$, 'staff creates a product');
select is((select status::text from products where slug = 't-boot'), 'draft', 'new product starts as draft');
select throws_ok($$select public.admin_set_product_status((select id from products where slug='t-boot'), 'published', 1)$$, '22023', null, 'cannot publish incomplete product');
select lives_ok($$select public.admin_save_product(jsonb_build_object('id',(select id from products where slug='t-boot'),'slug','t-boot','name','Boot','gender','men','price_paise',100000,
   'collection_ids', jsonb_build_array((select id from collections where slug='formal')),
   'images', jsonb_build_array(jsonb_build_object('storage_path','the-oxford-view-1.jpg','is_hero',true,'is_card',true,'is_hover',true)),
   'variants', jsonb_build_array(jsonb_build_object('size_label','8','sku','TBOOT-8','quantity',4))), 1)$$, 'staff completes the product');
select is((select version from products where slug = 't-boot'), 2, 'version incremented by the save');
select is((select quantity from inventory where variant_id = (select id from product_variants where sku='TBOOT-8')), 4, 'inventory set through the save');
select is((select count(*)::int from inventory_adjustments where reason = 'admin product save' and variant_id = (select id from product_variants where sku = 'TBOOT-8')), 1, 'stock change logged');
select throws_ok($$select public.admin_save_product(jsonb_build_object('id',(select id from products where slug='t-boot'),'slug','t-boot','name','Stale','gender','men','price_paise',1), 1)$$, '40001', null, 'stale version rejected (optimistic lock)');
select is((select name from products where slug = 't-boot'), 'Boot', 'stale save changed nothing');
select throws_ok($$update products set name = 'Direct stale', version = 1 where slug = 't-boot'$$, '40001', null, 'trigger rejects stale direct updates too');
select lives_ok($$select public.admin_set_product_status((select id from products where slug='t-boot'), 'published', 2)$$, 'complete product can be published');
select is((select published_at is not null from products where slug = 't-boot'), true, 'published_at stamped');

-- atomicity: a failing save (duplicate SKU on a 2nd variant) leaves NO partial product behind
select throws_ok($$select public.admin_save_product('{"slug":"t-atomic","name":"Atomic","gender":"men","price_paise":100,
  "variants":[{"size_label":"7","sku":"TATOM-7"},{"size_label":"8","sku":"TBOOT-8"}]}'::jsonb)$$, '23505', null, 'failing save raises');
select is((select count(*)::int from products where slug = 't-atomic'), 0, 'failed save is fully rolled back (no partial product)');
select is((select count(*)::int from product_variants where sku = 'TATOM-7'), 0, 'no orphan variant from failed save');

-- sections validated by the database itself
select throws_ok($$insert into pages (slug, title, sections) values ('t-bad', 'x', '[{"type":"evil"}]')$$, '23514', null, 'invalid section type rejected by CHECK');
select throws_ok($$insert into pages (slug, title, sections) values ('t-bad2', 'x', '{"type":"hero"}')$$, '23514', null, 'non-array sections rejected');
select throws_ok($$select public.admin_publish_page((select id from pages where slug='t-draft'), 1)$$, '22023', null, 'publishing without a saved draft is rejected');
select lives_ok($$select public.admin_save_draft('page', (select id from pages where slug='t-live'), '{"title":"Draft title"}'::jsonb, 1)$$, 'staff saves a draft');
select is((select title from pages where slug='t-live'), 'Live', 'draft does not change the live page');
select is((select count(*)::int from content_drafts), 1, 'draft stored in staff-only table');
select throws_ok($$select public.admin_save_draft('page', (select id from pages where slug='t-live'), '{}'::jsonb, 1)$$, '40001', null, 'stale draft save rejected');
select lives_ok($$select public.admin_publish_page((select id from pages where slug='t-live'), 2)$$, 'publish copies the draft live');
select is((select title from pages where slug='t-live'), 'Draft title', 'published title updated');
select is((select count(*)::int from content_drafts), 0, 'draft consumed');

-- settings: whitelisted keys only
select lives_ok($$update settings set value = '"9-5"' where key = 'contact.hours'$$, 'staff edits an editable setting');
select is((select value from settings where key = 'contact.hours'), '"9-5"'::jsonb, 'editable setting changed');
update settings set value = '99900' where key = 'shipping.flat_fee_paise';
select is((select value from settings where key = 'shipping.flat_fee_paise'), null::jsonb, 'staff cannot change restricted (shipping) setting - filtered by RLS');
select throws_ok($$update settings set is_public = false where key = 'contact.hours'$$, '42501', null, 'staff cannot change setting metadata');
select throws_ok($$update settings set value = '[1]' where key = 'contact.hours'$$, '22023', null, 'setting value type validated');

-- roles / security
select throws_ok($$insert into user_roles (user_id, role) values ('00000000-0000-0000-0000-0000000000c1', 'admin')$$, '42501', null, 'staff cannot grant roles');
select throws_ok($$delete from user_roles$$, '42501', null, 'staff cannot revoke roles');
select is((select count(*)::int from audit_logs), 0, 'staff cannot read audit logs');
select throws_ok($$select public.admin_archive_demo_content()$$, '42501', null, 'staff cannot archive demo content');

-- ===== ADMIN =====
reset role; set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000ad","role":"authenticated"}', true);
select ok((select count(*) from audit_logs where table_name = 'products' and action = 'INSERT') >= 1, 'admin can read audit log (staff product creation recorded)');
select lives_ok($$update settings set value = '99900' where key = 'shipping.flat_fee_paise'$$, 'admin edits restricted setting');
select throws_ok($$update settings set value = '"abc"' where key = 'shipping.flat_fee_paise'$$, '22023', null, 'admin value validated (paise must be integer)');
select throws_ok($$update settings set value = '150' where key = 'tax.gst_rate_percent'$$, '22023', null, 'percent must be 0-100');
create temp table pg_temp.img_before as select count(*)::int as cnt from product_images;
select is((select (public.admin_archive_demo_content() ->> 'products')::int), 10, 'admin archives all 10 demo products');
select is((select count(*)::int from products where status = 'archived'), 10, 'demo products archived');
select is((select status::text from products where slug = 't-boot'), 'published', 'non-demo product untouched by demo archive');
select is((select count(*)::int from products where is_demo and status <> 'archived'), 0, 'no demo product left active');
select is((select count(*)::int from product_images), (select cnt from pg_temp.img_before), 'archiving deletes nothing (images intact)');

-- ===== ANON again: archived demo disappears from the public =====
reset role; set local role anon; select set_config('request.jwt.claims', '', true);
select is((select count(*)::int from products where is_demo or slug = 't-boot'), 1, 'public now sees only the real (non-demo) published product');
select ok((select count(*) from public.variant_availability va join public.product_variants v on v.id = va.variant_id where v.sku = 'TBOOT-8') = 1 and (select count(*) from public.variant_availability va join public.product_variants v on v.id = va.variant_id where v.sku like 'OXFORD-%') = 0, 'availability view follows publication');

select * from finish();
rollback;
