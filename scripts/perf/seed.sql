-- SYNTHETIC LOAD DATA for local performance tests only (all rows prefixed perf-). Remove with scripts/perf/cleanup.sql.
insert into products (slug, name, gender, style, color, description, price_paise, status, published_at, sort_order, is_demo)
select 'perf-' || g, 'Perf Shoe ' || g, (array['men','women'])[1 + g % 2]::gender_t, 'Style ' || (g % 12), (array['Black','Brown','Tan','Blue'])[1 + g % 4], 'Synthetic product for load testing', 500000 + (g % 80) * 10000, 'published', now(), 1000 + g, false
from generate_series(1, 3000) g on conflict (slug) do nothing;
with p as (select id, row_number() over (order by slug) rn from products where slug like 'perf-%')
insert into product_collections (product_id, collection_id, position)
select p.id, c.id, 0 from p join collections c on c.slug = case when p.rn % 2 = 0 then 'formal' else 'casual' end on conflict do nothing;
insert into product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card)
select id, 'the-oxford-view-1.jpg', 'perf', 1, true, false, true from products where slug like 'perf-%' on conflict (product_id, storage_path) do nothing;
insert into product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card)
select id, 'the-oxford-view-2.jpg', 'perf', 2, false, true, false from products where slug like 'perf-%' on conflict (product_id, storage_path) do nothing;
with p as (select id, row_number() over (order by slug) rn from products where slug like 'perf-%')
insert into product_variants (product_id, sku, size_label) select p.id, 'PERF' || p.rn || '-' || s, s::text from p, generate_series(6, 10) s on conflict do nothing;
insert into inventory (variant_id, quantity) select id, 20 from product_variants where sku like 'PERF%' on conflict do nothing;
insert into auth.users (id, email, is_anonymous, created_at) select gen_random_uuid(), 'perf-u' || n || '@x.test', false, now() from generate_series(1, 300) n on conflict do nothing;
insert into orders (user_id, email, status, payment_status, subtotal_paise, total_paise, shipping_address, created_at, paid_at)
select u.id, u.email, (array['paid','processing','shipped','delivered','cancelled'])[1 + (g % 5)]::order_status, 'paid', 899900, 899900, '{"recipient_name":"Perf","line1":"x","city":"x","state":"x","postal_code":"411001","phone":"9876543210"}', now() - (g || ' minutes')::interval, now() - (g || ' minutes')::interval
from generate_series(1, 5000) g join lateral (select id, email from auth.users where email like 'perf-u%' order by (g * 7919 + 13) % 997 limit 1) u on true;
insert into order_items (order_id, variant_id, product_id, product_name, size_label, sku, unit_price_paise, quantity)
select o.id, v.id, v.product_id, 'Perf Shoe', v.size_label, v.sku, 899900, 1 from orders o join lateral (select id, product_id, size_label, sku from product_variants where sku like 'PERF%' order by (extract(epoch from o.created_at)::bigint % 7919) limit 1) v on true where o.email like 'perf-u%';
analyze;
select (select count(*) from products) products, (select count(*) from product_variants) variants, (select count(*) from orders) orders, (select count(*) from order_items) items;
