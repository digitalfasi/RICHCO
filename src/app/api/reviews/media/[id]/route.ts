import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireStaff } from "@/server/auth";
import { getCustomer } from "@/server/customer";
import { handleError, HttpError } from "@/server/http";

const uuidSchema = z.string().uuid();

/**
 * Visibility-gated delivery for private `review-media` objects.
 * - Published, non-deleted review media is served publicly.
 * - Non-published review media is accessible ONLY to its owner or an Admin.
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    if (!uuidSchema.safeParse(id).success) throw new HttpError(400, "invalid_media_id");

    const admin = createAdminClient();
    const { data: media, error } = await admin
      .from("product_review_media")
      .select("id, storage_path, mime_type, user_id, product_reviews(status, deleted_at, user_id)")
      .eq("id", id)
      .maybeSingle();

    if (error || !media) throw new HttpError(404, "not_found");

    const review = (media.product_reviews ?? null) as {
      status?: string;
      deleted_at?: string | null;
      user_id?: string;
    } | null;

    if (!review || review.deleted_at) throw new HttpError(404, "not_found");

    const isPublic = review.status === "published";
    if (!isPublic) {
      let authorized = false;
      const customer = await getCustomer().catch(() => null);
      if (customer && customer.userId === review.user_id) {
        authorized = true;
      } else {
        try {
          await requireStaff(req, { admin: true });
          authorized = true;
        } catch {
          authorized = false;
        }
      }
      if (!authorized) throw new HttpError(404, "not_found");
    }

    const signed = await admin.storage.from("review-media").createSignedUrl(media.storage_path, 60);
    if (signed.error || !signed.data?.signedUrl) throw new HttpError(500, "media_unavailable");

    const res = NextResponse.redirect(signed.data.signedUrl, 302);
    res.headers.set("Cache-Control", isPublic ? "public, max-age=30" : "private, no-store");
    return res;
  } catch (e) {
    return handleError(e);
  }
}
