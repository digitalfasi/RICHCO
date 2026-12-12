import { z } from "zod";
import { adminRoute, type Params } from "@/server/admin-route";
import { updateReturnExchangeStatus } from "@/server/services/orders";

const statuses = z.enum([
  "return_requested", "return_approved", "return_rejected", "return_in_progress", "returned", "refund_pending", "refund_processed",
  "exchange_requested", "exchange_approved", "exchange_rejected", "exchange_in_progress", "exchange_completed",
]);

/** Staff/Admin item-level return & exchange workflow update. `refund_processed` is Admin-only and verified in SQL. */
export const POST = adminRoute<Params<{ id: string }>>({ mutate: true }, async (a, req, ctx) => {
  const b = z.object({ order_item_id: z.string().uuid(), status: statuses, note: z.string().trim().max(400).optional() }).parse(await req.json());
  return updateReturnExchangeStatus(z.string().uuid().parse((await ctx.params).id), b.order_item_id, b.status, a.userId, b.note ?? null);
});
