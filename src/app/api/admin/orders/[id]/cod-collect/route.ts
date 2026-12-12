import { z } from "zod";
import { adminRoute, type Params } from "@/server/admin-route";
import { recordCodCollection } from "@/server/services/orders";

/** ADMIN ONLY (A0). Explicitly record COD payment collection on a delivered order. */
export const POST = adminRoute<Params<{ id: string }>>({ admin: true, mutate: true }, async (a, req, ctx) => {
  const b = z.object({ amount_paise: z.number().int().positive(), note: z.string().trim().max(300).optional() }).parse(await req.json());
  return recordCodCollection(z.string().uuid().parse((await ctx.params).id), a.userId, b.amount_paise, b.note ?? null);
});
