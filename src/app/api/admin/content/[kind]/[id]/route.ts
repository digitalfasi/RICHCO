import { z } from "zod";
import { adminRoute, type Params } from "@/server/admin-route";
import { HttpError, json } from "@/server/http";
import { deleteContent, getContent, isKind, updateContent } from "@/server/services/admin";

type P = Params<{ kind: string; id: string }>;
const id = z.string().uuid();

export const GET = adminRoute<P>({}, async (a, _req, ctx) => {
  const { kind, id: rid } = await ctx.params;
  if (!isKind(kind)) throw new HttpError(404, "unknown_kind");
  return getContent(a.db, kind, id.parse(rid));
});

export const PUT = adminRoute<P>({ mutate: true }, async (a, req, ctx) => {
  const { kind, id: rid } = await ctx.params;
  if (!isKind(kind)) throw new HttpError(404, "unknown_kind");
  return updateContent(a.db, kind, id.parse(rid), await req.json());
});

export const DELETE = adminRoute<P>({ mutate: false }, async (a, _req, ctx) => {
  const { kind, id: rid } = await ctx.params;
  if (!isKind(kind)) throw new HttpError(404, "unknown_kind");
  await deleteContent(a.db, kind, id.parse(rid));
  return json({ ok: true });
});