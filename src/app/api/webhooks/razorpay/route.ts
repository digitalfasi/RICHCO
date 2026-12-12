import { NextResponse } from "next/server";
import { handleError } from "@/server/http";
import { rateLimit } from "@/server/limits";
import { handleWebhook } from "@/server/services/orders";

/** Razorpay webhooks: HMAC-verified on the RAW body, de-duplicated by event id, safe to retry. No cookies/CSRF (server-to-server). */
export async function POST(req: Request) {
  try {
    const limited = await rateLimit(req, "webhook", 600);
    if (limited) return limited;
    if (Number(req.headers.get("content-length") ?? 0) > 1_000_000) return NextResponse.json({ error: "payload_too_large" }, { status: 413 });
    const raw = await req.text();
    const r = await handleWebhook(raw, req.headers.get("x-razorpay-signature"), req.headers.get("x-razorpay-event-id"));
    return NextResponse.json(r.body, { status: r.status });
  } catch (e) {
    return handleError(e);
  }
}