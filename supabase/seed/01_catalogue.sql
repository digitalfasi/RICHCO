-- DEV/DEMO SEED ONLY: V23 prototype catalogue. Every row is flagged is_demo = true so Admin can archive it in one click.
-- Idempotent: re-running never overwrites or duplicates rows (admin edits survive). Runs only on local `supabase db reset`; never on production.

insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-oxford-view-1.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-oxford-view-2.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-oxford-view-3.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-oxford-view-4.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-derby-view-1.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-derby-view-4.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-derby-view-2.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-derby-view-3.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-loafer-view-2.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-loafer-view-4.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-loafer-view-1.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-loafer-view-3.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-chelsea-view-1.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-chelsea-view-2.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-chelsea-view-3.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-chelsea-view-4.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-sport-view-1.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-sport-view-2.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-sport-view-3.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-sport-view-4.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-signature-view-1.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-signature-view-2.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-signature-view-3.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-signature-view-4.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-elevate-view-1.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-elevate-view-2.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-elevate-view-3.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-elevate-view-4.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-weekend-view-1.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-weekend-view-2.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-weekend-view-3.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-weekend-view-4.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-court-view-2.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-court-view-1.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-court-view-3.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-court-view-4.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-aura-view-1.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-aura-view-2.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-aura-view-3.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('product-images', 'the-aura-view-4.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('site-media', 'brand/richco-wordmark.png', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('site-media', 'brand/richco-card-mark.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('site-media', 'editorial/richco-hero-clean.png', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('site-media', 'editorial/richco-mobile-hero-cluster.png', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('site-media', 'editorial/richco-mobile-limited-derby-still-life.png', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('site-media', 'editorial/richco-mobile-limited-derby.jpg', true) on conflict (bucket, path) do nothing;
insert into public.media_assets (bucket, path, is_demo) values ('site-media', 'editorial/richco-mobile-limited-edit.jpg', true) on conflict (bucket, path) do nothing;

insert into public.products (legacy_id, slug, name, gender, style, color, badge, description, material, occasion, price_paise, sort_order, status, published_at, is_demo, is_new_arrival)
values ('p01', 'the-oxford', 'The Oxford', 'men'::public.gender_t, 'Oxford', 'Black', 'SIGNATURE', 'A sharp formal silhouette with a polished black finish and a precise almond toe.', 'Premium leather', 'Office � Ceremony � Evening', 899900, 1, 'published', now(), true, false)
on conflict (slug) do nothing;
insert into public.product_collections (product_id, collection_id, position)
select p.id, c.id, 0 from public.products p, public.collections c where p.slug = 'the-oxford' and c.slug = 'formal' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-oxford-view-1.jpg', 'The Oxford - view 1', 1, true, false, true, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-oxford-view-1.jpg')
from public.products p where p.slug = 'the-oxford' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-oxford-view-2.jpg', 'The Oxford - view 2', 2, false, true, false, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-oxford-view-2.jpg')
from public.products p where p.slug = 'the-oxford' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-oxford-view-3.jpg', 'The Oxford - view 3', 3, false, false, false, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-oxford-view-3.jpg')
from public.products p where p.slug = 'the-oxford' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-oxford-view-4.jpg', 'The Oxford - view 4', 4, false, false, false, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-oxford-view-4.jpg')
from public.products p where p.slug = 'the-oxford' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'OXFORD-6', '6' from public.products where slug = 'the-oxford' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'OXFORD-7', '7' from public.products where slug = 'the-oxford' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'OXFORD-8', '8' from public.products where slug = 'the-oxford' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'OXFORD-9', '9' from public.products where slug = 'the-oxford' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'OXFORD-10', '10' from public.products where slug = 'the-oxford' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'OXFORD-11', '11' from public.products where slug = 'the-oxford' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'OXFORD-12', '12' from public.products where slug = 'the-oxford' on conflict do nothing;

