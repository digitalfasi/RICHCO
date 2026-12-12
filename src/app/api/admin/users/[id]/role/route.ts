import { z } from "zod";
import { adminRoute, type Params } from "@/server/admin-route";
import { setUserRole } from "@/server/services/admin";

/** Admin only. Self-demotion and removal of the last admin are rejected by the database. */
export const PUT = adminRoute<Params<{ id: string }>>({ admin: true, mutate: true }, async (a, req, ctx) =>
  setUserRole(a.db, z.string().uuid().parse((await ctx.params).id), z.object({ role: z.enum(["admin", "staff", "customer"]) }).parse(await req.json()).role));