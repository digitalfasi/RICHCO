import { z } from "zod";
import { adminRoute, type Params } from "@/server/admin-route";
import { HttpError } from "@/server/http";
import { publishContent, versionInput } from "@/server/services/admin";

/** Copies the saved draft revision live in one transaction (pages, articles). */
export const POST = adminRoute<Params<{ kind: string; id: string }>>({ mutate: true }, async (a, req, ctx) => {
  const { kind, id } = await ctx.params;
  if (kind !== "pages" && kind !== "articles") throw new HttpError(404, "unknown_kind");
  return publishContent(a.db, kind, z.string().uuid().parse(id), versionInput.parse(await req.json()).version);
});