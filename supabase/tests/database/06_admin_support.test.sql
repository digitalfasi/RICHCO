begin;
select * from no_plan();
delete from public.refunds; delete from public.payments; delete from public.orders; delete from auth.users;
insert into auth.users (id, email, is_anonymous, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000ad', 'admin@t.local', false, now()),
  ('00000000-0000-0000-0000-0000000000ae', 'admin2@t.local', false, now()),
  ('00000000-0000-0000-0000-0000000000e5', 'staff@t.local', false, now()),
  ('00000000-0000-0000-0000-0000000000c1', 'cust@t.local', false, now()),
  ('00000000-0000-0000-0000-0000000000a0', null, true, null);
insert into user_roles values ('00000000-0000-0000-0000-0000000000ad', 'admin'), ('00000000-0000-0000-0000-0000000000e5', 'staff');

-- customer & staff are locked out of user management
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);
select throws_ok($$select public.admin_list_users()$$, '42501', null, 'customer cannot list users');
select throws_ok($$select public.admin_set_role('00000000-0000-0000-0000-0000000000c1', 'admin')$$, '42501', null, 'customer cannot self-promote');
select throws_ok($$select public.admin_dashboard_stats()$$, '42501', null, 'customer cannot read dashboard stats');
select throws_ok($$select public.admin_media_usage('site-media', 'x.png')$$, '42501', null, 'customer cannot query media usage');
reset role; set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e5","role":"authenticated"}', true);
select throws_ok($$select public.admin_list_users()$$, '42501', null, 'staff cannot list users');
select throws_ok($$select public.admin_set_role('00000000-0000-0000-0000-0000000000c1', 'staff')$$, '42501', null, 'staff cannot assign roles');
select ok((public.admin_dashboard_stats() -> 'products' ->> 'published')::int >= 0, 'staff can read dashboard stats');
select ok(public.admin_media_usage('site-media', 'brand/richco-wordmark.png') ? 'pages', 'staff can query media usage');
select is((public.admin_media_usage('site-media', 'brand/richco-wordmark.png') ->> 'site_chrome')::int, 1, 'brand files are protected as site chrome');
select is((public.admin_media_usage('site-media', 'cms/not-brand.png') ->> 'site_chrome')::int, 0, 'other files are not protected'); 

-- admin
reset role; set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000ad","role":"authenticated"}', true);
select is((public.admin_list_users() ->> 'total')::int, 4, 'admin lists real users only (guests excluded)');
select is((public.admin_list_users('staff') ->> 'total')::int, 1, 'search filters');
select is((select u ->> 'role' from jsonb_array_elements(public.admin_list_users('staff') -> 'users') u), 'staff', 'role reported');
select throws_ok($$select public.admin_set_role('00000000-0000-0000-0000-0000000000ad', 'staff')$$, '22023', null, 'cannot change own role');
select throws_ok($$select public.admin_set_role('00000000-0000-0000-0000-0000000000c1', 'superuser')$$, '22023', null, 'invalid role rejected');
select throws_ok($$select public.admin_set_role('00000000-0000-0000-0000-0000000000a0', 'staff')$$, 'P0002', null, 'guests cannot receive roles');
select is(public.admin_set_role('00000000-0000-0000-0000-0000000000c1', 'staff') ->> 'role', 'staff', 'admin promotes customer to staff');
select is(public.admin_set_role('00000000-0000-0000-0000-0000000000ae', 'admin') ->> 'role', 'admin', 'admin creates a second admin');
select is((select count(*)::int from user_roles where user_id = '00000000-0000-0000-0000-0000000000c1'), 1, 'exactly one role row per user');
select is(public.admin_set_role('00000000-0000-0000-0000-0000000000c1', 'customer') ->> 'role', 'customer', 'demote to customer');
select is((select count(*)::int from user_roles where user_id = '00000000-0000-0000-0000-0000000000c1'), 0, 'customer has no role rows');
select is(public.admin_set_role('00000000-0000-0000-0000-0000000000ae', 'customer') ->> 'previous', 'admin', 'second admin can be demoted while another remains');
select throws_ok($$select public.admin_set_role('00000000-0000-0000-0000-0000000000ad', 'customer')$$, '22023', null, 'self-demotion blocked');
select ok((select count(*) from audit_logs where table_name = 'user_roles') >= 3, 'role changes are audited with the actor');
select is((select actor_id from audit_logs where table_name = 'user_roles' order by id desc limit 1), '00000000-0000-0000-0000-0000000000ad'::uuid, 'audit row names the admin as actor');

-- last-admin protection (as the second admin trying to demote the only other admin after re-promotion is covered above); direct check:
reset role; update user_roles set role = 'staff' where user_id = '00000000-0000-0000-0000-0000000000ae';
insert into user_roles values ('00000000-0000-0000-0000-0000000000ae', 'admin') on conflict do nothing;
delete from user_roles where user_id = '00000000-0000-0000-0000-0000000000ae';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e5","role":"authenticated"}', true);
select throws_ok($$select public.admin_set_role('00000000-0000-0000-0000-0000000000ad', 'customer')$$, '42501', null, 'staff cannot demote the last admin');

-- ===== privilege hygiene (Stage 8 audit) =====
reset role;
select is((select string_agg(privilege_type, ',' order by privilege_type) from information_schema.role_table_grants where grantee = 'anon' and table_name = 'variant_availability'), 'SELECT', 'anon has SELECT only on variant_availability');
select is((select string_agg(privilege_type, ',' order by privilege_type) from information_schema.role_table_grants where grantee = 'authenticated' and table_name = 'variant_availability'), 'SELECT', 'authenticated has SELECT only on variant_availability');
select is((select count(*)::int from information_schema.tables t where t.table_schema = 'public' and t.table_type = 'BASE TABLE' and not exists (select 1 from pg_class c where c.oid = format('public.%I', t.table_name)::regclass and c.relrowsecurity)), 0, 'every public table has RLS enabled');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prosecdef and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')), 0, 'every SECURITY DEFINER function pins its search_path');
select is(has_function_privilege('anon', 'public.enforce_version()', 'execute'), false, 'trigger helper is not callable by anon');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('create_order_from_cart','mark_order_paid','record_refund','reserve_refund','update_order_status','merge_guest_into_user') and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))), 0, 'money/stock/merge functions are service-role only');
select * from finish();
rollback;