insert into public.products (legacy_id, slug, name, gender, style, color, badge, description, material, occasion, price_paise, sort_order, status, published_at, is_demo, is_new_arrival)
values ('p02', 'the-derby', 'The Derby', 'men'::public.gender_t, 'Derby', 'Cognac', 'NEW', 'Warm burnished leather and an open-lace profile designed for tailored dressing.', 'Burnished leather', 'Business � Occasion � Ceremony', 849900, 2, 'published', now(), true, true)
on conflict (slug) do nothing;
insert into public.product_collections (product_id, collection_id, position)
select p.id, c.id, 1 from public.products p, public.collections c where p.slug = 'the-derby' and c.slug = 'formal' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-derby-view-1.jpg', 'The Derby - view 1', 1, true, false, true, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-derby-view-1.jpg')
from public.products p where p.slug = 'the-derby' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-derby-view-4.jpg', 'The Derby - view 2', 2, false, false, false, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-derby-view-4.jpg')
from public.products p where p.slug = 'the-derby' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-derby-view-2.jpg', 'The Derby - view 3', 3, false, false, false, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-derby-view-2.jpg')
from public.products p where p.slug = 'the-derby' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-derby-view-3.jpg', 'The Derby - view 4', 4, false, true, false, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-derby-view-3.jpg')
from public.products p where p.slug = 'the-derby' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'DERBY-6', '6' from public.products where slug = 'the-derby' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'DERBY-7', '7' from public.products where slug = 'the-derby' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'DERBY-8', '8' from public.products where slug = 'the-derby' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'DERBY-9', '9' from public.products where slug = 'the-derby' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'DERBY-10', '10' from public.products where slug = 'the-derby' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'DERBY-11', '11' from public.products where slug = 'the-derby' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'DERBY-12', '12' from public.products where slug = 'the-derby' on conflict do nothing;

insert into public.products (legacy_id, slug, name, gender, style, color, badge, description, material, occasion, price_paise, sort_order, status, published_at, is_demo, is_new_arrival)
values ('p03', 'the-loafer', 'The Loafer', 'men'::public.gender_t, 'Penny Loafer', 'Brown', 'BESTSELLER', 'Rich brown leather, a restrained apron line and an easy slip-on profile.', 'Polished leather', 'Dinner � Smart casual � Travel', 849900, 3, 'published', now(), true, false)
on conflict (slug) do nothing;
insert into public.product_collections (product_id, collection_id, position)
select p.id, c.id, 2 from public.products p, public.collections c where p.slug = 'the-loafer' and c.slug = 'casual' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-loafer-view-2.jpg', 'The Loafer - view 1', 1, true, false, true, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-loafer-view-2.jpg')
from public.products p where p.slug = 'the-loafer' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-loafer-view-4.jpg', 'The Loafer - view 2', 2, false, false, false, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-loafer-view-4.jpg')
from public.products p where p.slug = 'the-loafer' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-loafer-view-1.jpg', 'The Loafer - view 3', 3, false, false, false, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-loafer-view-1.jpg')
from public.products p where p.slug = 'the-loafer' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-loafer-view-3.jpg', 'The Loafer - view 4', 4, false, true, false, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-loafer-view-3.jpg')
from public.products p where p.slug = 'the-loafer' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'LOAFER-6', '6' from public.products where slug = 'the-loafer' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'LOAFER-7', '7' from public.products where slug = 'the-loafer' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'LOAFER-8', '8' from public.products where slug = 'the-loafer' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'LOAFER-9', '9' from public.products where slug = 'the-loafer' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'LOAFER-10', '10' from public.products where slug = 'the-loafer' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'LOAFER-11', '11' from public.products where slug = 'the-loafer' on conflict do nothing;

