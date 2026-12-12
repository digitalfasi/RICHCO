import { z } from "zod";
import { adminRoute, type Params } from "@/server/admin-route";
import { HttpError } from "@/server/http";
import { discardDraft } from "@/server/services/admin";

/** Throws away the unpublished draft revision of a page/article (live content is untouched). */
export const DELETE = adminRoute<Params<{ kind: string; id: string }>>({ mutate: true }, async (a, _req, ctx) => {
  const { kind, id } = await ctx.params;
  if (kind !== "pages" && kind !== "articles") throw new HttpError(404, "unknown_kind");
  return discardDraft(a.db, kind, z.string().uuid().parse(id));
});