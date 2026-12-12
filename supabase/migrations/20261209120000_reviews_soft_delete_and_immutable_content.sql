-- 1. Soft-delete tombstone columns so deleted reviews preserve (product_id, user_id) uniqueness.
ALTER TABLE public.product_reviews
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz,
  ADD COLUMN IF NOT EXISTS deleted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

-- 2. Exclude soft-deleted reviews from public visibility and statistics.
DROP POLICY IF EXISTS reviews_public_r ON public.product_reviews;
CREATE POLICY reviews_public_r ON public.product_reviews
  FOR SELECT TO anon, authenticated
  USING (status = 'published' AND deleted_at IS NULL);

-- Prevent hard deletes via authenticated RLS; Admin uses soft-delete UPDATE (deleted_at, deleted_by).
DROP POLICY IF EXISTS reviews_admin_d ON public.product_reviews;

-- 3. Enforce immutability of customer-written review content on UPDATE (Admin may only moderate/reply/soft-delete).
CREATE OR REPLACE FUNCTION public.enforce_product_review_content_immutability()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.product_id IS DISTINCT FROM OLD.product_id
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.author_name IS DISTINCT FROM OLD.author_name
     OR NEW.rating IS DISTINCT FROM OLD.rating
     OR NEW.title IS DISTINCT FROM OLD.title
     OR NEW.body IS DISTINCT FROM OLD.body
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'customer_review_content_immutable' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_product_reviews_immutable_content ON public.product_reviews;
CREATE TRIGGER trg_product_reviews_immutable_content
  BEFORE UPDATE ON public.product_reviews
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_product_review_content_immutability();

-- 4. Update public summary and listing RPCs to exclude soft-deleted reviews.
CREATE OR REPLACE FUNCTION public.get_product_review_summary(p_product_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'total_count', count(*)::int,
    'average_rating', COALESCE(round(avg(rating)::numeric, 1), 0.0)::float8,
    'distribution', jsonb_build_object(
      '5', count(*) FILTER (WHERE rating = 5)::int,
      '4', count(*) FILTER (WHERE rating = 4)::int,
      '3', count(*) FILTER (WHERE rating = 3)::int,
      '2', count(*) FILTER (WHERE rating = 2)::int,
      '1', count(*) FILTER (WHERE rating = 1)::int
    )
  )
  FROM public.product_reviews
  WHERE product_id = p_product_id
    AND status = 'published'
    AND deleted_at IS NULL;
$$;

CREATE OR REPLACE FUNCTION public.list_published_product_reviews(
  p_product_id uuid,
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_total integer;
  v_rows jsonb;
  v_lim integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_off integer := greatest(coalesce(p_offset, 0), 0);
BEGIN
  SELECT count(*)::int INTO v_total
  FROM public.product_reviews
  WHERE product_id = p_product_id
    AND status = 'published'
    AND deleted_at IS NULL;

  SELECT coalesce(jsonb_agg(r), '[]'::jsonb) INTO v_rows
  FROM (
    SELECT
      pr.id,
      pr.rating,
      pr.title,
      pr.body,
      pr.author_name,
      pr.admin_reply,
      pr.admin_reply_at,
      pr.created_at
    FROM public.product_reviews pr
    WHERE pr.product_id = p_product_id
      AND pr.status = 'published'
      AND pr.deleted_at IS NULL
    ORDER BY pr.created_at DESC, pr.id DESC
    LIMIT v_lim
    OFFSET v_off
  ) r;

  RETURN jsonb_build_object(
    'total_count', v_total,
    'reviews', v_rows
  );
END;
$$;
