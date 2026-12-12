-- Rollback product_size_guides table and policies.

DROP TRIGGER IF EXISTS trg_product_size_guides_upd ON public.product_size_guides;
DROP TABLE IF EXISTS public.product_size_guides;
