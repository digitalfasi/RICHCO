import "server-only";
import { randomUUID } from "node:crypto";
import { revalidatePath, revalidateTag } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import {
  PDP_PREVIEW_LIMIT,
  PDP_VIEW_ALL_THRESHOLD,
  REVIEWS_PAGE_SIZE,
  REVIEW_STATUSES,
  adminReviewUpdateSchema,
  computeReviewPagination,
  emptyReviewSummary,
  reviewSubmitSchema,
  validateReviewMediaFiles,
  type PaginatedReviewsResult,
  type ProductReviewOverview,
  type PublicReviewItem,
  type ReviewMediaItem,
  type ReviewStatus,
  type ReviewSummary,
} from "@/lib/reviews";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/database.types";
import { CMS_TAG, createPublicClient } from "@/lib/supabase/public";
import type { Customer } from "../customer";
import { HttpError, dbError } from "../http";
import type { Db } from "../repositories/db";

export interface CustomerExistingReview {
  id: string;
  rating: number;
  title: string | null;
  body: string;
  authorName: string;
  status: ReviewStatus | "removed";
  adminReply: string | null;
  adminReplyAt: string | null;
  createdAt: string;
  media: ReviewMediaItem[];
}

export interface CustomerReviewEligibility {
  authenticated: boolean;
  verified: boolean;
  canSubmit: boolean;
  hasDisplayName: boolean;
  existingReview: CustomerExistingReview | null;
}

export interface AdminReviewItem {
  id: string;
  productId: string;
  productName: string;
  productSlug: string;
  userId: string;
  authorName: string;
  rating: number;
  title: string | null;
  body: string;
  status: ReviewStatus;
  adminReply: string | null;
  adminReplyAt: string | null;
  moderatedAt: string | null;
  createdAt: string;
  updatedAt: string;
  media: ReviewMediaItem[];
}

export const adminReviewQuerySchema = z.object({
  productId: z.string().uuid().optional(),
  status: z.enum(REVIEW_STATUSES).optional(),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(REVIEWS_PAGE_SIZE),
});

function parseSummary(raw: unknown): ReviewSummary {
  if (!raw || typeof raw !== "object") return emptyReviewSummary();
  const obj = raw as Record<string, unknown>;
  const dist = (obj.distribution && typeof obj.distribution === "object" ? obj.distribution : {}) as Record<string, unknown>;
  return {
    totalCount: Number(obj.total_count ?? 0),
    averageRating: Number(obj.average_rating ?? 0),
    distribution: {
      "5": Number(dist["5"] ?? 0),
      "4": Number(dist["4"] ?? 0),
      "3": Number(dist["3"] ?? 0),
      "2": Number(dist["2"] ?? 0),
      "1": Number(dist["1"] ?? 0),
    },
  };
}

function parseMediaList(raw: unknown): ReviewMediaItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((m) => {
      const obj = m as Record<string, unknown>;
      const mediaType = obj.media_type === "video" ? "video" : obj.media_type === "image" ? "image" : null;
      if (!mediaType) return null;
      return {
        id: String(obj.id ?? ""),
        mediaType,
        mimeType: String(obj.mime_type ?? ""),
        url: String(obj.url ?? `/api/reviews/media/${String(obj.id ?? "")}`),
      } satisfies ReviewMediaItem;
    })
    .filter((x): x is ReviewMediaItem => x !== null && x.id.length > 0);
}

function parsePublicRows(raw: unknown): { totalCount: number; rows: PublicReviewItem[] } {
  if (!raw || typeof raw !== "object") return { totalCount: 0, rows: [] };
  const obj = raw as Record<string, unknown>;
  const list = Array.isArray(obj.reviews) ? obj.reviews : [];
  const rows: PublicReviewItem[] = list.map((item) => {
    const r = item as Record<string, unknown>;
    return {
      id: String(r.id ?? ""),
      rating: Number(r.rating ?? 0),
      title: typeof r.title === "string" ? r.title : null,
      body: String(r.body ?? ""),
      authorName: String(r.author_name ?? "Verified Customer"),
      adminReply: typeof r.admin_reply === "string" ? r.admin_reply : null,
      adminReplyAt: typeof r.admin_reply_at === "string" ? r.admin_reply_at : null,
      createdAt: String(r.created_at ?? ""),
      media: parseMediaList(r.media),
    };
  });
  return { totalCount: Number(obj.total_count ?? 0), rows };
}

