import { z } from "zod";
import { adminRoute, type Params } from "@/server/admin-route";
import { HttpError } from "@/server/http";
import { isKind, setContentStatus, statusInput } from "@/server/services/admin";

export const POST = adminRoute<Params<{ kind: string; id: string }>>({ mutate: true }, async (a, req, ctx) => {
  const { kind, id } = await ctx.params;
  if (!isKind(kind)) throw new HttpError(404, "unknown_kind");
  const { status, version } = statusInput.parse(await req.json());
  return setContentStatus(a.db, kind, z.string().uuid().parse(id), status, version);
});