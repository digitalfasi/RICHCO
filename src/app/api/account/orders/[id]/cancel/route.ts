import { z } from "zod";
import { customerRoute } from "@/server/customer";
import type { Params } from "@/server/admin-route";
import { customerCancel } from "@/server/services/orders";

export const POST = customerRoute<Params<{ id: string }>>({ mutate: true }, async (c, req, ctx) =>
  customerCancel(c.userId, z.string().uuid().parse((await ctx.params).id), z.object({ reason: z.string().trim().max(300).default("") }).parse(await req.json()).reason));