/** Purges cached public review data and ISR pages immediately after Admin moderation/reply changes. */
export function revalidateProductReviewPaths(slug?: string | null): void {
  revalidateTag(CMS_TAG, { expire: 0 });
  if (slug) {
    revalidatePath(`/product/${slug}`);
    revalidatePath(`/product/${slug}/reviews`);
  }
  after(() => {
    revalidateTag(CMS_TAG, { expire: 0 });
    if (slug) {
      revalidatePath(`/product/${slug}`);
      revalidatePath(`/product/${slug}/reviews`);
    }
  });
}

/** Public PDP review overview: published-only stats, 5★–1★ distribution, and latest 3 published reviews. */
export async function getProductReviewOverview(
  productId: string,
  opts: { fresh?: boolean } = {},
): Promise<ProductReviewOverview> {
  const db = opts.fresh ? createAdminClient() : createPublicClient();
  const [summaryRes, listRes] = await Promise.all([
    db.rpc("get_product_review_summary", { p_product_id: productId }),
    db.rpc("list_published_product_reviews", { p_product_id: productId, p_limit: PDP_PREVIEW_LIMIT, p_offset: 0 }),
  ]);
  if (summaryRes.error) throw dbError(summaryRes.error);
  if (listRes.error) throw dbError(listRes.error);

  const summary = parseSummary(summaryRes.data);
  const { rows } = parsePublicRows(listRes.data);

  return {
    summary,
    reviews: rows,
    hasMoreThanThreshold: summary.totalCount > PDP_VIEW_ALL_THRESHOLD,
  };
}

/** Server-side paginated published reviews (20 per page, newest first with id tie-breaker). */
export async function getPaginatedProductReviews(
  productId: string,
  requestedPage: number,
  pageSize = REVIEWS_PAGE_SIZE,
): Promise<PaginatedReviewsResult> {
  const db = createPublicClient();
  const summaryRes = await db.rpc("get_product_review_summary", { p_product_id: productId });
  if (summaryRes.error) throw dbError(summaryRes.error);

  const summary = parseSummary(summaryRes.data);
  const pagination = computeReviewPagination(summary.totalCount, requestedPage, pageSize);

  let reviews: PublicReviewItem[] = [];
  if (summary.totalCount > 0 && !pagination.outOfRange) {
    const listRes = await db.rpc("list_published_product_reviews", {
      p_product_id: productId,
      p_limit: pagination.pageSize,
      p_offset: pagination.offset,
    });
    if (listRes.error) throw dbError(listRes.error);
    reviews = parsePublicRows(listRes.data).rows;
  }

  return { summary, reviews, pagination };
}

function resolveDisplayName(profileName: string | null | undefined, storedAuthorName: string | null | undefined): string {
  const fromProfile = (profileName ?? "").trim();
  if (fromProfile.length > 0) return fromProfile.slice(0, 80);
  const fromReview = (storedAuthorName ?? "").trim();
  if (fromReview.length > 0 && fromReview !== "RICHCO Customer") return fromReview.slice(0, 80);
  return "Verified Customer";
}

