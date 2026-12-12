-- SECURITY FIX: drafts must never live in a publicly readable row. Move them to a staff-only table.
-- (Row-level security cannot hide a single column of an otherwise public row.) Rollback: supabase/rollback/20261120137000_content_drafts_table.down.sql
create table public.content_drafts (
  kind text not null check (kind in ('page', 'article')),
  entity_id uuid not null,
  data jsonb not null check (jsonb_typeof(data) = 'object' and (kind <> 'page' or public.valid_sections(data -> 'sections'))),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  primary key (kind, entity_id)
);
alter table public.content_drafts enable row level security;
revoke all on public.content_drafts from anon, authenticated;
grant select, insert, update, delete on public.content_drafts to authenticated;
create policy drafts_staff on public.content_drafts for all to authenticated using (public.is_staff()) with check (public.is_staff());

insert into public.content_drafts (kind, entity_id, data) select 'page', id, draft from public.pages where draft is not null;
insert into public.content_drafts (kind, entity_id, data) select 'article', id, draft from public.journal_articles where draft is not null;
alter table public.pages drop constraint pages_sections_valid;
alter table public.pages drop column draft;
alter table public.journal_articles drop column draft;
alter table public.pages add constraint pages_sections_valid check (public.valid_sections(sections));

-- drafts follow their entity
create function public.drop_drafts() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.content_drafts where entity_id = old.id and kind = case tg_table_name when 'pages' then 'page' else 'article' end;
  return old;
end $$;
revoke execute on function public.drop_drafts() from public, anon, authenticated;
create trigger trg_pages_drop_drafts after delete on public.pages for each row execute function public.drop_drafts();
create trigger trg_articles_drop_drafts after delete on public.journal_articles for each row execute function public.drop_drafts();

-- save (merge) a draft revision; locks the entity via its version (optimistic) in one transaction
create function public.admin_save_draft(p_kind text, p_id uuid, p_patch jsonb, p_expected_version integer) returns jsonb
language plpgsql set search_path = '' as $$
declare v_ver integer;
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_kind = 'page' then update public.pages set version = p_expected_version where id = p_id returning version into v_ver;
  elsif p_kind = 'article' then update public.journal_articles set version = p_expected_version where id = p_id returning version into v_ver;
  else raise exception 'invalid kind' using errcode = '22023'; end if;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  insert into public.content_drafts (kind, entity_id, data, updated_by) values (p_kind, p_id, p_patch, (select auth.uid()))
  on conflict (kind, entity_id) do update set data = public.content_drafts.data || excluded.data, updated_at = now(), updated_by = excluded.updated_by;
  return jsonb_build_object('id', p_id, 'version', v_ver);
end $$;

create or replace function public.admin_publish_page(p_id uuid, p_expected_version integer) returns jsonb
language plpgsql set search_path = '' as $$
declare d jsonb;
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  select data into d from public.content_drafts where kind = 'page' and entity_id = p_id;
  if d is null then raise exception 'no_draft' using errcode = '22023'; end if;
  update public.pages set
    title = coalesce(d ->> 'title', title), seo_title = case when d ? 'seo_title' then d ->> 'seo_title' else seo_title end,
    seo_description = case when d ? 'seo_description' then d ->> 'seo_description' else seo_description end,
    sections = coalesce(d -> 'sections', sections), status = 'published', published_at = coalesce(published_at, now()), version = p_expected_version
  where id = p_id;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  delete from public.content_drafts where kind = 'page' and entity_id = p_id;
  return jsonb_build_object('id', p_id, 'version', (select version from public.pages where id = p_id));
end $$;

create or replace function public.admin_publish_article(p_id uuid, p_expected_version integer) returns jsonb
language plpgsql set search_path = '' as $$
declare d jsonb;
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  select data into d from public.content_drafts where kind = 'article' and entity_id = p_id;
  if d is null then raise exception 'no_draft' using errcode = '22023'; end if;
  update public.journal_articles set
    title = coalesce(d ->> 'title', title), excerpt = case when d ? 'excerpt' then d ->> 'excerpt' else excerpt end,
    body_md = coalesce(d ->> 'body_md', body_md), cover_path = case when d ? 'cover_path' then d ->> 'cover_path' else cover_path end,
    cover_alt = case when d ? 'cover_alt' then d ->> 'cover_alt' else cover_alt end, author = case when d ? 'author' then d ->> 'author' else author end,
    kicker = case when d ? 'kicker' then d ->> 'kicker' else kicker end, seo_title = case when d ? 'seo_title' then d ->> 'seo_title' else seo_title end,
    seo_description = case when d ? 'seo_description' then d ->> 'seo_description' else seo_description end,
    status = 'published', published_at = coalesce(published_at, now()), version = p_expected_version
  where id = p_id;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  delete from public.content_drafts where kind = 'article' and entity_id = p_id;
  return jsonb_build_object('id', p_id, 'version', (select version from public.journal_articles where id = p_id));
end $$;

revoke execute on function public.admin_save_draft(text, uuid, jsonb, integer) from public, anon;
grant execute on function public.admin_save_draft(text, uuid, jsonb, integer) to authenticated;