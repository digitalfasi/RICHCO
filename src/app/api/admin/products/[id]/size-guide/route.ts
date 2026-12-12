import { z } from "zod";
import { adminRoute } from "@/server/admin-route";
import { HttpError } from "@/server/http";
import {
  adminDeleteProductSizeGuide,
  adminGetProductSizeGuide,
  adminUpsertProductSizeGuide,
} from "@/server/services/size-guides";

const uuidSchema = z.string().uuid();

export const GET = adminRoute<{ params: Promise<{ id: string }> }>({}, async (a, _req, ctx) => {
  const { id } = await ctx.params;
  if (!uuidSchema.safeParse(id).success) throw new HttpError(400, "invalid_id");
  const guide = await adminGetProductSizeGuide(a.db, id);
  return { guide };
});

export const PUT = adminRoute<{ params: Promise<{ id: string }> }>({ admin: true, mutate: true }, async (a, req, ctx) => {
  const { id } = await ctx.params;
  if (!uuidSchema.safeParse(id).success) throw new HttpError(400, "invalid_id");
  const body = await req.json();
  const guide = await adminUpsertProductSizeGuide(a.db, a.userId, id, body);
  return { guide };
});

export const DELETE = adminRoute<{ params: Promise<{ id: string }> }>({ admin: true, mutate: true }, async (a, _req, ctx) => {
  const { id } = await ctx.params;
  if (!uuidSchema.safeParse(id).success) throw new HttpError(400, "invalid_id");
  return adminDeleteProductSizeGuide(a.db, id);
});
