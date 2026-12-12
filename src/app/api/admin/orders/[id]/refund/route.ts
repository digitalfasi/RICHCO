import { z } from "zod";
import { adminRoute, type Params } from "@/server/admin-route";
import { refundOnly } from "@/server/services/orders";

/** ADMIN ONLY (A0). Refund without cancelling/restocking (shipped orders, partial refunds, or late payments on cancelled orders). Amount defaults to the remainder. */
export const POST = adminRoute<Params<{ id: string }>>({ admin: true, mutate: true }, async (a, req, ctx) => {
  const b = z.object({ reason: z.string().trim().min(1).max(300), amount_paise: z.number().int().positive().optional(), order_item_id: z.string().uuid().optional() }).parse(await req.json());
  return refundOnly(z.string().uuid().parse((await ctx.params).id), a.userId, b.reason, b.amount_paise ?? null, b.order_item_id ?? null);
});