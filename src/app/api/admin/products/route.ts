import { z } from "zod";
import { adminRoute } from "@/server/admin-route";
import { json } from "@/server/http";
import { listProductsForAdmin, productInput, saveProduct } from "@/server/services/admin";

const q = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  q: z.string().max(100).optional(),
  status: z.enum(["draft", "published", "archived"]).optional(),
  collection: z.string().uuid().optional(),
});

export const GET = adminRoute({}, async (a, req) => {
  const p = q.parse(Object.fromEntries(new URL(req.url).searchParams));
  return listProductsForAdmin(a.db, p.page, p.pageSize, p.q, p.status, p.collection);
});

export const POST = adminRoute({ mutate: true }, async (a, req) => {
  const { id: _ignored, ...body } = (await req.json()) as Record<string, unknown>;
  void _ignored;
  return json(await saveProduct(a.db, productInput.parse(body)), 201);   // new products always start as draft
});
