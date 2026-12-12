"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  REVIEW_IMAGE_MIMES,
  REVIEW_MAX_BODY,
  REVIEW_MAX_IMAGES,
  REVIEW_MAX_IMAGE_BYTES,
  REVIEW_MAX_NAME,
  REVIEW_MAX_TITLE,
  REVIEW_MAX_VIDEOS,
  REVIEW_MAX_VIDEO_BYTES,
  REVIEW_MAX_VIDEO_DURATION_SEC,
  REVIEW_MIN_BODY,
  REVIEW_MIN_NAME,
  REVIEW_VIDEO_MIMES,
  formatReviewDate,
  type ProductReviewOverview,
  type PublicReviewItem,
  type ReviewMediaItem,
  type ReviewStatus,
} from "@/lib/reviews";

interface ExistingReviewPayload {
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

interface SelectedMediaFile {
  id: string;
  file: File;
  mediaType: "image" | "video";
  previewUrl: string;
}

const IMAGE_MIME_SET = new Set<string>(REVIEW_IMAGE_MIMES);
const VIDEO_MIME_SET = new Set<string>(REVIEW_VIDEO_MIMES);

function readVideoDuration(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => {
      const d = Number.isFinite(v.duration) ? v.duration : 0;
      URL.revokeObjectURL(url);
      resolve(d);
    };
    v.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("unreadable_video"));
    };
    v.src = url;
  });
}

interface EligibilityResponse {
  authenticated: boolean;
  verified: boolean;
  canSubmit: boolean;
  hasDisplayName: boolean;
  existingReview: ExistingReviewPayload | null;
}

const STARS = [5, 4, 3, 2, 1] as const;

