"use client";

export interface PaymentParams { keyId: string; razorpayOrderId: string; amount: number; currency: string; orderNumber: string; orderId: string; name: string; prefill: { email: string; name: string } }
interface RzpCallback { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }
declare global { interface Window { Razorpay?: new (o: Record<string, unknown>) => { open: () => void; on: (e: string, cb: (r: unknown) => void) => void } } }

/** Loads Razorpay Checkout (checkout.razorpay.com). Resolves immediately if already present (tests stub it). */
export function loadRazorpay(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const s = document.createElement("script"); s.src = "https://checkout.razorpay.com/v1/checkout.js"; s.async = true;
    s.onload = () => resolve(!!window.Razorpay); s.onerror = () => resolve(false); document.body.appendChild(s);
  });
}

export type PayOutcome = { kind: "paid"; orderNumber: string } | { kind: "failed"; message: string } | { kind: "dismissed" } | { kind: "pending"; orderNumber: string } | { kind: "error"; message: string };

/** Opens Checkout and, on the browser callback, asks OUR server to verify (the callback alone never marks anything paid). */
export async function openCheckout(p: PaymentParams): Promise<PayOutcome> {
  if (!(await loadRazorpay())) return { kind: "error", message: "Could not load the payment window. Check your connection and try again." };
  return new Promise<PayOutcome>((resolve) => {
    const rzp = new window.Razorpay!({
      key: p.keyId, order_id: p.razorpayOrderId, amount: p.amount, currency: p.currency, name: p.name, description: `Order ${p.orderNumber}`, prefill: p.prefill, theme: { color: "#171513" },
      handler: async (resp: RzpCallback) => {
        try {
          const r = await fetch("/api/checkout/verify", { method: "POST", headers: { "content-type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ razorpay_order_id: resp.razorpay_order_id, razorpay_payment_id: resp.razorpay_payment_id, razorpay_signature: resp.razorpay_signature }) });
          const d = await r.json().catch(() => ({}));
          if (!r.ok) return resolve({ kind: "error", message: "We couldn’t confirm your payment yet. If you were charged, it will be confirmed automatically — check Your orders shortly." });
          if (d.result === "paid" || d.result === "already_paid") return resolve({ kind: "paid", orderNumber: d.order?.order_number ?? p.orderNumber });
          if (d.result === "failed") return resolve({ kind: "failed", message: "The payment didn’t go through. You can try again." });
          resolve({ kind: "pending", orderNumber: p.orderNumber });
        } catch { resolve({ kind: "error", message: "Network error while confirming your payment. Check Your orders in a moment." }); }
      },
      modal: { ondismiss: () => resolve({ kind: "dismissed" }) },
    });
    rzp.on("payment.failed", () => resolve({ kind: "failed", message: "The payment failed. You can try again with another method." }));
    rzp.open();
  });
}