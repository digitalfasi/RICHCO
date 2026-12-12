import { z } from "zod";
import { adminRoute, type Params } from "@/server/admin-route";
import { HttpError } from "@/server/http";
import { cancelAndRefund, cancelUnpaidByStaff } from "@/server/services/orders";

/**
 * Unpaid (never paid, no captured/authorised payment — re-verified inside the SQL function): Staff or Admin, cancels and releases stock.
 * Paid (not shipped): ADMIN ONLY — refund via Razorpay, cancel and restock, once. Staff get 403 here and the SQL functions refuse a non-Admin actor too (A0).
 */
export const POST = adminRoute<Params<{ id: string }>>({ mutate: true }, async (a, req, ctx) => {
  const id = z.string().uuid().parse((await ctx.params).id);
  const { reason } = z.object({ reason: z.string().trim().min(1).max(300) }).parse(await req.json());
  const { data: o } = await a.db.from("orders").select("status, payment_status").eq("id", id).maybeSingle();
  if (!o) throw new HttpError(404, "not_found");
  if (o.payment_status === "unpaid" || o.payment_status === "failed") return cancelUnpaidByStaff(id, a.userId, reason);
  if (a.role !== "admin") throw new HttpError(403, "admin_only");
  if (!["paid", "processing"].includes(o.status)) throw new HttpError(409, "cannot_cancel_after_shipping_refund_instead");
  return cancelAndRefund(id, a.userId, reason);
});