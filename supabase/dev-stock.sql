-- DEV-ONLY: gives every variant 10 units so the local shop is usable. NEVER run against production.
-- Recorded in inventory_adjustments with reason 'DEV SEED'. Run: npm run db:dev-stock
update public.inventory set quantity = 10 where quantity = 0;
insert into public.inventory_adjustments (variant_id, delta, quantity_after, reason)
select variant_id, 10, 10, 'DEV SEED' from public.inventory where quantity = 10
  and not exists (select 1 from public.inventory_adjustments a where a.variant_id = inventory.variant_id and a.reason = 'DEV SEED');
