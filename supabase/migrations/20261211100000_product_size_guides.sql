-- Product-specific Size Guides (one independent configuration per product).

CREATE TABLE IF NOT EXISTS public.product_size_guides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL UNIQUE REFERENCES public.products(id) ON DELETE CASCADE,
  is_enabled boolean NOT NULL DEFAULT false,
  title text NOT NULL DEFAULT 'Size Guide',
  description text,
  size_system text NOT NULL DEFAULT 'UK',
  measurement_unit text NOT NULL DEFAULT 'cm',
  columns jsonb NOT NULL DEFAULT '["UK Size","Suggested Foot Length"]'::jsonb,
  rows jsonb NOT NULL DEFAULT '[]'::jsonb,
  fit_recommendation text,
  instructions text,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_product_size_guides_upd
  BEFORE UPDATE ON public.product_size_guides
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.product_size_guides ENABLE ROW LEVEL SECURITY;

-- Public storefront can read only enabled guides belonging to published products.
CREATE POLICY size_guides_public_r ON public.product_size_guides
  FOR SELECT TO anon, authenticated
  USING (
    is_enabled = true
    AND EXISTS (
      SELECT 1
      FROM public.products p
      WHERE p.id = product_id
        AND p.status = 'published'
    )
  );

-- Staff can inspect size guides in the Product Editor.
CREATE POLICY size_guides_staff_r ON public.product_size_guides
  FOR SELECT TO authenticated
  USING (public.is_staff());

-- Only Admins may create, update, or delete product size guides.
CREATE POLICY size_guides_admin_w ON public.product_size_guides
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

REVOKE ALL ON public.product_size_guides FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_size_guides TO authenticated;
GRANT SELECT ON public.product_size_guides TO anon;
GRANT ALL ON public.product_size_guides TO service_role;
