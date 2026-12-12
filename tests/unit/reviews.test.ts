import { describe, expect, it } from "vitest";
import {
  REVIEW_MAX_IMAGE_BYTES,
  REVIEW_MAX_VIDEO_BYTES,
  REVIEWS_PAGE_SIZE,
  adminReviewUpdateSchema,
  computeReviewPagination,
  reviewSubmitSchema,
  sanitizeReviewText,
  sniffReviewMedia,
  validateReviewMediaFiles,
} from "../../src/lib/reviews";

const VALID_PRODUCT_ID = "11111111-1111-4111-8111-111111111111";

describe("reviews sanitization & validation", () => {
  it("strips angle brackets and control characters while keeping normal text", () => {
    expect(sanitizeReviewText("  <script>alert(1)</script>Great leather fit!\r\n\r\n\r\nSuper comfortable.  ")).toBe(
      "scriptalert(1)/scriptGreat leather fit!\n\nSuper comfortable.",
    );
  });

  it("validates customer review submission bounds", () => {
    expect(
      reviewSubmitSchema.safeParse({
        productId: VALID_PRODUCT_ID,
        authorName: "  Aarav   Mehta  ",
        rating: 5,
        title: "   ",
        body: "Craftsmanship and sole grip feel solid from day one.",
      }),
    ).toMatchObject({
      success: true,
      data: { productId: VALID_PRODUCT_ID, authorName: "Aarav Mehta", rating: 5, title: null },
    });

    expect(
      reviewSubmitSchema.safeParse({
        productId: VALID_PRODUCT_ID,
        authorName: "A",
        rating: 5,
        body: "Craftsmanship and sole grip feel solid from day one.",
      }).success,
    ).toBe(false);

    expect(
      reviewSubmitSchema.safeParse({
        productId: VALID_PRODUCT_ID,
        rating: 0,
        body: "Too low rating",
      }).success,
    ).toBe(false);

    expect(
      reviewSubmitSchema.safeParse({
        productId: VALID_PRODUCT_ID,
        rating: 6,
        body: "Too high rating",
      }).success,
    ).toBe(false);

    expect(
      reviewSubmitSchema.safeParse({
        productId: VALID_PRODUCT_ID,
        rating: 4,
        body: "Short",
      }).success,
    ).toBe(false);

    expect(
      reviewSubmitSchema.safeParse({
        productId: VALID_PRODUCT_ID,
        rating: 4,
        body: "a".repeat(2001),
      }).success,
    ).toBe(false);
  });

  it("validates admin moderation & reply updates while rejecting customer content edits", () => {
    expect(adminReviewUpdateSchema.safeParse({}).success).toBe(false);
    expect(adminReviewUpdateSchema.safeParse({ status: "published", adminReply: "Thank you for choosing RICHCO." }).success).toBe(true);
    expect(adminReviewUpdateSchema.safeParse({ adminReply: null }).success).toBe(true);
    expect(adminReviewUpdateSchema.safeParse({ status: "invalid_state" }).success).toBe(false);
    expect(adminReviewUpdateSchema.safeParse({ status: "pending" }).success).toBe(false);
    expect(adminReviewUpdateSchema.safeParse({ rating: 1 }).success).toBe(false);
    expect(adminReviewUpdateSchema.safeParse({ title: "Altered" }).success).toBe(false);
    expect(adminReviewUpdateSchema.safeParse({ body: "Altered customer review text" }).success).toBe(false);
  });
});

