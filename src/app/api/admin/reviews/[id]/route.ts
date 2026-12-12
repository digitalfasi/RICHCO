import { z } from "zod";
import { adminRoute } from "@/server/admin-route";
import { HttpError } from "@/server/http";
import { adminDeleteReview, adminUpdateReview } from "@/server/services/reviews";

const uuidSchema = z.string().uuid();

export const PUT = adminRoute<{ params: Promise<{ id: string }> }>({ admin: true, mutate: true }, async (a, req, ctx) => {
  const { id } = await ctx.params;
  if (!uuidSchema.safeParse(id).success) throw new HttpError(400, "invalid_id");
  const body = await req.json();
  return adminUpdateReview(a.db, a.userId, id, body);
});

export const DELETE = adminRoute<{ params: Promise<{ id: string }> }>({ admin: true, mutate: true }, async (a, _req, ctx) => {
  const { id } = await ctx.params;
  if (!uuidSchema.safeParse(id).success) throw new HttpError(400, "invalid_id");
  return adminDeleteReview(a.db, a.userId, id);
});
