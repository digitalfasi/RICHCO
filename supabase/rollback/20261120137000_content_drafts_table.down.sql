-- Rollback (local/dev only): re-adds draft columns (draft contents are copied back).
alter table public.pages add column draft jsonb;
alter table public.journal_articles add column draft jsonb;
update public.pages p set draft = d.data from public.content_drafts d where d.kind='page' and d.entity_id = p.id;
update public.journal_articles a set draft = d.data from public.content_drafts d where d.kind='article' and d.entity_id = a.id;
drop function if exists public.admin_save_draft(text, uuid, jsonb, integer);
drop trigger if exists trg_pages_drop_drafts on public.pages;
drop trigger if exists trg_articles_drop_drafts on public.journal_articles;
drop function if exists public.drop_drafts();
drop table if exists public.content_drafts;
