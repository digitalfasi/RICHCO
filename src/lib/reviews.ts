import { z } from "zod";

export const REVIEWS_PAGE_SIZE = 20;
export const PDP_PREVIEW_LIMIT = 3;
export const PDP_VIEW_ALL_THRESHOLD = 4;

export const REVIEW_MIN_BODY = 10;
export const REVIEW_MAX_BODY = 2000;
export const REVIEW_MAX_TITLE = 120;
export const REVIEW_MAX_REPLY = 1000;
export const REVIEW_MIN_NAME = 2;
export const REVIEW_MAX_NAME = 80;

export const REVIEW_MAX_IMAGES = 5;
export const REVIEW_MAX_VIDEOS = 1;
export const REVIEW_MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const REVIEW_MAX_VIDEO_BYTES = 30 * 1024 * 1024;
export const REVIEW_MAX_VIDEO_DURATION_SEC = 30;
export const REVIEW_IMAGE_MIMES = ["image/jpeg", "image/png", "image/webp"] as const;
export const REVIEW_VIDEO_MIMES = ["video/mp4", "video/webm"] as const;

export interface ReviewMediaItem {
  id: string;
  mediaType: "image" | "video";
  mimeType: string;
  url: string;
}

export const REVIEW_STATUSES = ["pending", "published", "hidden", "rejected"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export interface ReviewDistribution {
  "5": number;
  "4": number;
  "3": number;
  "2": number;
  "1": number;
}

export interface ReviewSummary {
  totalCount: number;
  averageRating: number;
  distribution: ReviewDistribution;
}

export interface PublicReviewItem {
  id: string;
  rating: number;
  title: string | null;
  body: string;
  authorName: string;
  adminReply: string | null;
  adminReplyAt: string | null;
  createdAt: string;
  media: ReviewMediaItem[];
}

export interface SniffedReviewMedia {
  mediaType: "image" | "video";
  mime: string;
  ext: string;
}

/** Verifies actual file signature (magic bytes) rather than trusting file extension or client MIME. */
export function sniffReviewMedia(b: Uint8Array): SniffedReviewMedia | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    return { mediaType: "image", mime: "image/jpeg", ext: "jpg" };
  }
  if (b.length >= 4 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    return { mediaType: "image", mime: "image/png", ext: "png" };
  }
  if (
    b.length >= 12 &&
    String.fromCharCode(...b.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...b.slice(8, 12)) === "WEBP"
  ) {
    return { mediaType: "image", mime: "image/webp", ext: "webp" };
  }
  if (b.length >= 8 && String.fromCharCode(...b.slice(4, 8)) === "ftyp") {
    return { mediaType: "video", mime: "video/mp4", ext: "mp4" };
  }
  if (b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) {
    return { mediaType: "video", mime: "video/webm", ext: "webm" };
  }
  return null;
}

export interface ValidatedReviewMediaFile extends SniffedReviewMedia {
  bytes: Uint8Array;
  size: number;
}

/** Validates image/video counts, byte limits, and magic-byte signatures. */
export function validateReviewMediaFiles(
  inputs: Array<{ size: number; bytes: Uint8Array }>,
): { ok: true; files: ValidatedReviewMediaFile[] } | { ok: false; code: string; message: string } {
  const validated: ValidatedReviewMediaFile[] = [];
  let imageCount = 0;
  let videoCount = 0;

  for (const item of inputs) {
    if (item.size <= 0) {
      return { ok: false, code: "empty_media_file", message: "Empty files cannot be uploaded." };
    }
    const kind = sniffReviewMedia(item.bytes);
    if (!kind) {
      return {
        ok: false,
        code: "unsupported_media_type",
        message: "Only JPEG, PNG, WebP images and MP4, WebM videos are supported.",
      };
    }
    if (kind.mediaType === "image") {
      imageCount += 1;
      if (imageCount > REVIEW_MAX_IMAGES) {
        return {
          ok: false,
          code: "too_many_images",
          message: `You can upload at most ${REVIEW_MAX_IMAGES} images per review.`,
        };
      }
      if (item.size > REVIEW_MAX_IMAGE_BYTES) {
        return {
          ok: false,
          code: "image_too_large",
          message: "Each image must be 5 MB or smaller.",
        };
      }
    } else {
      videoCount += 1;
      if (videoCount > REVIEW_MAX_VIDEOS) {
        return {
          ok: false,
          code: "too_many_videos",
          message: `You can upload at most ${REVIEW_MAX_VIDEOS} video per review.`,
        };
      }
      if (item.size > REVIEW_MAX_VIDEO_BYTES) {
        return {
          ok: false,
          code: "video_too_large",
          message: "Video must be 30 MB or smaller.",
        };
      }
    }
    validated.push({ ...kind, bytes: item.bytes, size: item.size });
  }

  return { ok: true, files: validated };
}

export interface ProductReviewOverview {
  summary: ReviewSummary;
  reviews: PublicReviewItem[];
  hasMoreThanThreshold: boolean;
}

