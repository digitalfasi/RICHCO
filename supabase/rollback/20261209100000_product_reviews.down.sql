-- Rollback: 20261209100000_product_reviews

BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.product_reviews) THEN
    RAISE EXCEPTION 'Rollback aborted: public.product_reviews contains review data.';
  END IF;
END $$;

DROP FUNCTION IF EXISTS public.list_published_product_reviews(uuid, integer, integer);
DROP FUNCTION IF EXISTS public.get_product_review_summary(uuid);
DROP TABLE IF EXISTS public.product_reviews;
DROP FUNCTION IF EXISTS public.is_verified_customer(uuid);
DROP TYPE IF EXISTS public.review_status;

COMMIT;
