import { z } from "zod";
import { adminRoute, type Params } from "@/server/admin-route";
import { retryEmail } from "@/server/email/outbox";

export const POST = adminRoute<Params<{ id: string }>>({ mutate: true }, async (_a, _r, ctx) => ({ result: await retryEmail(z.string().uuid().parse((await ctx.params).id)) }));