import { adminRoute, type Params } from "@/server/admin-route";
import { HttpError, json } from "@/server/http";
import { createContent, isKind, listContent } from "@/server/services/admin";

export const GET = adminRoute<Params<{ kind: string }>>({}, async (a, _req, ctx) => {
  const { kind } = await ctx.params;
  if (!isKind(kind)) throw new HttpError(404, "unknown_kind");
  return listContent(a.db, kind);
});

export const POST = adminRoute<Params<{ kind: string }>>({ mutate: true }, async (a, req, ctx) => {
  const { kind } = await ctx.params;
  if (!isKind(kind)) throw new HttpError(404, "unknown_kind");
  return json(await createContent(a.db, kind, await req.json()), 201);
});