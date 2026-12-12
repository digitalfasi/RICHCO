import { z } from "zod";
import { adminRoute, type Params } from "@/server/admin-route";
import { setProductStatus, statusInput } from "@/server/services/admin";

export const POST = adminRoute<Params<{ id: string }>>({ mutate: true }, async (a, req, ctx) => {
  const { status, version } = statusInput.parse(await req.json());
  return setProductStatus(a.db, z.string().uuid().parse((await ctx.params).id), status, version);
});