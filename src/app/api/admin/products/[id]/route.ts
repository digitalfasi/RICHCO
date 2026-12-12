import { z } from "zod";
import { adminRoute, type Params } from "@/server/admin-route";
import { deleteProduct, getProductForAdmin, productInput, saveProduct } from "@/server/services/admin";
import { HttpError } from "@/server/http";

const id = z.string().uuid();

export const GET = adminRoute<Params<{ id: string }>>({}, async (a, _req, ctx) => {
  const row = await getProductForAdmin(a.db, id.parse((await ctx.params).id));
  if (!row) throw new HttpError(404, "not_found");
  return row;
});

/** Full-document update with optimistic locking: body = product fields + the `version` last read. */
export const PUT = adminRoute<Params<{ id: string }>>({ mutate: true }, async (a, req, ctx) => {
  const pid = id.parse((await ctx.params).id);
  const { version, ...body } = (await req.json()) as { version?: number } & Record<string, unknown>;
  return saveProduct(a.db, productInput.parse({ ...body, id: pid }), z.number().int().min(1).parse(version));
});
/** Only drafts can be deleted; published products must be unpublished/archived (keeps order history safe later). */
export const DELETE = adminRoute<Params<{ id: string }>>({ mutate: true }, async (a, _req, ctx) => deleteProduct(a.db, id.parse((await ctx.params).id)));