describe("reviews server-side pagination math (20 per page)", () => {
  it("handles 5 reviews on 1 page and flags out-of-range page 2", () => {
    const p1 = computeReviewPagination(5, 1, REVIEWS_PAGE_SIZE);
    expect(p1).toMatchObject({ page: 1, totalPages: 1, offset: 0, outOfRange: false, hasPrev: false, hasNext: false });

    const p2 = computeReviewPagination(5, 2, REVIEWS_PAGE_SIZE);
    expect(p2).toMatchObject({ page: 1, requestedPage: 2, totalPages: 1, outOfRange: true });
  });

  it("handles 20 reviews on exactly 1 page", () => {
    const p1 = computeReviewPagination(20, 1);
    expect(p1).toMatchObject({ page: 1, totalPages: 1, offset: 0, hasPrev: false, hasNext: false, outOfRange: false });
  });

  it("handles 21 reviews across 2 pages", () => {
    const p1 = computeReviewPagination(21, 1);
    expect(p1).toMatchObject({ page: 1, totalPages: 2, offset: 0, hasPrev: false, hasNext: true, outOfRange: false });
    const p2 = computeReviewPagination(21, 2);
    expect(p2).toMatchObject({ page: 2, totalPages: 2, offset: 20, hasPrev: true, hasNext: false, outOfRange: false });
  });

  it("handles 40 reviews across 2 full pages", () => {
    const p2 = computeReviewPagination(40, 2);
    expect(p2).toMatchObject({ page: 2, totalPages: 2, offset: 20, hasPrev: true, hasNext: false, outOfRange: false });
    const p3 = computeReviewPagination(40, 3);
    expect(p3.outOfRange).toBe(true);
  });

  it("handles 100 reviews across 5 pages of 20", () => {
    for (let page = 1; page <= 5; page++) {
      const meta = computeReviewPagination(100, page);
      expect(meta.totalPages).toBe(5);
      expect(meta.offset).toBe((page - 1) * 20);
      expect(meta.outOfRange).toBe(false);
      expect(meta.hasPrev).toBe(page > 1);
      expect(meta.hasNext).toBe(page < 5);
    }
    expect(computeReviewPagination(100, 6).outOfRange).toBe(true);
  });

  it("builds compact ellipsis page numbers for large collections", () => {
    const meta = computeReviewPagination(250, 7); // 13 pages
    expect(meta.totalPages).toBe(13);
    expect(meta.pageNumbers).toEqual([1, "ellipsis", 6, 7, 8, "ellipsis", 13]);
  });
});

describe("review media magic-byte sniffing & limits", () => {
  const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);
  const MP4 = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32]);
  const WEBM = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x93, 0x42, 0x82, 0x88]);
  const BAD = new Uint8Array([0x3c, 0x73, 0x63, 0x72, 0x69, 0x70, 0x74, 0x3e]);

  it("identifies JPEG, PNG, WebP, MP4, and WebM by magic bytes and rejects invalid signatures", () => {
    expect(sniffReviewMedia(JPEG)).toEqual({ mediaType: "image", mime: "image/jpeg", ext: "jpg" });
    expect(sniffReviewMedia(PNG)).toEqual({ mediaType: "image", mime: "image/png", ext: "png" });
    expect(sniffReviewMedia(WEBP)).toEqual({ mediaType: "image", mime: "image/webp", ext: "webp" });
    expect(sniffReviewMedia(MP4)).toEqual({ mediaType: "video", mime: "video/mp4", ext: "mp4" });
    expect(sniffReviewMedia(WEBM)).toEqual({ mediaType: "video", mime: "video/webm", ext: "webm" });
    expect(sniffReviewMedia(BAD)).toBeNull();
  });

  it("enforces zero-media optionality, count limits, and byte limits", () => {
    expect(validateReviewMediaFiles([])).toEqual({ ok: true, files: [] });
    expect(validateReviewMediaFiles([{ size: 100, bytes: PNG }, { size: 200, bytes: MP4 }]).ok).toBe(true);

    expect(validateReviewMediaFiles([{ size: 0, bytes: PNG }])).toMatchObject({ ok: false, code: "empty_media_file" });
    expect(validateReviewMediaFiles([{ size: 50, bytes: BAD }])).toMatchObject({ ok: false, code: "unsupported_media_type" });
    expect(validateReviewMediaFiles(Array.from({ length: 6 }, () => ({ size: 100, bytes: JPEG })))).toMatchObject({
      ok: false,
      code: "too_many_images",
    });
    expect(validateReviewMediaFiles([{ size: 100, bytes: MP4 }, { size: 100, bytes: WEBM }])).toMatchObject({
      ok: false,
      code: "too_many_videos",
    });
    expect(validateReviewMediaFiles([{ size: REVIEW_MAX_IMAGE_BYTES + 1, bytes: PNG }])).toMatchObject({
      ok: false,
      code: "image_too_large",
    });
    expect(validateReviewMediaFiles([{ size: REVIEW_MAX_VIDEO_BYTES + 1, bytes: MP4 }])).toMatchObject({
      ok: false,
      code: "video_too_large",
    });
  });
});
