-- Performance (no behaviour change): RLS policies called public.is_staff()/is_admin() once PER ROW (e.g. 60 ms for "newest 25 orders" on 5k orders,
-- 1-2 s average under load). Wrapping the call in (select ...) makes Postgres evaluate it ONCE per statement (InitPlan).
-- Rollback: semantically identical to the previous policies; no rollback required (see supabase/rollback note).
do $$
declare r record; q text; w text;
begin
  for r in
    select schemaname, tablename, policyname, qual, with_check from pg_policies
    where schemaname in ('public', 'storage')
      and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ '(public\.)?is_(staff|admin)\(\)'
      and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) !~* 'select (public\.)?is_(staff|admin)\(\)'
  loop
    q := case when r.qual is null then null else regexp_replace(r.qual, '(public\.)?is_(staff|admin)\(\)', '(select public.is_\2())', 'g') end;
    w := case when r.with_check is null then null else regexp_replace(r.with_check, '(public\.)?is_(staff|admin)\(\)', '(select public.is_\2())', 'g') end;
    execute format('alter policy %I on %I.%I %s %s', r.policyname, r.schemaname, r.tablename,
      case when q is not null then 'using (' || q || ')' else '' end, case when w is not null then 'with check (' || w || ')' else '' end);
  end loop;
end $$;