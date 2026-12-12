-- Phase 2: IST-aware Admin Dashboard overview RPC and analytics indexes.
-- Preserves admin_dashboard_stats() for backward compatibility.

create index if not exists idx_orders_created_at on public.orders (created_at desc);
create index if not exists idx_orders_paid_at on public.orders (paid_at desc) where paid_at is not null;
create index if not exists idx_refunds_created_at on public.refunds (created_at desc) where status = 'processed';

create or replace function public.admin_dashboard_overview(
  p_from date default null,
  p_to date default null
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_to date := coalesce(p_to, (now() at time zone 'Asia/Kolkata')::date);
  v_from date := coalesce(p_from, v_to - 29);
  v_start timestamptz := (v_from::timestamp at time zone 'Asia/Kolkata');
  v_end timestamptz := ((v_to + 1)::timestamp at time zone 'Asia/Kolkata');
  v_collected bigint := 0;
  v_refunded bigint := 0;
  v_paid_orders bigint := 0;
  v_aov_sum bigint := 0;
  v_aov_count bigint := 0;
begin
  if not public.is_staff() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_from > v_to then
    v_from := v_to;
    v_start := (v_from::timestamp at time zone 'Asia/Kolkata');
  end if;

  select coalesce(sum(total_paise), 0), count(*)
    into v_collected, v_paid_orders
    from public.orders
    where paid_at >= v_start and paid_at < v_end;

  select coalesce(sum(amount_paise), 0)
    into v_refunded
    from public.refunds
    where status = 'processed' and created_at >= v_start and created_at < v_end;

  select coalesce(sum(total_paise), 0), count(*)
    into v_aov_sum, v_aov_count
    from public.orders
    where created_at >= v_start and created_at < v_end and paid_at is not null;

  return jsonb_build_object(
    'period', jsonb_build_object('from', v_from, 'to', v_to),
    'orders', jsonb_build_object(
      'new_orders', (select count(*) from public.orders where created_at >= v_start and created_at < v_end),
      'awaiting_payment', (select count(*) from public.orders where status = 'pending_payment'),
      'awaiting_prep', (select count(*) from public.orders where status = 'paid'),
      'being_prepared', (select count(*) from public.orders where status = 'processing'),
      'shipped', (select count(*) from public.orders where status = 'shipped'),
      'refund_required', (select count(*) from public.orders where refund_required = true),
      'paid_orders', v_paid_orders,
      'collected_paise', v_collected,
      'refunded_paise', v_refunded,
      'net_sales_paise', v_collected - v_refunded,
      'aov_paise', case when v_aov_count > 0 then round(v_aov_sum::numeric / v_aov_count)::bigint else 0 end,
      'aov_count', v_aov_count
    ),
    'products', (select jsonb_build_object(
      'published', count(*) filter (where status = 'published'),
      'draft', count(*) filter (where status = 'draft'),
      'archived', count(*) filter (where status = 'archived'),
      'demo', count(*) filter (where is_demo and status <> 'archived')
    ) from public.products),
    'inventory', jsonb_build_object(
      'low_stock_count', (
        select count(*)
        from public.inventory i
        join public.product_variants v on v.id = i.variant_id
        join public.products p on p.id = v.product_id
        where p.status = 'published' and v.is_active
          and (i.quantity - i.reserved) > 0
          and (i.quantity - i.reserved) <= i.low_stock_threshold
      ),
      'out_of_stock_count', (
        select count(*)
        from public.inventory i
        join public.product_variants v on v.id = i.variant_id
        join public.products p on p.id = v.product_id
        where p.status = 'published' and v.is_active
          and (i.quantity - i.reserved) <= 0
      ),
      'alerts', (
        select coalesce(jsonb_agg(x), '[]'::jsonb) from (
          select p.id as product_id, p.name, p.slug, v.sku, v.size_label, (i.quantity - i.reserved) as available, i.low_stock_threshold
          from public.inventory i
          join public.product_variants v on v.id = i.variant_id
          join public.products p on p.id = v.product_id
          where p.status = 'published' and v.is_active
            and (i.quantity - i.reserved) <= i.low_stock_threshold
          order by (i.quantity - i.reserved) asc, p.name asc
          limit 10
        ) x
      )
    ),
    'trend', (
      select coalesce(jsonb_agg(t order by t.day), '[]'::jsonb) from (
        with days as (
          select generate_series(v_from, v_to, interval '1 day')::date as day
        ),
        paid_by_day as (
          select (paid_at at time zone 'Asia/Kolkata')::date as day,
                 coalesce(sum(total_paise), 0) as collected_paise,
                 count(*) as paid_orders
          from public.orders
          where paid_at >= v_start and paid_at < v_end
          group by 1
        ),
        ref_by_day as (
          select (created_at at time zone 'Asia/Kolkata')::date as day,
                 coalesce(sum(amount_paise), 0) as refunded_paise
          from public.refunds
          where status = 'processed' and created_at >= v_start and created_at < v_end
          group by 1
        )
        select d.day,
               coalesce(p.paid_orders, 0) as paid_orders,
               coalesce(p.collected_paise, 0) - coalesce(r.refunded_paise, 0) as net_sales_paise
        from days d
        left join paid_by_day p on p.day = d.day
        left join ref_by_day r on r.day = d.day
      ) t
    )
  );
end;
$$;

revoke all on function public.admin_dashboard_overview(date, date) from public;
grant execute on function public.admin_dashboard_overview(date, date) to authenticated, service_role;
