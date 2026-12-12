import { z } from "zod";
import { customerRoute } from "@/server/customer";
import type { Params } from "@/server/admin-route";
import { requestReturnExchange } from "@/server/services/orders";

/** Customer item-level return or exchange request (ownership, delivered state, and captured window enforced in SQL). */
export const POST = customerRoute<Params<{ id: string }>>({ mutate: true }, async (c, req, ctx) => {
  const b = z.object({ order_item_id: z.string().uuid(), type: z.enum(["return", "exchange"]), note: z.string().trim().max(400).optional() }).parse(await req.json());
  return requestReturnExchange(z.string().uuid().parse((await ctx.params).id), b.order_item_id, b.type, c.userId, b.note ?? null);
});
