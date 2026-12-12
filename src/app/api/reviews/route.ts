import { z } from "zod";
import { customerRoute, getCustomer } from "@/server/customer";
import { handleError, HttpError, json } from "@/server/http";
import { getCustomerReviewEligibility, submitCustomerReview } from "@/server/services/reviews";

const productIdSchema = z.string().uuid();

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const parsed = productIdSchema.safeParse(url.searchParams.get("productId"));
    if (!parsed.success) throw new HttpError(400, "invalid_product_id");

    const c = await getCustomer();
    const eligibility = await getCustomerReviewEligibility(c, parsed.data);
    return json(eligibility);
  } catch (e) {
    return handleError(e);
  }
}

export const POST = customerRoute({ mutate: true, multipart: true, limit: 10 }, async (c, req) => {
  const ct = req.headers.get("content-type") ?? "";
  let rawBody: Record<string, unknown>;
  let files: File[] = [];

  if (ct.includes("multipart/form-data")) {
    const form = await req.formData();
    rawBody = {
      productId: form.get("productId"),
      rating: form.get("rating"),
      title: form.get("title") ?? undefined,
      body: form.get("body"),
      authorName: form.get("authorName") ?? undefined,
    };
    files = form.getAll("files").filter((f): f is File => f instanceof File);
  } else if (ct.includes("application/json")) {
    rawBody = (await req.json()) as Record<string, unknown>;
  } else {
    throw new HttpError(415, "unsupported_media_type");
  }

  try {
    const result = await submitCustomerReview(c, rawBody, files);
    return json(result, 201);
  } catch (e) {
    if (e instanceof HttpError && e.status === 409 && e.message === "duplicate_review") {
      const parsedId = productIdSchema.safeParse(rawBody?.productId);
      const eligibility = parsedId.success ? await getCustomerReviewEligibility(c, parsedId.data) : null;
      return json({ error: "duplicate_review", existingReview: eligibility?.existingReview ?? null }, 409);
    }
    throw e;
  }
});
