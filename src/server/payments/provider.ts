import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyCheckoutSignature, verifyWebhookSignature } from "./crypto";
import { captureRzpPayment, createRzpOrder, fetchRzpPayment, refundRzpPayment, rzpConfig, webhookSecret } from "./razorpay";

export interface OnlinePaymentAdapter {
  readonly id: string;
  isConfigured(): boolean;
  createOrder(amountPaise: number, receipt: string, notes: Record<string, string>): Promise<{ id: string }>;
  fetchPayment(paymentId: string): Promise<{ id: string; order_id: string; status: string; amount: number; method?: string; error_code?: string; error_description?: string }>;
  capturePayment(paymentId: string, amountPaise: number): Promise<{ status: string }>;
  refundPayment(paymentId: string, amountPaise: number, receipt: string, notes: Record<string, string>): Promise<{ id: string; status: string }>;
  verifyCheckoutSignature(orderId: string, paymentId: string, signature: string): boolean;
  verifyWebhookSignature(rawBody: string, signature: string | null): boolean;
  clientConfig(): { keyId: string };
}

const razorpayAdapter: OnlinePaymentAdapter = {
  id: "razorpay",
  isConfigured() {
    try {
      rzpConfig();
      return true;
    } catch {
      return false;
    }
  },
  createOrder: (amountPaise, receipt, notes) => createRzpOrder(amountPaise, receipt, notes),
  fetchPayment: (paymentId) => fetchRzpPayment(paymentId),
  capturePayment: (paymentId, amountPaise) => captureRzpPayment(paymentId, amountPaise),
  refundPayment: (paymentId, amountPaise, receipt, notes) => refundRzpPayment(paymentId, amountPaise, receipt, notes),
  verifyCheckoutSignature: (orderId, paymentId, signature) => verifyCheckoutSignature(orderId, paymentId, signature, rzpConfig().keySecret),
  verifyWebhookSignature: (rawBody, signature) => verifyWebhookSignature(rawBody, signature, webhookSecret()),
  clientConfig: () => ({ keyId: rzpConfig().keyId }),
};

const PROVIDERS: Record<string, OnlinePaymentAdapter> = {
  razorpay: razorpayAdapter,
};

export function getProviderAdapter(providerId: string | null | undefined): OnlinePaymentAdapter | null {
  if (!providerId) return null;
  return PROVIDERS[providerId] ?? null;
}

export interface PaymentProviderStatus {
  enabled: boolean;
  provider: string | null;
  ready: boolean;
  adapter: OnlinePaymentAdapter | null;
}

/**
 * Provider-independent readiness boundary.
 * Online payment is only available when Admin has enabled it, selected a registered provider,
 * marked it ready, AND the server environment has valid credentials for that provider.
 */
export async function getOnlinePaymentStatus(): Promise<PaymentProviderStatus> {
  const db = createAdminClient();
  const { data } = await db
    .from("settings")
    .select("key, value")
    .in("key", ["payments.online_enabled", "payments.online_provider", "payments.online_provider_ready"]);

  const map = new Map((data ?? []).map((r) => [r.key, r.value]));
  const enabled = map.get("payments.online_enabled") === true;
  const providerRaw = map.get("payments.online_provider");
  const provider = typeof providerRaw === "string" && providerRaw.trim() ? providerRaw.trim() : null;
  const markedReady = map.get("payments.online_provider_ready") === true;
  const adapter = provider ? (PROVIDERS[provider] ?? null) : null;

  if (!enabled || !adapter || !markedReady || !adapter.isConfigured()) {
    return { enabled, provider, ready: false, adapter: null };
  }
  return { enabled, provider, ready: true, adapter };
}