insert into public.products (legacy_id, slug, name, gender, style, color, badge, description, material, occasion, price_paise, sort_order, status, published_at, is_demo, is_new_arrival)
values ('p04', 'the-chelsea', 'The Chelsea', 'men'::public.gender_t, 'Chelsea Boot', 'Cognac', 'LIMITED', 'A sleek cognac Chelsea with sculpted lines, elastic panels and a confident shaft.', 'Full-grain leather', 'Evening � Formal � City', 1099900, 4, 'published', now(), true, false)
on conflict (slug) do nothing;
insert into public.product_collections (product_id, collection_id, position)
select p.id, c.id, 3 from public.products p, public.collections c where p.slug = 'the-chelsea' and c.slug = 'formal' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-chelsea-view-1.jpg', 'The Chelsea - view 1', 1, true, false, true, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-chelsea-view-1.jpg')
from public.products p where p.slug = 'the-chelsea' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-chelsea-view-2.jpg', 'The Chelsea - view 2', 2, false, true, false, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-chelsea-view-2.jpg')
from public.products p where p.slug = 'the-chelsea' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-chelsea-view-3.jpg', 'The Chelsea - view 3', 3, false, false, false, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-chelsea-view-3.jpg')
from public.products p where p.slug = 'the-chelsea' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-chelsea-view-4.jpg', 'The Chelsea - view 4', 4, false, false, false, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-chelsea-view-4.jpg')
from public.products p where p.slug = 'the-chelsea' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'CHELSEA-7', '7' from public.products where slug = 'the-chelsea' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'CHELSEA-8', '8' from public.products where slug = 'the-chelsea' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'CHELSEA-9', '9' from public.products where slug = 'the-chelsea' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'CHELSEA-10', '10' from public.products where slug = 'the-chelsea' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'CHELSEA-11', '11' from public.products where slug = 'the-chelsea' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'CHELSEA-12', '12' from public.products where slug = 'the-chelsea' on conflict do nothing;

insert into public.products (legacy_id, slug, name, gender, style, color, badge, description, material, occasion, price_paise, sort_order, status, published_at, is_demo, is_new_arrival)
values ('p05', 'the-sport', 'The Sport', 'men'::public.gender_t, 'Leather Trainer', 'Black', 'EVERYDAY', 'A streamlined black leather trainer for understated daily wear.', 'Leather upper', 'Travel � Weekend � Everyday', 629900, 5, 'published', now(), true, false)
on conflict (slug) do nothing;
insert into public.product_collections (product_id, collection_id, position)
select p.id, c.id, 4 from public.products p, public.collections c where p.slug = 'the-sport' and c.slug = 'casual' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-sport-view-1.jpg', 'The Sport - view 1', 1, true, false, true, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-sport-view-1.jpg')
from public.products p where p.slug = 'the-sport' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-sport-view-2.jpg', 'The Sport - view 2', 2, false, true, false, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-sport-view-2.jpg')
from public.products p where p.slug = 'the-sport' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-sport-view-3.jpg', 'The Sport - view 3', 3, false, false, false, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-sport-view-3.jpg')
from public.products p where p.slug = 'the-sport' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-sport-view-4.jpg', 'The Sport - view 4', 4, false, false, false, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-sport-view-4.jpg')
from public.products p where p.slug = 'the-sport' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'SPORT-6', '6' from public.products where slug = 'the-sport' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'SPORT-7', '7' from public.products where slug = 'the-sport' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'SPORT-8', '8' from public.products where slug = 'the-sport' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'SPORT-9', '9' from public.products where slug = 'the-sport' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'SPORT-10', '10' from public.products where slug = 'the-sport' on conflict do nothing;

insert into public.products (legacy_id, slug, name, gender, style, color, badge, description, material, occasion, price_paise, sort_order, status, published_at, is_demo, is_new_arrival)
values ('p06', 'the-signature', 'The Signature', 'women'::public.gender_t, 'Dress Loafer', 'Burgundy', 'EDITORIAL', 'A rich burgundy loafer with a polished line made for evening dressing.', 'Polished leather', 'Dinner � Occasion � Office', 949900, 6, 'published', now(), true, false)
on conflict (slug) do nothing;
insert into public.product_collections (product_id, collection_id, position)
select p.id, c.id, 5 from public.products p, public.collections c where p.slug = 'the-signature' and c.slug = 'formal' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-signature-view-1.jpg', 'The Signature - view 1', 1, true, false, true, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-signature-view-1.jpg')
from public.products p where p.slug = 'the-signature' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-signature-view-2.jpg', 'The Signature - view 2', 2, false, true, false, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-signature-view-2.jpg')
from public.products p where p.slug = 'the-signature' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-signature-view-3.jpg', 'The Signature - view 3', 3, false, false, false, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-signature-view-3.jpg')
from public.products p where p.slug = 'the-signature' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-signature-view-4.jpg', 'The Signature - view 4', 4, false, false, false, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-signature-view-4.jpg')
from public.products p where p.slug = 'the-signature' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'SIGNATURE-5', '5' from public.products where slug = 'the-signature' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'SIGNATURE-6', '6' from public.products where slug = 'the-signature' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'SIGNATURE-7', '7' from public.products where slug = 'the-signature' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'SIGNATURE-8', '8' from public.products where slug = 'the-signature' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'SIGNATURE-9', '9' from public.products where slug = 'the-signature' on conflict do nothing;

