-- Footer column order + optional listing-card image for journal articles. Rollback: supabase/rollback/20261120134000_nav_group_order_article_card.down.sql
alter table public.navigation_items add column group_position integer not null default 0 check (group_position >= 0);
alter table public.journal_articles add column card_path text;   -- listing card image; falls back to cover_path
drop index public.navigation_menu_idx;
create index navigation_menu_idx on public.navigation_items (menu, group_position, group_label, position) where status = 'published';