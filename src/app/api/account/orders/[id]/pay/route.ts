import { z } from "zod";
import { customerRoute } from "@/server/customer";
import type { Params } from "@/server/admin-route";
import { payExisting } from "@/server/services/orders";

/** Re-open payment for an existing unpaid order (e.g. after a failed or abandoned attempt). */
export const POST = customerRoute<Params<{ id: string }>>({ mutate: true }, async (c, _req, ctx) => payExisting({ id: c.userId, email: c.email }, z.string().uuid().parse((await ctx.params).id)));