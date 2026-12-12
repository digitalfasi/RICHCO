drop index if exists public.navigation_menu_idx;
alter table public.journal_articles drop column if exists card_path;
alter table public.navigation_items drop column if exists group_position;
create index navigation_menu_idx on public.navigation_items (menu, group_label, position) where status = 'published';