insert into public.products (legacy_id, slug, name, gender, style, color, badge, description, material, occasion, price_paise, sort_order, status, published_at, is_demo, is_new_arrival)
values ('p07', 'the-elevate', 'The Elevate', 'women'::public.gender_t, 'Sculpted Heel', 'Champagne', 'NEW', 'An elongated sculpted heel with a warm champagne finish and clean vamp.', 'Leather upper', 'Occasion � Dinner � Formal', 899900, 7, 'published', now(), true, true)
on conflict (slug) do nothing;
insert into public.product_collections (product_id, collection_id, position)
select p.id, c.id, 6 from public.products p, public.collections c where p.slug = 'the-elevate' and c.slug = 'formal' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-elevate-view-1.jpg', 'The Elevate - view 1', 1, true, false, true, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-elevate-view-1.jpg')
from public.products p where p.slug = 'the-elevate' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-elevate-view-2.jpg', 'The Elevate - view 2', 2, false, true, false, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-elevate-view-2.jpg')
from public.products p where p.slug = 'the-elevate' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-elevate-view-3.jpg', 'The Elevate - view 3', 3, false, false, false, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-elevate-view-3.jpg')
from public.products p where p.slug = 'the-elevate' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-elevate-view-4.jpg', 'The Elevate - view 4', 4, false, false, false, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-elevate-view-4.jpg')
from public.products p where p.slug = 'the-elevate' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'ELEVATE-4', '4' from public.products where slug = 'the-elevate' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'ELEVATE-5', '5' from public.products where slug = 'the-elevate' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'ELEVATE-6', '6' from public.products where slug = 'the-elevate' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'ELEVATE-7', '7' from public.products where slug = 'the-elevate' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'ELEVATE-8', '8' from public.products where slug = 'the-elevate' on conflict do nothing;

insert into public.products (legacy_id, slug, name, gender, style, color, badge, description, material, occasion, price_paise, sort_order, status, published_at, is_demo, is_new_arrival)
values ('p08', 'the-weekend', 'The Weekend', 'women'::public.gender_t, 'Leather Sneaker', 'Tan', 'RESTOCKED', 'A warm tan everyday sneaker designed for quiet styling and clean proportion.', 'Leather upper', 'Weekend � Travel � Everyday', 699900, 8, 'published', now(), true, false)
on conflict (slug) do nothing;
insert into public.product_collections (product_id, collection_id, position)
select p.id, c.id, 7 from public.products p, public.collections c where p.slug = 'the-weekend' and c.slug = 'casual' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-weekend-view-1.jpg', 'The Weekend - view 1', 1, true, false, true, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-weekend-view-1.jpg')
from public.products p where p.slug = 'the-weekend' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-weekend-view-2.jpg', 'The Weekend - view 2', 2, false, true, false, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-weekend-view-2.jpg')
from public.products p where p.slug = 'the-weekend' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-weekend-view-3.jpg', 'The Weekend - view 3', 3, false, false, false, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-weekend-view-3.jpg')
from public.products p where p.slug = 'the-weekend' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-weekend-view-4.jpg', 'The Weekend - view 4', 4, false, false, false, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-weekend-view-4.jpg')
from public.products p where p.slug = 'the-weekend' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'WEEKEND-5', '5' from public.products where slug = 'the-weekend' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'WEEKEND-6', '6' from public.products where slug = 'the-weekend' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'WEEKEND-7', '7' from public.products where slug = 'the-weekend' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'WEEKEND-8', '8' from public.products where slug = 'the-weekend' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'WEEKEND-9', '9' from public.products where slug = 'the-weekend' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'WEEKEND-10', '10' from public.products where slug = 'the-weekend' on conflict do nothing;

