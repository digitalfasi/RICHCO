-- Dedicated private Storage bucket + product_review_media table + RLS + public RPC media array.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'review-media',
  'review-media',
  false,
  31457280,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm']
)
ON CONFLICT (id) DO UPDATE
SET
  public = false,
  file_size_limit = 31457280,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm'];

-- Customers may only read their own objects; Admins may read all objects in review-media.
-- Writes/deletes happen server-side via validated upload/cleanup routes (never publicly writable).
CREATE POLICY "review media owner read" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'review-media'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

CREATE POLICY "review media admin read" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'review-media'
    AND public.is_admin()
  );

CREATE TABLE IF NOT EXISTS public.product_review_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id uuid NOT NULL REFERENCES public.product_reviews(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  media_type text NOT NULL CHECK (media_type IN ('image', 'video')),
  storage_path text NOT NULL UNIQUE,
  mime_type text NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm')),
  bytes integer NOT NULL CHECK (bytes > 0 AND bytes <= 31457280),
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS product_review_media_review_idx
  ON public.product_review_media (review_id, sort_order, created_at);

ALTER TABLE public.product_review_media ENABLE ROW LEVEL SECURITY;

-- Public storefront can only see media belonging to published, non-deleted reviews.
CREATE POLICY review_media_public_r ON public.product_review_media
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.product_reviews pr
      WHERE pr.id = review_id
        AND pr.status = 'published'
        AND pr.deleted_at IS NULL
    )
  );

-- Customers can see media on their own reviews.
CREATE POLICY review_media_own_r ON public.product_review_media
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- Only Admins can see all review media (pending/hidden/rejected) for moderation.
CREATE POLICY review_media_admin_r ON public.product_review_media
  FOR SELECT TO authenticated
  USING (public.is_admin());

-- Customers can insert media records only for their own active review.
CREATE POLICY review_media_own_i ON public.product_review_media
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.product_reviews pr
      WHERE pr.id = review_id
        AND pr.user_id = (SELECT auth.uid())
        AND pr.deleted_at IS NULL
    )
  );

REVOKE ALL ON public.product_review_media FROM PUBLIC;
GRANT SELECT ON public.product_review_media TO anon, authenticated;
GRANT INSERT ON public.product_review_media TO authenticated;
GRANT ALL ON public.product_review_media TO service_role;

-- Update public review listing RPC to include media attachments for published reviews.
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
      COALESCE(
        NULLIF(btrim(p.full_name), ''),
        NULLIF(NULLIF(btrim(pr.author_name), ''), 'RICHCO Customer'),
        'Verified Customer'
      ) AS author_name,
      pr.admin_reply,
      pr.admin_reply_at,
      pr.created_at,
      COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', m.id,
            'media_type', m.media_type,
            'mime_type', m.mime_type,
            'url', '/api/reviews/media/' || m.id::text
          )
          ORDER BY m.sort_order ASC, m.created_at ASC
        )
        FROM public.product_review_media m
        WHERE m.review_id = pr.id
      ), '[]'::jsonb) AS media
    FROM public.product_reviews pr
    LEFT JOIN public.profiles p ON p.id = pr.user_id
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
