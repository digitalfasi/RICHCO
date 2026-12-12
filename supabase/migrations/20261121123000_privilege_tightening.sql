-- Security audit fixes (Stage 8):
--  * variant_availability (recreated in the CMS migration) inherited Supabase default privileges (ALL) for anon/authenticated. It is a read-only
--    projection: only SELECT. (It is a non-updatable join view, so this was not exploitable, but least privilege applies.)
--  * trigger helper enforce_version() has no business being callable through the API.
-- Rollback: supabase/rollback/20261121123000_privilege_tightening.down.sql
revoke all on public.variant_availability from anon, authenticated;
grant select on public.variant_availability to anon, authenticated;
revoke execute on function public.enforce_version() from public, anon, authenticated;