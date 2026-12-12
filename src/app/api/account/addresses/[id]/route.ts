import { z } from "zod";
import { customerRoute } from "@/server/customer";
import { HttpError } from "@/server/http";
import { addressInput, deleteAddress, updateAddress } from "@/server/services/account";
import type { Params } from "@/server/admin-route";

const id = z.string().uuid();

export const PUT = customerRoute<Params<{ id: string }>>({ mutate: true }, async (c, req, ctx) => {
  const row = await updateAddress(c.db, id.parse((await ctx.params).id), addressInput.parse(await req.json()));
  if (!row) throw new HttpError(404, "not_found");   // also returned for other customers' addresses (RLS) — no existence leak
  return row;
});
export const DELETE = customerRoute<Params<{ id: string }>>({ mutate: true }, async (c, _req, ctx) => {
  if (!(await deleteAddress(c.db, id.parse((await ctx.params).id)))) throw new HttpError(404, "not_found");
  return { ok: true };
});