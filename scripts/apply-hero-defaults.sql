-- One-off, idempotent, LOCAL-DB data update (not a migration, so it can never overwrite titles an admin chose in production).
-- Replaces ONLY the prototype's dummy hero names and the one alt text that contained a dummy name. Everything else in `sections` is untouched.
-- Run: docker exec -i supabase_db_richco psql -U postgres -d postgres < scripts/apply-hero-defaults.sql
create or replace function pg_temp.fix(s jsonb) returns jsonb language sql as $$
  select case when s is null then null else coalesce((
    select jsonb_agg(
      case when e->>'type' = 'hero' then
        jsonb_set(jsonb_set(e, '{title}', to_jsonb(case when e->>'title' in ('AUREN','VAREL') then 'NEW COLLECTION' else e->>'title' end)),
                  '{alt}', to_jsonb(case when e->>'alt' = 'RICHCO VAREL collection' then 'RICHCO leather footwear' else e->>'alt' end))
      else e end order by o)
    from jsonb_array_elements(s) with ordinality as t(e, o)), '[]'::jsonb) end
$$;
update public.pages set sections = pg_temp.fix(sections) where slug = 'home' and sections::text ~ 'AUREN|VAREL';
update public.content_drafts set data = jsonb_set(data, '{sections}', pg_temp.fix(data->'sections')) where kind = 'page' and (data->'sections')::text ~ 'AUREN|VAREL';
select slug, s->>'variant' as variant, s->>'title' as title, s->>'alt' as alt, s->>'kicker' as kicker from public.pages p, jsonb_array_elements(p.sections) s where p.slug = 'home' and s->>'type' = 'hero';
