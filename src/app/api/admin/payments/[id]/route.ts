import { z } from "zod";
import { adminRoute, type Params } from "@/server/admin-route";
import { HttpError, dbError } from "@/server/http";

export const GET = adminRoute<Params<{ id: string }>>({ admin: true }, async (a, _req, ctx) => {
  const id = z.string().uuid().parse((await ctx.params).id);
  const mode = process.env.RAZORPAY_KEY_ID?.startsWith("rzp_live_") ? "live" : "test";

  const pay = await a.db
    .from("payments")
    .select(
      "id, order_id, provider, provider_order_id, provider_payment_id, status, amount_paise, currency, method, error_code, error_description, signature_verified, created_at, updated_at, order:orders!inner(id, order_number, email, status, payment_status, subtotal_paise, shipping_paise, total_paise, refund_required, created_at, paid_at, shipping_address)",
    )
    .eq("id", id)
    .maybeSingle();

  if (pay.error) throw dbError(pay.error);
  if (!pay.data) throw new HttpError(404, "not_found");

  const refunds = await a.db
    .from("refunds")
    .select("id, provider_refund_id, amount_paise, status, reason, created_at")
    .eq("payment_id", id)
    .order("created_at", { ascending: false });
  if (refunds.error) throw dbError(refunds.error);

  return { mode, payment: pay.data, refunds: refunds.data ?? [] };
});