/** Checks server-side customer verification status, display name availability, and whether they already reviewed this product. */
export async function getCustomerReviewEligibility(c: Customer | null, productId: string): Promise<CustomerReviewEligibility> {
  if (!c) {
    return { authenticated: false, verified: false, canSubmit: false, hasDisplayName: false, existingReview: null };
  }

  const admin = createAdminClient();
  const [verifiedRes, profileRes, ownRes] = await Promise.all([
    admin.rpc("is_verified_customer", { p_uid: c.userId }),
    c.db.from("profiles").select("full_name").eq("id", c.userId).maybeSingle(),
    c.db
      .from("product_reviews")
      .select("id, rating, title, body, author_name, status, admin_reply, admin_reply_at, created_at, deleted_at")
      .eq("product_id", productId)
      .eq("user_id", c.userId)
      .maybeSingle(),
  ]);
  if (verifiedRes.error) throw dbError(verifiedRes.error);
  if (profileRes.error) throw dbError(profileRes.error);
  if (ownRes.error) throw dbError(ownRes.error);

  const verified = Boolean(verifiedRes.data);
  const hasDisplayName = (profileRes.data?.full_name ?? "").trim().length > 0;
  let ownMedia: ReviewMediaItem[] = [];
  if (ownRes.data && !ownRes.data.deleted_at) {
    const mRes = await c.db
      .from("product_review_media")
      .select("id, media_type, mime_type")
      .eq("review_id", ownRes.data.id)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });
    if (!mRes.error) {
      ownMedia = (mRes.data ?? []).map((m) => ({
        id: m.id,
        mediaType: m.media_type === "video" ? "video" : "image",
        mimeType: m.mime_type,
        url: `/api/reviews/media/${m.id}`,
      }));
    }
  }
  const existing: CustomerExistingReview | null = ownRes.data
    ? {
        id: ownRes.data.id,
        rating: ownRes.data.rating,
        title: ownRes.data.title,
        body: ownRes.data.body,
        authorName: resolveDisplayName(profileRes.data?.full_name, ownRes.data.author_name),
        status: ownRes.data.deleted_at ? "removed" : (ownRes.data.status as ReviewStatus),
        adminReply: !ownRes.data.deleted_at && ownRes.data.status === "published" ? ownRes.data.admin_reply : null,
        adminReplyAt: !ownRes.data.deleted_at && ownRes.data.status === "published" ? ownRes.data.admin_reply_at : null,
        createdAt: ownRes.data.created_at,
        media: ownMedia,
      }
    : null;

  return {
    authenticated: true,
    verified,
    canSubmit: verified && existing === null,
    hasDisplayName,
    existingReview: existing,
  };
}

/** Submits a new verified customer review as immediately `published`. Enforces verification, trusted profile name, and 1-review-per-product. */
export async function submitCustomerReview(c: Customer, rawInput: unknown, files: File[] = []) {
  const input = reviewSubmitSchema.parse(rawInput);

  // Validate all attached media files (magic bytes, counts, byte limits) before touching DB or Storage.
  const rawFiles = await Promise.all(
    files.map(async (f) => ({
      size: f.size,
      bytes: new Uint8Array(await f.arrayBuffer()),
    })),
  );
  const mediaCheck = validateReviewMediaFiles(rawFiles);
  if (!mediaCheck.ok) {
    throw new HttpError(422, mediaCheck.code);
  }

  const admin = createAdminClient();
  const [verifiedRes, productRes, profileRes] = await Promise.all([
    admin.rpc("is_verified_customer", { p_uid: c.userId }),
    c.db.from("products").select("id, slug, status").eq("id", input.productId).eq("status", "published").maybeSingle(),
    c.db.from("profiles").select("full_name").eq("id", c.userId).maybeSingle(),
  ]);

  if (verifiedRes.error) throw dbError(verifiedRes.error);
  if (!verifiedRes.data) throw new HttpError(403, "verification_required");

  if (productRes.error) throw dbError(productRes.error);
  if (!productRes.data) throw new HttpError(404, "product_not_found");

  if (profileRes.error) throw dbError(profileRes.error);
  const savedName = (profileRes.data?.full_name ?? "").trim();

  let authorName: string;
  if (savedName.length > 0) {
    authorName = savedName.slice(0, 80);
  } else {
    if (!input.authorName) {
      throw new HttpError(422, "name_required");
    }
    authorName = input.authorName;
    const { error: profUpdateErr } = await c.db
      .from("profiles")
      .update({ full_name: authorName })
      .eq("id", c.userId);
    if (profUpdateErr) throw dbError(profUpdateErr);
  }

  const { data, error } = await c.db
    .from("product_reviews")
    .insert({
      product_id: input.productId,
      user_id: c.userId,
      author_name: authorName,
      rating: input.rating,
      title: input.title,
      body: input.body,
      status: "published",
    })
    .select("id, product_id, rating, title, body, author_name, status, created_at")
    .single();

  if (error) {
    if (error.code === "23505") throw new HttpError(409, "duplicate_review");
    throw dbError(error);
  }

  const uploadedPaths: string[] = [];
  if (mediaCheck.files.length > 0) {
    try {
      const mediaRecords: Array<{
        review_id: string;
        user_id: string;
        media_type: "image" | "video";
        storage_path: string;
        mime_type: string;
        bytes: number;
        sort_order: number;
      }> = [];

      for (let idx = 0; idx < mediaCheck.files.length; idx++) {
        const mf = mediaCheck.files[idx];
        const path = `${c.userId}/${data.id}/${randomUUID()}.${mf.ext}`;
        const up = await admin.storage.from("review-media").upload(path, mf.bytes, {
          contentType: mf.mime,
          upsert: false,
        });
        if (up.error) throw new Error(up.error.message);
        uploadedPaths.push(path);
        mediaRecords.push({
          review_id: data.id,
          user_id: c.userId,
          media_type: mf.mediaType,
          storage_path: path,
          mime_type: mf.mime,
          bytes: mf.size,
          sort_order: idx,
        });
      }

      const mIns = await c.db.from("product_review_media").insert(mediaRecords);
      if (mIns.error) throw dbError(mIns.error);
    } catch {
      if (uploadedPaths.length > 0) {
        await admin.storage.from("review-media").remove(uploadedPaths).catch(() => undefined);
      }
      await admin.from("product_reviews").delete().eq("id", data.id);
      throw new HttpError(500, "media_upload_failed");
    }
  }

  revalidateProductReviewPaths(productRes.data.slug);
  const overview = await getProductReviewOverview(input.productId, { fresh: true });
  const createdMedia = overview.reviews.find((r) => r.id === data.id)?.media ?? [];
  return { review: { ...data, media: createdMedia }, overview };
}

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (m) => `\\${m}`);

