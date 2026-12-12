import { z } from "zod";
import { adminRoute, type Params } from "@/server/admin-route";
import { setLowStockThreshold } from "@/server/services/admin";

export const PUT = adminRoute<Params<{ variantId: string }>>({ mutate: true }, async (a, req, ctx) =>
  setLowStockThreshold(a.db, z.string().uuid().parse((await ctx.params).variantId), z.object({ low_stock_threshold: z.number().int().min(0).max(100000) }).parse(await req.json()).low_stock_threshold));