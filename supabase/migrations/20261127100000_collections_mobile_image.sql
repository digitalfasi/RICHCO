-- Add optional mobile_hero_path to collections for independent mobile cover images.
-- Rollback: supabase/rollback/20261127100000_collections_mobile_image.down.sql

alter table public.collections
  add column if not exists mobile_hero_path text;
