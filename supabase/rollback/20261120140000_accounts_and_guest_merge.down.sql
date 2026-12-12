drop function if exists public.merge_guest_into_user(uuid, uuid);
drop trigger if exists trg_addresses_promote on public.addresses;
drop trigger if exists trg_addresses_guard on public.addresses;
drop function if exists public.address_promote_default();
drop function if exists public.address_guard();
