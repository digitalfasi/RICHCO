import { z } from "zod";
import { adminRoute, type Params } from "@/server/admin-route";
import { advanceOrder, statusInput } from "@/server/services/orders";

/** Fulfilment state machine (paid -> processing -> shipped -> delivered), enforced in SQL with row locks + version check. */
export const POST = adminRoute<Params<{ id: string }>>({ mutate: true }, async (a, req, ctx) => advanceOrder(z.string().uuid().parse((await ctx.params).id), a.userId, statusInput.parse(await req.json())));