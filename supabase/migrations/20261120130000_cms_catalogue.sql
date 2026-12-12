-- Stage 5a / A: CMS catalogue foundation.
--  * staff role helper + optimistic locking
--  * product/collection publication status (draft|published|archived), many-to-many collections
--  * product attributes, media library, demo flags
-- Existing data is preserved (inactive -> draft). Rollback: supabase/rollback/20261120130000_cms_catalogue.down.sql

create type public.content_status as enum ('draft', 'published', 'archived');

-- ---------- authorization helpers ----------
create function public.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_roles where user_id = (select auth.uid()) and role in ('admin', 'staff'));
$$;
grant execute on function public.is_staff() to anon, authenticated;

-- Optimistic locking: an UPDATE must carry the version it read (or omit it). A stale version aborts atomically.
create function public.enforce_version() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.version is distinct from old.version then
    raise exception 'stale_version' using errcode = '40001', detail = 'row was changed by someone else';
  end if;
  new.version := old.version + 1;
  return new;
end $$;

-- ---------- drop objects that reference columns being replaced ----------
drop policy products_read on public.products;
drop policy images_read on public.product_images;
drop policy variants_read on public.product_variants;
drop policy collections_read on public.collections;
drop view public.variant_availability;
drop index public.products_listing_idx;

-- ---------- products ----------
alter table public.products
  add column status public.content_status not null default 'draft',
  add column published_at timestamptz,
  add column archived_at timestamptz,
  add column compare_at_price_paise integer,
  add column is_featured boolean not null default false,
  add column is_new_arrival boolean not null default false,
  add column featured_rank integer,
  add column seo_title text,
  add column seo_description text,
  add column is_demo boolean not null default false,
  add column version integer not null default 1;
update public.products set status = case when is_active then 'published'::public.content_status else 'draft'::public.content_status end,
  published_at = case when is_active then created_at end,
  is_demo = true,
  is_new_arrival = (badge = 'NEW');
alter table public.products drop column is_active;
alter table public.products add column is_active boolean generated always as (status = 'published') stored;
alter table public.products
  add constraint products_compare_at_check check (compare_at_price_paise is null or compare_at_price_paise >= price_paise),
  add constraint products_featured_rank_check check (featured_rank is null or featured_rank >= 0);
create trigger trg_products_version before update on public.products for each row execute function public.enforce_version();
create index products_listing_idx on public.products (gender, sort_order) where status = 'published';
create index products_featured_idx on public.products (featured_rank) where status = 'published' and is_featured;
create index products_new_idx on public.products (created_at desc) where status = 'published' and is_new_arrival;
create index products_name_search_idx on public.products using gin (to_tsvector('simple', coalesce(name,'') || ' ' || coalesce(style,'') || ' ' || coalesce(color,'')));

-- ---------- collections (also used as categories) ----------
create type public.collection_kind as enum ('category', 'collection');
alter table public.collections
  add column description text,
  add column hero_path text,
  add column kind public.collection_kind not null default 'collection',
  add column status public.content_status not null default 'draft',
  add column seo_title text,
  add column seo_description text,
  add column is_demo boolean not null default false,
  add column version integer not null default 1,
  add column created_at timestamptz not null default now(),
  add column updated_at timestamptz not null default now();
update public.collections set status = case when is_active then 'published'::public.content_status else 'draft'::public.content_status end,
  kind = 'category', is_demo = true;
alter table public.collections drop column is_active;
alter table public.collections add column is_active boolean generated always as (status = 'published') stored;
create trigger trg_collections_upd before update on public.collections for each row execute function public.set_updated_at();
create trigger trg_collections_version before update on public.collections for each row execute function public.enforce_version();

create table public.product_collections (
  product_id uuid not null references public.products (id) on delete cascade,
  collection_id uuid not null references public.collections (id) on delete cascade,
  position integer not null default 0 check (position >= 0),
  primary key (product_id, collection_id)
);
create index product_collections_collection_idx on public.product_collections (collection_id, position);
insert into public.product_collections (product_id, collection_id, position)
  select id, collection_id, sort_order from public.products;
alter table public.products drop column collection_id;   -- FK + dependent index dropped with it

-- ---------- attributes ----------
create table public.product_attributes (
  product_id uuid not null references public.products (id) on delete cascade,
  key text not null check (key ~ '^[a-z0-9_]{1,40}$'),
  value text not null check (char_length(value) between 1 and 2000),
  position integer not null default 0,
  primary key (product_id, key)
);

-- ---------- media library ----------
create table public.media_assets (
  id uuid primary key default gen_random_uuid(),
  bucket text not null check (bucket in ('product-images', 'site-media')),
  path text not null check (path !~ '(^/|\.\.)'),
  alt_text text,
  mime_type text,
  bytes integer check (bytes is null or bytes > 0),
  width integer,
  height integer,
  is_demo boolean not null default false,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (bucket, path)
);
insert into public.media_assets (bucket, path, is_demo)
  select distinct 'product-images', storage_path, true from public.product_images;
insert into public.media_assets (bucket, path, mime_type, is_demo)
  select bucket_id, name, metadata ->> 'mimetype', true from storage.objects where bucket_id = 'site-media';
alter table public.product_images add column media_asset_id uuid references public.media_assets (id) on delete set null;
update public.product_images pi set media_asset_id = m.id
  from public.media_assets m where m.bucket = 'product-images' and m.path = pi.storage_path;
alter table public.product_images drop constraint product_images_product_id_position_key;
alter table public.product_images add constraint product_images_product_id_position_key
  unique (product_id, position) deferrable initially deferred;       -- allows reordering inside one transaction