export interface ReviewPaginationMeta {
  page: number;
  requestedPage: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  offset: number;
  outOfRange: boolean;
  hasPrev: boolean;
  hasNext: boolean;
  pageNumbers: Array<number | "ellipsis">;
}

export interface PaginatedReviewsResult {
  summary: ReviewSummary;
  reviews: PublicReviewItem[];
  pagination: ReviewPaginationMeta;
}

/** Strips angle brackets and unsafe control characters so stored text is always plain text. */
export function sanitizeReviewText(input: string): string {
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/[<>]/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export const reviewSubmitSchema = z.object({
  productId: z.string().uuid("Invalid product identifier."),
  authorName: z
    .string()
    .nullish()
    .transform((v) => {
      if (!v) return undefined;
      const clean = sanitizeReviewText(v).replace(/\s+/g, " ");
      return clean.length > 0 ? clean : undefined;
    })
    .refine(
      (v) => v === undefined || (v.length >= REVIEW_MIN_NAME && v.length <= REVIEW_MAX_NAME),
      `Name must be between ${REVIEW_MIN_NAME} and ${REVIEW_MAX_NAME} characters.`,
    ),
  rating: z.coerce.number().int().min(1, "Please select a rating from 1 to 5 stars.").max(5, "Rating cannot exceed 5 stars."),
  title: z
    .string()
    .nullish()
    .transform((v) => {
      if (!v) return null;
      const clean = sanitizeReviewText(v);
      return clean.length > 0 ? clean : null;
    })
    .refine((v) => v === null || v.length <= REVIEW_MAX_TITLE, `Title must be ${REVIEW_MAX_TITLE} characters or fewer.`),
  body: z
    .string()
    .transform((v) => sanitizeReviewText(v))
    .refine((v) => v.length >= REVIEW_MIN_BODY, `Please share at least ${REVIEW_MIN_BODY} characters about your experience.`)
    .refine((v) => v.length <= REVIEW_MAX_BODY, `Review must be ${REVIEW_MAX_BODY} characters or fewer.`),
});

export const ADMIN_MODERATION_STATUSES = ["published", "hidden", "rejected"] as const;

export const adminReviewUpdateSchema = z
  .object({
    status: z.enum(ADMIN_MODERATION_STATUSES).optional(),
    adminReply: z
      .string()
      .nullish()
      .transform((v) => {
        if (v === undefined) return undefined;
        if (v === null) return null;
        const clean = sanitizeReviewText(v);
        return clean.length > 0 ? clean : null;
      })
      .refine((v) => v === undefined || v === null || v.length <= REVIEW_MAX_REPLY, `Reply max ${REVIEW_MAX_REPLY} chars`)
      .optional(),
  })
  .strict()
  .refine(
    (v) => v.status !== undefined || v.adminReply !== undefined,
    "At least status or adminReply must be provided.",
  );

export function emptyReviewSummary(): ReviewSummary {
  return {
    totalCount: 0,
    averageRating: 0,
    distribution: { "5": 0, "4": 0, "3": 0, "2": 0, "1": 0 },
  };
}

/**
 * Computes deterministic server-side pagination metadata.
 * When `requestedPage` is outside `1..totalPages` (and totalCount > 0), marks `outOfRange = true`
 * while preserving `requestedPage` and clamping `page` safely.
 */
export function computeReviewPagination(
  totalCount: number,
  requestedPage: number,
  pageSize = REVIEWS_PAGE_SIZE,
): ReviewPaginationMeta {
  const safeTotal = Math.max(0, Math.floor(totalCount));
  const safeSize = Math.max(1, Math.floor(pageSize));
  const totalPages = Math.max(1, Math.ceil(safeTotal / safeSize));
  const normalizedRequest = Number.isFinite(requestedPage) && requestedPage >= 1 ? Math.floor(requestedPage) : 1;
  const outOfRange = safeTotal > 0 ? normalizedRequest > totalPages || requestedPage < 1 : normalizedRequest > 1 || requestedPage < 1;
  const page = Math.min(Math.max(1, normalizedRequest), totalPages);
  const offset = (page - 1) * safeSize;

  return {
    page,
    requestedPage: normalizedRequest,
    pageSize: safeSize,
    totalCount: safeTotal,
    totalPages,
    offset,
    outOfRange,
    hasPrev: page > 1,
    hasNext: page < totalPages,
    pageNumbers: buildPageNumbers(page, totalPages),
  };
}

function buildPageNumbers(current: number, totalPages: number): Array<number | "ellipsis"> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages: Array<number | "ellipsis"> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(totalPages - 1, current + 1);
  if (start > 2) pages.push("ellipsis");
  for (let p = start; p <= end; p++) pages.push(p);
  if (end < totalPages - 1) pages.push("ellipsis");
  pages.push(totalPages);
  return pages;
}

export function formatReviewDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  } catch {
    return "";
  }
}
