-- Stage 5a / B: site content (pages, journal, banners, navigation) + settings guards.
-- Content is data, not code: Admin/Staff edit it; the public reads only published (and in-schedule) rows.
-- Rollback: supabase/rollback/20261120131000_cms_content.down.sql

-- ---------- pages: live content + optional unpublished draft revision ----------
create table public.pages (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (char_length(title) between 1 and 200),
  sections jsonb not null default '[]' check (jsonb_typeof(sections) = 'array'),
  seo_title text,
  seo_description text,
  status public.content_status not null default 'draft',
  draft jsonb check (draft is null or jsonb_typeof(draft) = 'object'),   -- {title, seo_title, seo_description, sections}
  published_at timestamptz,
  is_demo boolean not null default false,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- journal ----------
create table public.journal_articles (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (char_length(title) between 1 and 200),
  excerpt text check (char_length(excerpt) <= 500),
  body_md text not null default '' check (char_length(body_md) <= 100000),   -- Markdown; sanitised at render time
  body_format text not null default 'markdown' check (body_format in ('markdown')),  -- extensible (e.g. 'richtext') without redesign
  cover_path text,                       -- storage object in site-media (e.g. editorial/..)
  cover_alt text,
  author text,
  kicker text,
  seo_title text,
  seo_description text,
  status public.content_status not null default 'draft',
  draft jsonb check (draft is null or jsonb_typeof(draft) = 'object'),
  published_at timestamptz,
  sort_order integer not null default 0,
  is_demo boolean not null default false,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index journal_articles_listing_idx on public.journal_articles (sort_order, published_at desc) where status = 'published';

-- ---------- banners ----------
create table public.banners (
  id uuid primary key default gen_random_uuid(),
  placement text not null check (placement in ('topbar_left', 'topbar_right', 'home_promo')),
  message text not null check (char_length(message) between 1 and 300),
  link_href text check (link_href is null or link_href ~ '^(/[A-Za-z0-9/_\-?=&#.%]*|https://[^\s]+)$'),
  starts_at timestamptz,
  ends_at timestamptz,
  position integer not null default 0,
  status public.content_status not null default 'draft',
  is_demo boolean not null default false,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);
create index banners_placement_idx on public.banners (placement, position) where status = 'published';

-- ---------- navigation (header / mobile menu / footer columns) ----------
create table public.navigation_items (
  id uuid primary key default gen_random_uuid(),
  menu text not null check (menu in ('header', 'mobile', 'footer')),
  group_label text,                      -- footer column heading
  label text not null check (char_length(label) between 1 and 80),
  href text not null check (href ~ '^(/[A-Za-z0-9/_\-?=&#.%]*|https://[^\s]+)$'),
  position integer not null default 0,
  status public.content_status not null default 'published',
  is_demo boolean not null default false,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (menu <> 'footer' or group_label is not null)
);
create index navigation_menu_idx on public.navigation_items (menu, group_label, position) where status = 'published';

-- ---------- triggers: updated_at, optimistic lock, audit ----------
do $$ declare t text; begin
  foreach t in array array['pages', 'journal_articles', 'banners', 'navigation_items'] loop
    execute format('create trigger trg_%1$s_upd before update on public.%1$s for each row execute function public.set_updated_at()', t);
    execute format('create trigger trg_%1$s_version before update on public.%1$s for each row execute function public.enforce_version()', t);
    execute format('create trigger audit_%1$s after insert or update or delete on public.%1$s for each row execute function public.audit_row_change()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to anon, authenticated', t);
    execute format('grant insert, update, delete on public.%I to authenticated', t);
    execute format('create policy %1$s_staff_w on public.%1$s for all to authenticated using (public.is_staff()) with check (public.is_staff())', t);
  end loop;
end $$;

create policy pages_public_r on public.pages for select using (status = 'published');
create policy pages_staff_r on public.pages for select to authenticated using (public.is_staff());
create policy journal_public_r on public.journal_articles for select using (status = 'published' and (published_at is null or published_at <= now()));
create policy banners_public_r on public.banners for select
  using (status = 'published' and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now()));
create policy nav_public_r on public.navigation_items for select using (status = 'published');

-- ---------- settings: staff may edit only whitelisted keys; values are validated ----------
alter table public.settings add column staff_editable boolean not null default false;
-- Restricted (admin-only) keys keep staff_editable = false: shipping.*, tax.*, returns.*, orders.*, inventory.*, store.currency

drop policy settings_admin_u on public.settings;
create policy settings_update on public.settings for update to authenticated
  using (public.is_admin() or (public.is_staff() and staff_editable))
  with check (public.is_admin() or (public.is_staff() and staff_editable));

create or replace function public.settings_stamp() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not public.is_admin() and (new.is_public is distinct from old.is_public or new.status is distinct from old.status
      or new.description is distinct from old.description or new.staff_editable is distinct from old.staff_editable) then
    raise exception 'forbidden: only admins may change setting metadata' using errcode = '42501';
  end if;
  -- value validation by key convention
  if new.value is not null then
    if new.key ~ '_paise$' and not (jsonb_typeof(new.value) = 'number' and new.value::text ~ '^[0-9]+$') then
      raise exception 'invalid_setting: % must be a non-negative integer (paise)', new.key using errcode = '22023';
    elsif new.key ~ '_percent$' and not (jsonb_typeof(new.value) = 'number' and (new.value::text)::numeric between 0 and 100) then
      raise exception 'invalid_setting: % must be a number 0-100', new.key using errcode = '22023';
    elsif new.key ~ '_(days|hours|minutes)$' and not (jsonb_typeof(new.value) = 'number' and new.value::text ~ '^[0-9]+$') then
      raise exception 'invalid_setting: % must be a non-negative integer', new.key using errcode = '22023';
    elsif new.key in ('returns.enabled', 'tax.prices_include_tax') and jsonb_typeof(new.value) <> 'boolean' then
      raise exception 'invalid_setting: % must be true/false', new.key using errcode = '22023';
    elsif new.key !~ '(_paise|_percent|_days|_hours|_minutes)$' and new.key not in ('returns.enabled', 'tax.prices_include_tax')
          and (jsonb_typeof(new.value) <> 'string' or char_length(new.value #>> '{}') > 2000) then
      raise exception 'invalid_setting: % must be text up to 2000 chars', new.key using errcode = '22023';
    end if;
  end if;
  new.updated_at = now();
  new.updated_by = (select auth.uid());
  return new;
end $$;

insert into public.settings (key, value, is_public, status, description, staff_editable) values
  ('brand.name',                  null, true, 'unconfirmed', 'Brand/store display name', true),
  ('brand.tagline',               null, true, 'unconfirmed', 'Short brand line shown in the footer', true),
  ('contact.email',               null, true, 'unconfirmed', 'Public customer-care email', true),
  ('contact.phone',               null, true, 'unconfirmed', 'Public customer-care phone', true),
  ('contact.hours',               null, true, 'unconfirmed', 'Customer-care opening hours', true),
  ('contact.support_text',        null, true, 'unconfirmed', 'Short description of what support covers', true),
  ('footer.about',                null, true, 'unconfirmed', 'Footer blurb under the logo', true),
  ('footer.copyright',            null, true, 'unconfirmed', 'Footer copyright line', true),
  ('product.care_default',        null, true, 'unconfirmed', 'Default product care text', true),
  ('product.shipping_returns_note', null, true, 'unconfirmed', 'Short shipping/returns note on product pages', true),
  ('seo.site_description',        null, true, 'unconfirmed', 'Default meta description', true);
update public.settings set staff_editable = false where key ~ '^(shipping|tax|returns|orders|inventory)\.' or key = 'store.currency';
