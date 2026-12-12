import { z } from "zod";
import { adminRoute, type Params } from "@/server/admin-route";
import { deleteMedia, mediaUsage } from "@/server/services/admin";

const id = z.string().uuid();
/** Usage report for one asset (what references it). */
export const GET = adminRoute<Params<{ id: string }>>({}, async (a, _r, ctx) => mediaUsage(a.db, id.parse((await ctx.params).id)));
/** Deletes the asset (storage object + record) only if nothing references it. */
export const DELETE = adminRoute<Params<{ id: string }>>({ mutate: true }, async (a, _r, ctx) => deleteMedia(a.db, id.parse((await ctx.params).id)));