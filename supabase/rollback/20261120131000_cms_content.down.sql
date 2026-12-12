-- Rollback for 20261120131000_cms_content.sql (DESTRUCTIVE: drops all CMS content tables; local/dev only)
drop table if exists public.navigation_items, public.banners, public.journal_articles, public.pages cascade;
drop policy if exists settings_update on public.settings;
alter table public.settings drop column if exists staff_editable;
delete from public.settings where key ~ '^(brand|contact\.(email|phone|hours|support_text)|footer|product|seo)\.' and key not in ('contact.hours') or key in ('contact.hours','contact.email','contact.phone','contact.support_text');
create policy settings_admin_u on public.settings for update to authenticated using (public.is_admin()) with check (public.is_admin());