-- ---------- recreate RLS (staff = admin or staff role) ----------
create policy products_read on public.products for select using (status = 'published' or public.is_staff());
create policy collections_read on public.collections for select using (status = 'published' or public.is_staff());
create policy images_read on public.product_images for select
  using (exists (select 1 from public.products p where p.id = product_id and p.status = 'published') or public.is_staff());
create policy variants_read on public.product_variants for select
  using ((is_active and exists (select 1 from public.products p where p.id = product_id and p.status = 'published')) or public.is_staff());

create view public.variant_availability as
select v.id as variant_id, v.product_id,
       coalesce(i.quantity - i.reserved, 0) > 0 as in_stock,
       coalesce(i.quantity - i.reserved, 0) between 1 and greatest(i.low_stock_threshold, 0) as low_stock
from public.product_variants v
join public.products p on p.id = v.product_id and p.status = 'published'
left join public.inventory i on i.variant_id = v.id
where v.is_active;
grant select on public.variant_availability to anon, authenticated;

alter table public.product_collections enable row level security;
alter table public.product_attributes enable row level security;
alter table public.media_assets enable row level security;
revoke all on public.product_collections, public.product_attributes, public.media_assets from anon, authenticated;
grant select on public.product_collections, public.product_attributes, public.media_assets to anon, authenticated;
grant insert, update, delete on public.product_collections, public.product_attributes, public.media_assets to authenticated;
create policy pc_read on public.product_collections for select using (
  public.is_staff() or (exists (select 1 from public.products p where p.id = product_id and p.status = 'published')
                        and exists (select 1 from public.collections c where c.id = collection_id and c.status = 'published')));
create policy pa_read on public.product_attributes for select using (
  public.is_staff() or exists (select 1 from public.products p where p.id = product_id and p.status = 'published'));
create policy media_read on public.media_assets for select using (true);
create policy pc_write on public.product_collections for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy pa_write on public.product_attributes for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy media_write on public.media_assets for all to authenticated using (public.is_staff()) with check (public.is_staff());

-- widen existing admin-only write policies to staff (catalogue, images, variants, inventory)
drop policy collections_admin_w on public.collections;
drop policy products_admin_w on public.products;
drop policy images_admin_w on public.product_images;
drop policy variants_admin_w on public.product_variants;
drop policy inventory_admin on public.inventory;
drop policy adjustments_admin_r on public.inventory_adjustments;
create policy collections_staff_w on public.collections for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy products_staff_w on public.products for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy images_staff_w on public.product_images for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy variants_staff_w on public.product_variants for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy inventory_staff on public.inventory for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy adjustments_staff_r on public.inventory_adjustments for select to authenticated using (public.is_staff());

-- storage: staff may manage media in both buckets
drop policy "product images admin write" on storage.objects;
drop policy "product images admin update" on storage.objects;
drop policy "product images admin delete" on storage.objects;
drop policy "site media admin insert" on storage.objects;
drop policy "site media admin update" on storage.objects;
drop policy "site media admin delete" on storage.objects;
create policy "media staff insert" on storage.objects for insert to authenticated
  with check (bucket_id in ('product-images', 'site-media') and public.is_staff());
create policy "media staff update" on storage.objects for update to authenticated
  using (bucket_id in ('product-images', 'site-media') and public.is_staff()) with check (bucket_id in ('product-images', 'site-media') and public.is_staff());
create policy "media staff delete" on storage.objects for delete to authenticated
  using (bucket_id in ('product-images', 'site-media') and public.is_staff());

-- inventory function: staff allowed
create or replace function public.adjust_inventory(p_variant uuid, p_delta integer, p_reason text) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_after integer;
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_delta = 0 then raise exception 'delta must be non-zero'; end if;
  update public.inventory set quantity = quantity + p_delta where variant_id = p_variant returning quantity into v_after;
  if not found then raise exception 'unknown variant'; end if;
  insert into public.inventory_adjustments (variant_id, delta, quantity_after, reason, actor_id)
  values (p_variant, p_delta, v_after, p_reason, (select auth.uid()));
  return v_after;
end $$;

-- cart function: product must be published (status instead of is_active)
create or replace function public.set_cart_item(p_variant uuid, p_qty integer, p_add boolean default false) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_current integer := 0; v_target integer; v_available integer;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if p_qty is null or p_qty < 0 or p_qty > 99 then raise exception 'invalid_quantity'; end if;
  select quantity into v_current from public.cart_items where user_id = v_uid and variant_id = p_variant;
  v_current := coalesce(v_current, 0);
  v_target := case when p_add then v_current + p_qty else p_qty end;
  if v_target <= 0 then
    delete from public.cart_items where user_id = v_uid and variant_id = p_variant;
    return 0;
  end if;
  if v_target > 99 then raise exception 'invalid_quantity'; end if;
  select i.quantity - i.reserved into v_available
  from public.product_variants v
  join public.products p on p.id = v.product_id and p.status = 'published'
  join public.inventory i on i.variant_id = v.id
  where v.id = p_variant and v.is_active;
  if not found then raise exception 'variant_unavailable'; end if;
  if v_available < v_target then raise exception 'insufficient_stock:%', greatest(v_available, 0); end if;
  insert into public.cart_items (user_id, variant_id, quantity) values (v_uid, p_variant, v_target)
  on conflict (user_id, variant_id) do update set quantity = excluded.quantity;
  return v_target;
end $$;

-- audit new catalogue tables
create trigger audit_collections after insert or update or delete on public.collections for each row execute function public.audit_row_change();
create trigger audit_product_collections after insert or delete on public.product_collections for each row execute function public.audit_row_change();
create trigger audit_media after insert or update or delete on public.media_assets for each row execute function public.audit_row_change();
