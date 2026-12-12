-- Rollback for 20261121110000_orders_payments.sql (DESTRUCTIVE: drops all orders/payments data; local/dev only)
drop function if exists public.expire_unpaid_orders(integer), public.update_order_status(uuid, public.order_status, uuid, text, text, text, integer),
  public.record_refund(uuid, text, integer, text, text, uuid, boolean), public.cancel_unpaid_order(uuid, uuid, text), public.attach_provider_order(uuid, text),
  public.mark_payment_failed(text, text, text, text), public.mark_order_paid(text, text, integer, text, boolean), public.create_order_from_cart(uuid, jsonb, text, text, text),
  public.cart_quote(uuid), public._release_order(uuid, text, uuid), public._history(uuid, public.order_status, public.order_status, text, uuid),
  public.compute_shipping(integer), public._setting_int(text);
drop table if exists public.email_outbox, public.payment_webhook_events, public.refunds, public.payments, public.order_status_history, public.order_items, public.orders cascade;
drop sequence if exists public.order_number_seq;
drop type if exists public.payment_state, public.order_payment_status, public.order_status;
-- admin_dashboard_stats: re-run the definition from 20261121100000_admin_dashboard_support.sql