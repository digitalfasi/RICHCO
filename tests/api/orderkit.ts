// Shared helpers for order/payment integration tests (duplicated minimal flow so new suites do not import other test files).
import { randomBytes } from "node:crypto";
import { checkoutSignature, webhookSignature } from "../../src/server/payments/crypto";
import { registerPayment } from "../mocks/razorpay-mock";
import { APP, service } from "./helpers";
import { RZP_SECRET, RZP_WEBHOOK_SECRET, browser, createCustomer, login, type Browser } from "./jar";

export const uid = () => randomBytes(6).toString("hex");
export const ADDR = { recipient_name: "Test Buyer", phone: "9876543210", line1: "1 Test Road", city: "Pune", state: "MH", postal_code: "411001" };
export const variantId = async (sku: string) => (await service.from("product_variants").select("id").eq("sku", sku).single()).data!.id as string;
export const inv = async (sku: string) => { const d = (await service.from("inventory").select("quantity,reserved,v:product_variants!inner(sku)").eq("v.sku", sku).single()).data!; return { quantity: d.quantity, reserved: d.reserved }; };
export const setInv = async (sku: string, quantity: number, reserved = 0) => { await service.from("inventory").update({ quantity, reserved }).eq("variant_id", await variantId(sku)); };

export async function buyer(email: string, items: [string, number][]) {
  await createCustomer(email);
  const b = browser(); await login(b, email);
  const a = await b("/api/account/addresses", { method: "POST", json: ADDR });
  for (const [v, q] of items) await b("/api/cart/items", { method: "POST", json: { variantId: v, quantity: q, mode: "add" } });
  return { b, addressId: a.body.id as string, email };
}
export const checkout = (b: Browser, addressId: string, key = uid() + uid()) => b("/api/checkout", { method: "POST", json: { addressId, idempotencyKey: key } });
export const pay = async (rzpOrder: string, amount: number, status: "captured" | "failed" | "authorized" = "captured") => { const id = `pay_${uid()}`; await registerPayment({ id, order_id: rzpOrder, amount, status, method: "card" }); return id; };
export const verify = (b: Browser, rzpOrder: string, payId: string) => b("/api/checkout/verify", { method: "POST", json: { razorpay_order_id: rzpOrder, razorpay_payment_id: payId, razorpay_signature: checkoutSignature(rzpOrder, payId, RZP_SECRET) } });
export const hook = async (event: string, entity: Record<string, unknown>, eventId = `evt_${uid()}`) => {
  const raw = JSON.stringify({ event, payload: { payment: { entity } } });
  const res = await fetch(`${APP}/api/webhooks/razorpay`, { method: "POST", headers: { "content-type": "application/json", "x-razorpay-signature": webhookSignature(raw, RZP_WEBHOOK_SECRET), "x-razorpay-event-id": eventId }, body: raw });
  return { status: res.status, body: await res.json() };
};