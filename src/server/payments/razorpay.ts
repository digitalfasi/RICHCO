import "server-only";
import { log } from "../log";
import { HttpError } from "../http";
import { isTestKey } from "./crypto";

/**
 * Razorpay REST client — TEST MODE ONLY. The key id must start with `rzp_test_`; anything else (including live keys) is refused,
 * so a live key can never be used by accident. RAZORPAY_API_BASE exists only to point local tests at a mock server.
 */
export function rzpConfig() {
  const keyId = process.env.RAZORPAY_KEY_ID, keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) throw new HttpError(503, "payments_not_configured");
  if (!isTestKey(keyId)) throw new HttpError(503, "payments_live_mode_blocked");
  return { keyId, keySecret, base: (process.env.RAZORPAY_API_BASE ?? "https://api.razorpay.com/v1").replace(/\/$/, "") };
}
export function webhookSecret(): string {
  const s = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!s || s.length < 8) throw new HttpError(503, "webhook_not_configured");
  if (!isTestKey(process.env.RAZORPAY_KEY_ID)) throw new HttpError(503, "payments_live_mode_blocked");
  return s;
}

async function call<T>(method: "GET" | "POST", path: string, body?: unknown, extraHeaders: Record<string, string> = {}): Promise<T> {
  const c = rzpConfig();
  try {
    const res = await fetch(`${c.base}${path}`, {
      method, headers: { authorization: "Basic " + Buffer.from(`${c.keyId}:${c.keySecret}`).toString("base64"), "content-type": "application/json", ...extraHeaders },
      body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(10_000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { log("error", "razorpay_error", { path: path.replace(/pay_[A-Za-z0-9]+/, "pay_*"), status: res.status, code: data?.error?.code }); throw new HttpError(502, "payment_provider_error"); }
    return data as T;
  } catch (e) {
    if (e instanceof HttpError) throw e;
    log("error", "razorpay_unreachable", { path: path.replace(/pay_[A-Za-z0-9]+/, "pay_*") });
    throw new HttpError(502, "payment_provider_unreachable");
  }
}

export interface RzpOrder { id: string; amount: number; currency: string; receipt?: string; status: string }
export interface RzpPayment { id: string; order_id: string; amount: number; currency: string; status: "created" | "authorized" | "captured" | "refunded" | "failed"; method?: string; error_code?: string; error_description?: string }
export interface RzpRefund { id: string; payment_id: string; amount: number; status: "pending" | "processed" | "failed" }

export const createRzpOrder = (amount: number, receipt: string, notes: Record<string, string>) =>
  call<RzpOrder>("POST", "/orders", { amount, currency: "INR", receipt, notes, payment_capture: 1 });
export const fetchRzpPayment = (id: string) => call<RzpPayment>("GET", `/payments/${encodeURIComponent(id)}`);
export const captureRzpPayment = (id: string, amount: number) => call<RzpPayment>("POST", `/payments/${encodeURIComponent(id)}/capture`, { amount, currency: "INR" });
export const refundRzpPayment = (id: string, amount: number, receipt: string, notes: Record<string, string>) =>
  call<RzpRefund>("POST", `/payments/${encodeURIComponent(id)}/refund`, { amount, speed: "normal", receipt, notes }, { "X-Refund-Idempotency": receipt });