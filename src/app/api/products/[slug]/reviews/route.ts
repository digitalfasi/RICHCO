import { z } from "zod";
import { createPublicClient } from "@/lib/supabase/public";
import { handleError, HttpError, json, dbError } from "@/server/http";
import { getPaginatedProductReviews } from "@/server/services/reviews";

const slugSchema = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(80);

export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug: rawSlug } = await ctx.params;
    const slug = slugSchema.safeParse(rawSlug);
    if (!slug.success) throw new HttpError(400, "invalid_slug");

    const url = new URL(req.url);
    const rawPage = Number(url.searchParams.get("page") ?? "1");
    const requestedPage = Number.isFinite(rawPage) ? Math.floor(rawPage) : 1;

    const db = createPublicClient();
    const { data: product, error } = await db
      .from("products")
      .select("id, slug, name")
      .eq("slug", slug.data)
      .eq("status", "published")
      .maybeSingle();
    if (error) throw dbError(error);
    if (!product) throw new HttpError(404, "not_found");

    const result = await getPaginatedProductReviews(product.id, requestedPage);
    return json({ product, ...result });
  } catch (e) {
    return handleError(e);
  }
}
