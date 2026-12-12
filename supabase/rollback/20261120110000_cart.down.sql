-- Rollback for 20261120110000_cart.sql (DESTRUCTIVE to cart data; local/dev only)
drop function if exists public.set_cart_item(uuid, integer, boolean);
drop table if exists public.cart_items;
