import { z } from "zod";
import { adminRoute } from "@/server/admin-route";
import { adjustInventory, listInventory } from "@/server/services/admin";

const body = z.object({ variantId: z.string().uuid(), delta: z.number().int().min(-100000).max(100000).refine((n) => n !== 0, "delta must be non-zero"), reason: z.string().trim().min(1).max(500) });

export const POST = adminRoute({ mutate: true }, async (a, req) => {
  const b = body.parse(await req.json());
  return adjustInventory(a.db, b.variantId, b.delta, b.reason);
});
const q = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  q: z.string().max(100).optional(),
  low: z.enum(["1", "0"]).optional(),
  stock: z.enum(["low", "out"]).optional(),
});
export const GET = adminRoute({}, async (a, req) => {
  const p = q.parse(Object.fromEntries(new URL(req.url).searchParams));
  return listInventory(a.db, { ...p, low: p.low === "1" });
});
