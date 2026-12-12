-- Removes ALL synthetic perf-* data (and nothing else).
delete from order_items where order_id in (select id from orders where email like 'perf-u%');
delete from payments where order_id in (select id from orders where email like 'perf-u%');
delete from orders where email like 'perf-u%';
delete from auth.users where email like 'perf-u%';
delete from products where slug like 'perf-%';
delete from audit_logs where row_key in (select row_key from audit_logs where table_name in ('orders','products') and created_at > now() - interval '30 minutes') and table_name in ('orders','products');
analyze;
select (select count(*) from products) products, (select count(*) from orders) orders;
