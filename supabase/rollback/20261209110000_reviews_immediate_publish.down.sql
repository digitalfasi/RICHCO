-- Rollback immediate publication policy to pending-default moderation queue.

ALTER TABLE public.product_reviews
  ALTER COLUMN status SET DEFAULT 'pending';

DROP POLICY IF EXISTS reviews_own_i ON public.product_reviews;

CREATE POLICY reviews_own_i ON public.product_reviews
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND status = 'pending'
    AND admin_reply IS NULL
    AND admin_reply_by IS NULL
    AND admin_reply_at IS NULL
    AND moderated_by IS NULL
    AND moderated_at IS NULL
    AND public.is_verified_customer((SELECT auth.uid()))
  );
