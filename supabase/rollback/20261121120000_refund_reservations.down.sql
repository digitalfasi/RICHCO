-- restore record_refund(7 args) from 20261121110000_orders_payments.sql, then:
drop function if exists public.purge_stale_refund_placeholders(), public.release_refund(uuid), public.reserve_refund(uuid, integer, text, uuid);
