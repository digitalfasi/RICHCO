import { z } from "zod";
import { ensureSession, readCart } from "@/server/cart";
import { rateLimit } from "@/server/limits";
import { assertSameOrigin, fail, handleError, json } from "@/server/http";

const body = z.object({
  variantId: z.string().uuid(),
  quantity: z.number().int().min(0).max(99),
  mode: z.enum(["add", "set"]).default("set"),
});

/** add: increment by quantity. set: absolute quantity (0 removes). Stock is validated in the database function. */
export async function POST(req: Request) {
  const bad = assertSameOrigin(req);
  if (bad) return bad;
  const limited = await rateLimit(req, "cart", 120);
  if (limited) return limited;
  try {
    const { variantId, quantity, mode } = body.parse(await req.json());
    const db = await ensureSession();
    const { error } = await db.rpc("set_cart_item", { p_variant: variantId, p_qty: quantity, p_add: mode === "add" });
    if (error) {
      if (error.message.startsWith("insufficient_stock")) return fail(error.message, 409);
      if (error.message === "variant_unavailable") return fail("variant_unavailable", 409);
      throw new Error(error.message);
    }
    return json(await readCart());
  } catch (e) {
    return handleError(e);
  }
}