/** Admin-only listing with filtering by product, status, rating, and search query + server-side pagination. */
export async function adminListReviews(db: Db, rawQuery: unknown) {
  const query = adminReviewQuerySchema.parse(rawQuery);
  const from = (query.page - 1) * query.pageSize;
  const to = from + query.pageSize - 1;

  let req = db
    .from("product_reviews")
    .select(
      "id, product_id, user_id, author_name, rating, title, body, status, admin_reply, admin_reply_at, moderated_at, created_at, updated_at, products(id, name, slug)",
      { count: "exact" },
    )
    .is("deleted_at", null);

  if (query.productId) req = req.eq("product_id", query.productId);
  if (query.status) req = req.eq("status", query.status);
  if (query.rating) req = req.eq("rating", query.rating);
  if (query.q) {
    const safe = `%${escapeLike(query.q)}%`;
    req = req.or(`author_name.ilike.${safe},title.ilike.${safe},body.ilike.${safe},admin_reply.ilike.${safe}`);
  }

  const [reviewsRes, productsRes] = await Promise.all([
    req.order("created_at", { ascending: false }).order("id", { ascending: false }).range(from, to),
    db.from("products").select("id, name, slug").order("name", { ascending: true }),
  ]);

  if (reviewsRes.error) throw dbError(reviewsRes.error);
  if (productsRes.error) throw dbError(productsRes.error);

  const userIds = Array.from(new Set((reviewsRes.data ?? []).map((r) => r.user_id)));
  const reviewIds = (reviewsRes.data ?? []).map((r) => r.id);
  const profileMap = new Map<string, string | null>();
  const mediaMap = new Map<string, ReviewMediaItem[]>();

  const [profRes, mediaRes] = await Promise.all([
    userIds.length > 0 ? db.from("profiles").select("id, full_name").in("id", userIds) : Promise.resolve({ data: [], error: null }),
    reviewIds.length > 0
      ? db
          .from("product_review_media")
          .select("id, review_id, media_type, mime_type")
          .in("review_id", reviewIds)
          .order("sort_order", { ascending: true })
          .order("created_at", { ascending: true })
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (!profRes.error) {
    for (const p of profRes.data ?? []) profileMap.set(p.id, p.full_name);
  }
  if (!mediaRes.error) {
    for (const m of mediaRes.data ?? []) {
      const list = mediaMap.get(m.review_id) ?? [];
      list.push({
        id: m.id,
        mediaType: m.media_type === "video" ? "video" : "image",
        mimeType: m.mime_type,
        url: `/api/reviews/media/${m.id}`,
      });
      mediaMap.set(m.review_id, list);
    }
  }

  const items: AdminReviewItem[] = (reviewsRes.data ?? []).map((row) => {
    const prod = (row.products ?? null) as { id?: string; name?: string; slug?: string } | null;
    return {
      id: row.id,
      productId: row.product_id,
      productName: prod?.name ?? "Unknown product",
      productSlug: prod?.slug ?? "",
      userId: row.user_id,
      authorName: resolveDisplayName(profileMap.get(row.user_id), row.author_name),
      rating: row.rating,
      title: row.title,
      body: row.body,
      status: row.status as ReviewStatus,
      adminReply: row.admin_reply,
      adminReplyAt: row.admin_reply_at,
      moderatedAt: row.moderated_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      media: mediaMap.get(row.id) ?? [],
    };
  });

  return {
    items,
    total: reviewsRes.count ?? 0,
    page: query.page,
    pageSize: query.pageSize,
    products: productsRes.data ?? [],
  };
}

/** Admin-only moderation (publish/hide/reject) and official reply management. Customer content is immutable. */
export async function adminUpdateReview(db: Db, actorId: string, reviewId: string, rawInput: unknown) {
  const input = adminReviewUpdateSchema.parse(rawInput);

  const existingRes = await db
    .from("product_reviews")
    .select("id, product_id, products(slug)")
    .eq("id", reviewId)
    .is("deleted_at", null)
    .maybeSingle();
  if (existingRes.error) throw dbError(existingRes.error);
  if (!existingRes.data) throw new HttpError(404, "not_found");

  const patch: Database["public"]["Tables"]["product_reviews"]["Update"] = {};
  const now = new Date().toISOString();

  if (input.status !== undefined) {
    patch.status = input.status;
    patch.moderated_by = actorId;
    patch.moderated_at = now;
  }
  if (input.adminReply !== undefined) {
    patch.admin_reply = input.adminReply;
    patch.admin_reply_by = input.adminReply === null ? null : actorId;
    patch.admin_reply_at = input.adminReply === null ? null : now;
  }

  const { data, error } = await db
    .from("product_reviews")
    .update(patch)
    .eq("id", reviewId)
    .is("deleted_at", null)
    .select("id, product_id, user_id, author_name, rating, title, body, status, admin_reply, admin_reply_at, moderated_at, created_at, updated_at")
    .single();
  if (error) throw dbError(error);

  const slug = ((existingRes.data.products ?? null) as { slug?: string } | null)?.slug;
  revalidateProductReviewPaths(slug);
  return data;
}

/** Admin-only soft-delete tombstone + safe cleanup of associated Storage media while preserving (product_id, user_id) uniqueness. */
export async function adminDeleteReview(db: Db, actorId: string, reviewId: string) {
  const existingRes = await db
    .from("product_reviews")
    .select("id, products(slug)")
    .eq("id", reviewId)
    .is("deleted_at", null)
    .maybeSingle();
  if (existingRes.error) throw dbError(existingRes.error);
  if (!existingRes.data) throw new HttpError(404, "not_found");

  const admin = createAdminClient();
  const mediaRes = await admin.from("product_review_media").select("storage_path").eq("review_id", reviewId);
  const paths = (mediaRes.data ?? []).map((m) => m.storage_path).filter(Boolean);

  const now = new Date().toISOString();
  const { error } = await db
    .from("product_reviews")
    .update({
      deleted_at: now,
      deleted_by: actorId,
      status: "hidden",
      moderated_by: actorId,
      moderated_at: now,
    })
    .eq("id", reviewId)
    .is("deleted_at", null);
  if (error) throw dbError(error);

  if (paths.length > 0) {
    await admin.storage.from("review-media").remove(paths).catch(() => undefined);
    await admin.from("product_review_media").delete().eq("review_id", reviewId);
  }

  const slug = ((existingRes.data.products ?? null) as { slug?: string } | null)?.slug;
  revalidateProductReviewPaths(slug);
  return { ok: true };
}
