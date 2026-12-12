-- RICHCO core schema (Stage 3). Money = integer paise (INR). Rollback: supabase/rollback/20261120100000_core_schema.down.sql

create type public.gender_t as enum ('men', 'women', 'unisex');
create type public.app_role as enum ('admin', 'staff');
create type public.setting_status as enum ('unconfirmed', 'from_prototype', 'confirmed');

-- ---------- helpers ----------
create function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

-- ---------- accounts ----------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text check (char_length(full_name) <= 200),
  phone text check (phone ~ '^\+?[0-9 ()-]{7,20}$'),
  marketing_opt_in boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_roles (
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.app_role not null,
  granted_at timestamptz not null default now(),
  primary key (user_id, role)
);

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_roles where user_id = (select auth.uid()) and role = 'admin');
$$;

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name) values (new.id, new.raw_user_meta_data ->> 'full_name');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create table public.addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  label text,
  recipient_name text not null check (char_length(recipient_name) between 1 and 200),
  phone text not null check (phone ~ '^\+?[0-9 ()-]{7,20}$'),
  line1 text not null check (char_length(line1) between 1 and 300),
  line2 text,
  city text not null,
  state text not null,
  postal_code text not null check (postal_code ~ '^[0-9]{6}$'),
  country_code char(2) not null default 'IN',
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index addresses_user_idx on public.addresses (user_id);
create unique index addresses_one_default_per_user on public.addresses (user_id) where is_default;

-- ---------- configurable business settings ----------
create table public.settings (
  key text primary key check (key ~ '^[a-z0-9_]+(\.[a-z0-9_]+)+$'),
  value jsonb,                       -- null = not decided yet
  is_public boolean not null default false,
  status public.setting_status not null default 'unconfirmed',
  description text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);

-- ---------- catalogue ----------
create table public.collections (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null,
  sort_order int not null default 0,
  is_active boolean not null default true
);
insert into public.collections (slug, name, sort_order) values ('formal', 'Formal', 1), ('casual', 'Casual', 2);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,                          -- prototype id e.g. 'p01'
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (char_length(name) between 1 and 200),
  gender public.gender_t not null,
  collection_id uuid not null references public.collections (id) on delete restrict,
  style text,
  color text,
  badge text,
  description text,
  material text,
  occasion text,
  price_paise integer not null check (price_paise >= 0),
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index products_listing_idx on public.products (gender, collection_id, sort_order) where is_active;

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  storage_path text not null,                      -- object path in bucket 'product-images'
  alt_text text,
  position int not null check (position > 0),
  is_hero boolean not null default false,
  is_hover boolean not null default false,
  is_card boolean not null default false,
  created_at timestamptz not null default now(),
  unique (product_id, position),
  unique (product_id, storage_path)
);
create unique index product_images_one_hero on public.product_images (product_id) where is_hero;
create unique index product_images_one_hover on public.product_images (product_id) where is_hover;
create unique index product_images_one_card on public.product_images (product_id) where is_card;

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  sku text not null unique check (sku ~ '^[A-Z0-9]+(-[A-Z0-9.]+)*$'),
  size_label text not null,
  price_override_paise integer check (price_override_paise >= 0),   -- null = use product price
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, size_label)
);
create index product_variants_product_idx on public.product_variants (product_id);

create table public.inventory (
  variant_id uuid primary key references public.product_variants (id) on delete cascade,
  quantity integer not null default 0 check (quantity >= 0),
  reserved integer not null default 0 check (reserved >= 0),
  low_stock_threshold integer not null default 0 check (low_stock_threshold >= 0),
  updated_at timestamptz not null default now(),
  check (reserved <= quantity)
);

create table public.inventory_adjustments (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.product_variants (id) on delete cascade,
  delta integer not null check (delta <> 0),
  quantity_after integer not null check (quantity_after >= 0),
  reason text not null check (char_length(reason) between 1 and 500),
  actor_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index inventory_adjustments_variant_idx on public.inventory_adjustments (variant_id, created_at desc);

create table public.wishlist_items (
  user_id uuid not null references auth.users (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid,
  action text not null,
  table_name text not null,
  row_key text,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_created_idx on public.audit_logs (created_at desc);

-- ---------- triggers ----------
create trigger trg_profiles_upd before update on public.profiles for each row execute function public.set_updated_at();
create trigger trg_addresses_upd before update on public.addresses for each row execute function public.set_updated_at();
create trigger trg_products_upd before update on public.products for each row execute function public.set_updated_at();
create trigger trg_variants_upd before update on public.product_variants for each row execute function public.set_updated_at();
create trigger trg_inventory_upd before update on public.inventory for each row execute function public.set_updated_at();

create function public.settings_stamp() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); new.updated_by = (select auth.uid()); return new; end $$;
create trigger trg_settings_stamp before update on public.settings for each row execute function public.settings_stamp();

create function public.audit_row_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k text;
begin
  k := coalesce((to_jsonb(new) ->> 'id'), (to_jsonb(new) ->> 'key'), (to_jsonb(new) ->> 'user_id'),
                (to_jsonb(old) ->> 'id'), (to_jsonb(old) ->> 'key'), (to_jsonb(old) ->> 'user_id'));
  insert into public.audit_logs (actor_id, action, table_name, row_key, old_data, new_data)
  values ((select auth.uid()), tg_op, tg_table_name, k,
          case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
          case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end);
  return coalesce(new, old);
end $$;
create trigger audit_products after insert or update or delete on public.products for each row execute function public.audit_row_change();
create trigger audit_variants after insert or update or delete on public.product_variants for each row execute function public.audit_row_change();
create trigger audit_settings after update on public.settings for each row execute function public.audit_row_change();
create trigger audit_user_roles after insert or update or delete on public.user_roles for each row execute function public.audit_row_change();

-- Atomic, admin-only stock change. Row lock prevents lost updates; never lets stock go below reserved.
create function public.adjust_inventory(p_variant uuid, p_delta integer, p_reason text) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_after integer;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_delta = 0 then raise exception 'delta must be non-zero'; end if;
  update public.inventory set quantity = quantity + p_delta where variant_id = p_variant returning quantity into v_after;
  if not found then raise exception 'unknown variant'; end if;   -- check constraints reject negative / < reserved
  insert into public.inventory_adjustments (variant_id, delta, quantity_after, reason, actor_id)
  values (p_variant, p_delta, v_after, p_reason, (select auth.uid()));
  return v_after;
end $$;

-- Public-safe availability (no exact quantities). Owner-privileged view; exposes only active products/variants.
create view public.variant_availability as
select v.id as variant_id, v.product_id,
       coalesce(i.quantity - i.reserved, 0) > 0 as in_stock,
       coalesce(i.quantity - i.reserved, 0) between 1 and greatest(i.low_stock_threshold, 0) as low_stock
from public.product_variants v
join public.products p on p.id = v.product_id and p.is_active
left join public.inventory i on i.variant_id = v.id
where v.is_active;