insert into public.products (legacy_id, slug, name, gender, style, color, badge, description, material, occasion, price_paise, sort_order, status, published_at, is_demo, is_new_arrival)
values ('p09', 'the-court', 'The Court', 'women'::public.gender_t, 'Court Sneaker', 'Forest', 'SIGNATURE', 'Ivory leather balanced with forest accents for a refined sport-luxe finish.', 'Leather upper', 'Weekend � Travel � Everyday', 749900, 9, 'published', now(), true, false)
on conflict (slug) do nothing;
insert into public.product_collections (product_id, collection_id, position)
select p.id, c.id, 8 from public.products p, public.collections c where p.slug = 'the-court' and c.slug = 'casual' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-court-view-2.jpg', 'The Court - view 1', 1, true, false, true, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-court-view-2.jpg')
from public.products p where p.slug = 'the-court' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-court-view-1.jpg', 'The Court - view 2', 2, false, true, false, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-court-view-1.jpg')
from public.products p where p.slug = 'the-court' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-court-view-3.jpg', 'The Court - view 3', 3, false, false, false, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-court-view-3.jpg')
from public.products p where p.slug = 'the-court' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-court-view-4.jpg', 'The Court - view 4', 4, false, false, false, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-court-view-4.jpg')
from public.products p where p.slug = 'the-court' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'COURT-5', '5' from public.products where slug = 'the-court' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'COURT-6', '6' from public.products where slug = 'the-court' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'COURT-7', '7' from public.products where slug = 'the-court' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'COURT-8', '8' from public.products where slug = 'the-court' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'COURT-9', '9' from public.products where slug = 'the-court' on conflict do nothing;

insert into public.products (legacy_id, slug, name, gender, style, color, badge, description, material, occasion, price_paise, sort_order, status, published_at, is_demo, is_new_arrival)
values ('p10', 'the-aura', 'The Aura', 'women'::public.gender_t, 'Leather Sneaker', 'Blush', 'NEW', 'A soft blush leather sneaker with a quiet profile for everyday dressing.', 'Leather upper', 'Everyday � Travel � Weekend', 729900, 10, 'published', now(), true, true)
on conflict (slug) do nothing;
insert into public.product_collections (product_id, collection_id, position)
select p.id, c.id, 9 from public.products p, public.collections c where p.slug = 'the-aura' and c.slug = 'casual' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-aura-view-1.jpg', 'The Aura - view 1', 1, true, false, true, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-aura-view-1.jpg')
from public.products p where p.slug = 'the-aura' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-aura-view-2.jpg', 'The Aura - view 2', 2, false, true, false, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-aura-view-2.jpg')
from public.products p where p.slug = 'the-aura' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-aura-view-3.jpg', 'The Aura - view 3', 3, false, false, false, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-aura-view-3.jpg')
from public.products p where p.slug = 'the-aura' on conflict do nothing;
insert into public.product_images (product_id, storage_path, alt_text, position, is_hero, is_hover, is_card, media_asset_id)
select p.id, 'the-aura-view-4.jpg', 'The Aura - view 4', 4, false, false, false, (select m.id from public.media_assets m where m.bucket = 'product-images' and m.path = 'the-aura-view-4.jpg')
from public.products p where p.slug = 'the-aura' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'AURA-5', '5' from public.products where slug = 'the-aura' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'AURA-6', '6' from public.products where slug = 'the-aura' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'AURA-7', '7' from public.products where slug = 'the-aura' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'AURA-8', '8' from public.products where slug = 'the-aura' on conflict do nothing;
insert into public.product_variants (product_id, sku, size_label) select id, 'AURA-9', '9' from public.products where slug = 'the-aura' on conflict do nothing;

insert into public.inventory (variant_id) select id from public.product_variants on conflict do nothing;
