import { createHmac, timingSafeEqual } from "node:crypto";

/** Constant-time string comparison. */
export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Checkout callback: HMAC_SHA256(order_id + "|" + payment_id, key_secret) — Razorpay's documented scheme. */
export function checkoutSignature(orderId: string, paymentId: string, keySecret: string): string {
  return createHmac("sha256", keySecret).update(`${orderId}|${paymentId}`).digest("hex");
}
export function verifyCheckoutSignature(orderId: string, paymentId: string, signature: string, keySecret: string): boolean {
  return !!signature && !!keySecret && safeEqual(checkoutSignature(orderId, paymentId, keySecret), signature);
}

/** Webhook: HMAC_SHA256(raw request body, webhook_secret), hex. The RAW body must be used (never re-serialised JSON). */
export function webhookSignature(rawBody: string, webhookSecret: string): string {
  return createHmac("sha256", webhookSecret).update(rawBody).digest("hex");
}
export function verifyWebhookSignature(rawBody: string, signature: string | null, webhookSecret: string): boolean {
  return !!signature && !!webhookSecret && safeEqual(webhookSignature(rawBody, webhookSecret), signature);
}

/** TEST MODE ONLY: refuse anything that is not a Razorpay test key. */
export const isTestKey = (keyId: string | undefined): boolean => !!keyId && /^rzp_test_[A-Za-z0-9]+$/.test(keyId);