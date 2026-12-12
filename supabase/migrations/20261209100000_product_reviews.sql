-- Product reviews & ratings system: schema, strict RLS, verified-customer guard, and SQL aggregation/pagination RPCs.
-- Rollback: supabase/rollback/20261209100000_product_reviews.down.sql

CREATE TYPE public.review_status AS ENUM ('pending', 'published', 'hidden', 'rejected');

-- Verified-customer check: non-anonymous user with confirmed phone or real confirmed email.
CREATE FUNCTION public.is_verified_customer(p_uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = p_uid
      AND NOT u.is_anonymous
      AND (
        u.phone_confirmed_at IS NOT NULL
        OR (u.email_confirmed_at IS NOT NULL AND u.email NOT LIKE '%@phone.richco.invalid')
      )
  );
$$;

REVOKE ALL ON FUNCTION public.is_verified_customer(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_verified_customer(uuid) TO authenticated, service_role;

CREATE TABLE public.product_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  author_name text NOT NULL CHECK (char_length(btrim(author_name)) BETWEEN 1 AND 80),
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title text CHECK (title IS NULL OR char_length(btrim(title)) <= 120),
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 10 AND 2000),
  status public.review_status NOT NULL DEFAULT 'pending',
  admin_reply text CHECK (admin_reply IS NULL OR char_length(btrim(admin_reply)) <= 2000),
  admin_reply_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  admin_reply_at timestamptz,
  moderated_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  moderated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, user_id)
);

CREATE INDEX product_reviews_pub_idx
  ON public.product_reviews (product_id, created_at DESC, id DESC)
  WHERE status = 'published';

CREATE INDEX product_reviews_admin_idx
  ON public.product_reviews (status, created_at DESC, id DESC);

CREATE INDEX product_reviews_user_idx
  ON public.product_reviews (user_id, created_at DESC);

CREATE TRIGGER trg_product_reviews_upd
  BEFORE UPDATE ON public.product_reviews
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.product_reviews ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.product_reviews FROM PUBLIC;
GRANT SELECT (id, product_id, author_name, rating, title, body, status, admin_reply, admin_reply_at, created_at, updated_at)
  ON TABLE public.product_reviews TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.product_reviews TO authenticated;
GRANT ALL ON TABLE public.product_reviews TO service_role;

-- Public reads published reviews only.
CREATE POLICY reviews_public_r ON public.product_reviews
  FOR SELECT TO anon, authenticated
  USING (status = 'published');

-- Customers can read their own reviews regardless of moderation status.
CREATE POLICY reviews_own_r ON public.product_reviews
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- Admins can read all reviews (Staff intentionally excluded from review moderation).
CREATE POLICY reviews_admin_r ON public.product_reviews
  FOR SELECT TO authenticated
  USING (public.is_admin());

-- Verified customers may insert only their own pending review with no admin/moderation fields.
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

-- Only Admins may moderate, edit, reply to, or delete reviews.
CREATE POLICY reviews_admin_u ON public.product_reviews
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY reviews_admin_d ON public.product_reviews
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- SQL aggregation of published-only review statistics.
CREATE FUNCTION public.get_product_review_summary(p_product_id uuid)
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
    AND status = 'published';
$$;

REVOKE ALL ON FUNCTION public.get_product_review_summary(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_product_review_summary(uuid) TO anon, authenticated, service_role;

-- Server-side deterministic pagination of published reviews (newest first, id tie-breaker).
CREATE FUNCTION public.list_published_product_reviews(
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
    AND status = 'published';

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
    ORDER BY pr.created_at DESC, pr.id DESC
    LIMIT v_lim
    OFFSET v_off
  ) r;

  RETURN jsonb_build_object('total_count', v_total, 'reviews', v_rows);
END $$;

REVOKE ALL ON FUNCTION public.list_published_product_reviews(uuid, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_published_product_reviews(uuid, integer, integer) TO anon, authenticated, service_role;
