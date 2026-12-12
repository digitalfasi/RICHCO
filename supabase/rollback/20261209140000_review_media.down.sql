-- Rollback review media table, storage policies, and RPC media field.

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
      pr.created_at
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

DROP TABLE IF EXISTS public.product_review_media;
DROP POLICY IF EXISTS "review media owner read" ON storage.objects;
DROP POLICY IF EXISTS "review media admin read" ON storage.objects;