export function StarRow({ rating, label }: { rating: number; label?: string }) {
  const filled = Math.round(rating);
  return (
    <span className="pdpStarsRow" aria-label={label ?? `${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} className={n <= filled ? "pdpStarOn" : "pdpStarOff"} aria-hidden="true">
          ★
        </span>
      ))}
    </span>
  );
}

export function ReviewCard({ review, isOwn = false }: { review: PublicReviewItem; isOwn?: boolean }) {
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!lightboxUrl) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightboxUrl(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightboxUrl]);

  return (
    <article className="pdpReviewCard">
      <div className="pdpReviewMeta">
        <div className="pdpReviewMetaLeft">
          <StarRow rating={review.rating} label={`${review.rating} out of 5 stars`} />
          {isOwn && <span className="pdpYourReviewTag">Your review</span>}
        </div>
        <span className="pdpReviewDate">{formatReviewDate(review.createdAt)}</span>
      </div>
      {review.title && <h4 className="pdpReviewTitle">{review.title}</h4>}
      <p className="pdpReviewBody">{review.body}</p>
      {review.media && review.media.length > 0 && (
        <div className="pdpReviewMediaGrid" aria-label="Customer uploaded media">
          {review.media.map((m) =>
            m.mediaType === "image" ? (
              <button
                key={m.id}
                type="button"
                className="pdpReviewThumbBtn"
                onClick={() => setLightboxUrl(m.url)}
                aria-label="View customer photo larger"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={m.url} alt="Customer review photo" loading="lazy" />
              </button>
            ) : (
              <div key={m.id} className="pdpReviewVideoWrap">
                <video src={m.url} controls preload="metadata" playsInline aria-label="Customer review video" />
              </div>
            ),
          )}
        </div>
      )}
      <div className="pdpReviewAuthor">— {review.authorName}</div>
      {review.adminReply && (
        <div className="pdpReviewReply">
          <div className="pdpReviewReplyHead">
            <span className="pdpReviewReplyTag">RICHCO Concierge</span>
            {review.adminReplyAt && <span className="pdpReviewDate">{formatReviewDate(review.adminReplyAt)}</span>}
          </div>
          <p className="pdpReviewReplyBody">{review.adminReply}</p>
        </div>
      )}
      {lightboxUrl && (
        <div
          className="pdpMediaLightbox"
          role="dialog"
          aria-modal="true"
          aria-label="Review photo preview"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLightboxUrl(null);
          }}
        >
          <div className="pdpMediaLightboxInner">
            <button
              type="button"
              className="pdpMediaLightboxClose"
              onClick={() => setLightboxUrl(null)}
              aria-label="Close photo preview"
            >
              ×
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={lightboxUrl} alt="Customer review photo enlarged" />
          </div>
        </div>
      )}
    </article>
  );
}

export function PdpReviews({
  productId,
  productName,
  productSlug,
  overview,
}: {
  productId: string;
  productName: string;
  productSlug: string;
  overview: ProductReviewOverview;
}) {
  const router = useRouter();
  const [liveOverview, setLiveOverview] = useState<ProductReviewOverview | null>(null);
  const { summary, reviews, hasMoreThanThreshold } = liveOverview ?? overview;

  const [eligibilityLoaded, setEligibilityLoaded] = useState(false);
  const [hasDisplayName, setHasDisplayName] = useState(true);
  const [checking, setChecking] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [existingReview, setExistingReview] = useState<ExistingReviewPayload | null>(null);
  const [ownReviewId, setOwnReviewId] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [authorName, setAuthorName] = useState("");
  const [selectedMedia, setSelectedMedia] = useState<SelectedMediaFile[]>([]);

  useEffect(() => {
    let active = true;
    fetch(`/api/reviews?productId=${encodeURIComponent(productId)}`, { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<EligibilityResponse>) : null))
      .then((data) => {
        if (!active || !data) return;
        setHasDisplayName(Boolean(data.hasDisplayName));
        if (data.existingReview) {
          setExistingReview(data.existingReview);
          setOwnReviewId(data.existingReview.id);
          setFormOpen(false);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setEligibilityLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [productId]);
  const [rating, setRating] = useState<number>(0);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const redirectToSignIn = () => {
    const next = `/product/${productSlug}#reviews`;
    router.push(`/account?next=${encodeURIComponent(next)}&notice=review_auth`);
  };

  const handleWriteClick = async () => {
    if (checking || formOpen) return;
    setErrorMsg(null);
    setChecking(true);
    try {
      const res = await fetch(`/api/reviews?productId=${encodeURIComponent(productId)}`, { cache: "no-store" });
      if (!res.ok) {
        setErrorMsg("Unable to verify your session right now. Please try again.");
        return;
      }
      const data = (await res.json()) as EligibilityResponse;
      if (!data.authenticated || !data.verified) {
        redirectToSignIn();
        return;
      }
      setHasDisplayName(Boolean(data.hasDisplayName));
      if (data.existingReview) {
        setExistingReview(data.existingReview);
        setOwnReviewId(data.existingReview.id);
        setFormOpen(false);
        return;
      }
      setFormOpen(true);
    } catch {
      setErrorMsg("Unable to reach the server. Please check your connection.");
    } finally {
      setChecking(false);
    }
  };

  const handleMediaPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (picked.length === 0) return;
    setErrorMsg(null);

    let imgCount = selectedMedia.filter((m) => m.mediaType === "image").length;
    let vidCount = selectedMedia.filter((m) => m.mediaType === "video").length;
    const additions: SelectedMediaFile[] = [];

    for (const file of picked) {
      const isImg = IMAGE_MIME_SET.has(file.type);
      const isVid = VIDEO_MIME_SET.has(file.type);
      if (!isImg && !isVid) {
        setErrorMsg("Only JPEG, PNG, WebP images and MP4, WebM videos are supported.");
        continue;
      }
      if (file.size <= 0) {
        setErrorMsg("Empty files cannot be uploaded.");
        continue;
      }
      if (isImg) {
        if (imgCount + 1 > REVIEW_MAX_IMAGES) {
          setErrorMsg(`You can attach up to ${REVIEW_MAX_IMAGES} images per review.`);
          continue;
        }
        if (file.size > REVIEW_MAX_IMAGE_BYTES) {
          setErrorMsg(`"${file.name}" exceeds the 5 MB image limit.`);
          continue;
        }
        imgCount += 1;
        additions.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          file,
          mediaType: "image",
          previewUrl: URL.createObjectURL(file),
        });
      } else {
        if (vidCount + 1 > REVIEW_MAX_VIDEOS) {
          setErrorMsg(`You can attach at most ${REVIEW_MAX_VIDEOS} video per review.`);
          continue;
        }
        if (file.size > REVIEW_MAX_VIDEO_BYTES) {
          setErrorMsg(`"${file.name}" exceeds the 30 MB video limit.`);
          continue;
        }
        try {
          const duration = await readVideoDuration(file);
          if (duration > REVIEW_MAX_VIDEO_DURATION_SEC) {
            setErrorMsg(`"${file.name}" is longer than ${REVIEW_MAX_VIDEO_DURATION_SEC} seconds.`);
            continue;
          }
        } catch {
          setErrorMsg(`Could not read video "${file.name}". Please choose an MP4 or WebM file.`);
          continue;
        }
        vidCount += 1;
        additions.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          file,
          mediaType: "video",
          previewUrl: URL.createObjectURL(file),
        });
      }
    }

    if (additions.length > 0) {
      setSelectedMedia((prev) => [...prev, ...additions]);
    }
  };

  const removeSelectedMedia = (id: string) => {
    setSelectedMedia((prev) => {
      const target = prev.find((m) => m.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((m) => m.id !== id);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);

    if (rating < 1 || rating > 5) {
      setErrorMsg("Please select a star rating between 1 and 5.");
      return;
    }
    const trimmedName = authorName.trim().replace(/\s+/g, " ");
    if (!hasDisplayName) {
      if (trimmedName.length < REVIEW_MIN_NAME || trimmedName.length > REVIEW_MAX_NAME) {
        setErrorMsg(`Please enter your name (${REVIEW_MIN_NAME}–${REVIEW_MAX_NAME} characters).`);
        return;
      }
    }
    const trimmedBody = body.trim();
    if (trimmedBody.length < REVIEW_MIN_BODY) {
      setErrorMsg(`Please write at least ${REVIEW_MIN_BODY} characters describing your experience.`);
      return;
    }
    if (trimmedBody.length > REVIEW_MAX_BODY) {
      setErrorMsg(`Your review must be ${REVIEW_MAX_BODY} characters or fewer.`);
      return;
    }

    setSubmitting(true);
    try {
      let res: Response;
      if (selectedMedia.length > 0) {
        const form = new FormData();
        form.set("productId", productId);
        form.set("rating", String(rating));
        if (title.trim()) form.set("title", title.trim());
        form.set("body", trimmedBody);
        if (!hasDisplayName && trimmedName) form.set("authorName", trimmedName);
        for (const m of selectedMedia) {
          form.append("files", m.file);
        }
        res = await fetch("/api/reviews", { method: "POST", body: form });
      } else {
        res = await fetch("/api/reviews", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            productId,
            authorName: hasDisplayName ? undefined : trimmedName,
            rating,
            title: title.trim() || null,
            body: trimmedBody,
          }),
        });
      }
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        issues?: Array<{ message: string }>;
        existingReview?: ExistingReviewPayload | null;
        review?: { id: string; rating: number; title: string | null; body: string; author_name?: string; status: ReviewStatus; created_at: string; media?: ReviewMediaItem[] };
        overview?: ProductReviewOverview;
      };
      if (res.status === 401 || (res.status === 403 && payload.error === "verification_required")) {
        redirectToSignIn();
        return;
      }
      if (res.status === 409 && payload.error === "duplicate_review") {
        setFormOpen(false);
        if (payload.existingReview) {
          setExistingReview(payload.existingReview);
          setOwnReviewId(payload.existingReview.id);
        } else {
          const checkRes = await fetch(`/api/reviews?productId=${encodeURIComponent(productId)}`, { cache: "no-store" }).catch(() => null);
          const checkData = checkRes && checkRes.ok ? ((await checkRes.json().catch(() => null)) as EligibilityResponse | null) : null;
          if (checkData?.existingReview) {
            setExistingReview(checkData.existingReview);
            setOwnReviewId(checkData.existingReview.id);
          }
        }
        setErrorMsg("You have already reviewed this product.");
        return;
      }
      if (!res.ok) {
        if (payload.error === "name_required") {
          setHasDisplayName(false);
          setErrorMsg("Please enter your name so it can be displayed with your review.");
          return;
        }
        const mediaErrors: Record<string, string> = {
          unsupported_media_type: "Only JPEG, PNG, WebP images and MP4, WebM videos are supported.",
          too_many_images: `You can upload at most ${REVIEW_MAX_IMAGES} images per review.`,
          too_many_videos: `You can upload at most ${REVIEW_MAX_VIDEOS} video per review.`,
          image_too_large: "Each image must be 5 MB or smaller.",
          video_too_large: "Video must be 30 MB or smaller.",
          empty_media_file: "Empty files cannot be uploaded.",
          media_upload_failed: "Media upload failed and your review was not saved. Please try again.",
        };
        const detail = payload.error ? mediaErrors[payload.error] : undefined;
        setErrorMsg(detail ?? payload.issues?.[0]?.message ?? "Could not submit your review. Please check your details and try again.");
        return;
      }
      if (payload.overview) {
        setLiveOverview(payload.overview);
      }
      if (payload.review) {
        setOwnReviewId(payload.review.id);
        setHasDisplayName(true);
        setExistingReview({
          id: payload.review.id,
          rating: payload.review.rating,
          title: payload.review.title,
          body: payload.review.body,
          authorName: payload.review.author_name ?? "Verified Customer",
          status: payload.review.status,
          adminReply: null,
          adminReplyAt: null,
          createdAt: payload.review.created_at,
          media: payload.review.media ?? [],
        });
      }
      for (const m of selectedMedia) URL.revokeObjectURL(m.previewUrl);
      setSelectedMedia([]);
      setSubmitted(true);
      setFormOpen(false);
      setAuthorName("");
      setRating(0);
      setTitle("");
      setBody("");
      router.refresh();
    } catch {
      setErrorMsg("Network error while submitting your review. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const avgText = summary.totalCount > 0 ? summary.averageRating.toFixed(1) : "0.0";
  const countLabel = `${summary.totalCount} ${summary.totalCount === 1 ? "review" : "reviews"}`;

  return (
    <section id="reviews" className="pdpReviewsSection" aria-label="Customer reviews and ratings">
      <div className="pdpReviewsHead">
        <div>
          <div className="kicker">The Community Says</div>
          <h2 className="pdpSecTitle">Reviews &amp; ratings</h2>
          <p className="pdpReviewsSub">Verified customer feedback helps you choose your fit with confidence.</p>
        </div>
        <div className="pdpReviewsHeadRight">
          <div className="pdpReviewsScore">
            <span className="pdpScoreNum">{avgText}</span>
            <div>
              <div className="pdpScoreStars">
                <StarRow rating={summary.averageRating} label={`${avgText} out of 5 stars`} />
              </div>
              <div className="pdpScoreMeta">Based on {countLabel}</div>
            </div>
          </div>
          {eligibilityLoaded && !submitted && !existingReview && (
            <button
              type="button"
              className="pdpWriteReviewBtn"
              onClick={handleWriteClick}
              disabled={checking}
            >
              {checking ? "Checking…" : formOpen ? "Writing review" : "Write a review"}
            </button>
          )}
        </div>
      </div>

      <div className="pdpReviewsGrid">
        <div className="pdpRatingBars" aria-label="Rating breakdown">
          {STARS.map((star) => {
            const count = summary.distribution[String(star) as "5" | "4" | "3" | "2" | "1"] ?? 0;
            const pct = summary.totalCount > 0 ? Math.round((count / summary.totalCount) * 100) : 0;
            return (
              <div className="pdpBarRow" key={star}>
                <span className="pdpBarLabel">{star}★</span>
                <div className="pdpBarTrack" aria-hidden="true">
                  <div className="pdpBarFill" style={{ width: `${pct}%` }} />
                </div>
                <span className="pdpBarPct">{pct}%</span>
              </div>
            );
          })}
        </div>

        <div className="pdpReviewsMain">
          {errorMsg && (
            <p className="pdpReviewAlert bad" role="alert">
              {errorMsg}
            </p>
          )}

          {submitted && (
            <div className="pdpReviewAlert ok" role="status">
              <strong>Thank you for sharing your review.</strong>
              <span>Your review for {productName} is now published.</span>
            </div>
          )}

          {existingReview && !submitted && existingReview.status !== "published" && (
            <div className="pdpReviewAlert info" role="status">
              <strong>You have already reviewed {productName}.</strong>
              <span>
                {existingReview.status === "removed"
                  ? "Your previous review was removed. Only one review per product is permitted."
                  : `Your ${existingReview.rating}★ review is currently ${existingReview.status} and not publicly visible.`}
              </span>
            </div>
          )}

          {formOpen && (
            <form className="pdpReviewForm" onSubmit={handleSubmit} noValidate>
              <div className="pdpReviewFormHead">
                <h3>Write a review for {productName}</h3>
                <button
                  type="button"
                  className="pdpReviewCancel"
                  onClick={() => {
                    setFormOpen(false);
                    setErrorMsg(null);
                  }}
                  disabled={submitting}
                >
                  Cancel
                </button>
              </div>

              <div className="pdpFormField">
                <span className="pdpFormLabel">Overall rating *</span>
                <div className="pdpStarPicker" role="radiogroup" aria-label="Select star rating">
                  {[1, 2, 3, 4, 5].map((value) => (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={rating === value}
                      aria-label={`${value} ${value === 1 ? "star" : "stars"}`}
                      className={`pdpStarPickBtn${rating >= value ? " on" : ""}`}
                      onClick={() => setRating(value)}
                    >
                      ★
                    </button>
                  ))}
                  {rating > 0 && <span className="pdpStarPickHint">{rating} / 5</span>}
                </div>
              </div>

              {!hasDisplayName && (
                <label className="pdpFormField">
                  <span className="pdpFormLabel">Your name *</span>
                  <input
                    type="text"
                    minLength={REVIEW_MIN_NAME}
                    maxLength={REVIEW_MAX_NAME}
                    required
                    value={authorName}
                    onChange={(e) => setAuthorName(e.target.value)}
                    placeholder="Enter your name"
                    disabled={submitting}
                  />
                </label>
              )}

              <label className="pdpFormField">
                <span className="pdpFormLabel">Review title (optional)</span>
                <input
                  type="text"
                  maxLength={REVIEW_MAX_TITLE}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Summarise fit, finish, or comfort"
                  disabled={submitting}
                />
              </label>

              <label className="pdpFormField">
                <span className="pdpFormLabel">Your review *</span>
                <textarea
                  rows={4}
                  minLength={REVIEW_MIN_BODY}
                  maxLength={REVIEW_MAX_BODY}
                  required
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Share how these feel on foot, sizing accuracy, and craftsmanship…"
                  disabled={submitting}
                />
                <span className="pdpFormCount">
                  {body.trim().length} / {REVIEW_MAX_BODY} characters
                </span>
              </label>

              <div className="pdpFormField">
                <span className="pdpFormLabel">Add photos or videos (Optional)</span>
                <div className="pdpMediaUploadBox">
                  <label className="pdpMediaPickBtn">
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                      multiple
                      onChange={handleMediaPick}
                      disabled={submitting}
                    />
                    + Choose photos or video
                  </label>
                  <span className="pdpMediaHint">
                    Up to {REVIEW_MAX_IMAGES} photos (JPEG, PNG, WebP, max 5 MB each) and {REVIEW_MAX_VIDEOS} video (MP4/WebM, max 30 MB, 30s).
                  </span>
                </div>
                {selectedMedia.length > 0 && (
                  <div className="pdpMediaPreviewGrid">
                    {selectedMedia.map((m) => (
                      <div key={m.id} className="pdpMediaPreviewItem">
                        {m.mediaType === "image" ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={m.previewUrl} alt="Selected review photo preview" />
                        ) : (
                          <video src={m.previewUrl} muted playsInline preload="metadata" />
                        )}
                        <button
                          type="button"
                          className="pdpMediaRemoveBtn"
                          onClick={() => removeSelectedMedia(m.id)}
                          disabled={submitting}
                          aria-label={`Remove ${m.file.name}`}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="pdpReviewFormActions">
                <button type="submit" className="buy" disabled={submitting}>
                  {submitting ? "SUBMITTING…" : "SUBMIT REVIEW"}
                </button>
              </div>
            </form>
          )}

          {existingReview &&
            existingReview.status === "published" &&
            !reviews.some((r) => r.id === existingReview.id) && (
              <div className="pdpReviewsList">
                <ReviewCard review={existingReview} isOwn />
              </div>
            )}

          {reviews.length === 0 && summary.totalCount === 0 && !submitted && !existingReview ? (
            <div className="pdpReviewsEmpty">
              <p className="pdpReviewsEmptyTitle">No reviews yet. Be the first to share your experience.</p>
              <p className="pdpReviewsEmptyNote">Only verified RICHCO customers can submit a review.</p>
            </div>
          ) : (
            <div className="pdpReviewsList">
              {reviews.map((review) => (
                <ReviewCard key={review.id} review={review} isOwn={ownReviewId === review.id} />
              ))}
            </div>
          )}

          {hasMoreThanThreshold && (
            <div className="pdpViewAllWrap">
              <Link href={`/product/${productSlug}/reviews`} className="pdpViewAllReviews">
                View all {summary.totalCount} reviews →
              </Link>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
