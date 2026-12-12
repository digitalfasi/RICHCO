import { z } from "zod";
import { ensureSession, readCart } from "@/server/cart";
import { rateLimit } from "@/server/limits";
import { assertSameOrigin, handleError, json } from "@/server/http";

const body = z.object({ productId: z.string().uuid(), saved: z.boolean() });

export async function POST(req: Request) {
  const bad = assertSameOrigin(req);
  if (bad) return bad;
  const limited = await rateLimit(req, "cart", 120);
  if (limited) return limited;
  try {
    const { productId, saved } = body.parse(await req.json());
    const db = await ensureSession();
    const { data } = await db.auth.getUser();
    const uid = data.user!.id;
    const { error } = saved
      ? await db.from("wishlist_items").upsert({ user_id: uid, product_id: productId }, { onConflict: "user_id,product_id", ignoreDuplicates: true })
      : await db.from("wishlist_items").delete().eq("user_id", uid).eq("product_id", productId);
    if (error) throw new Error(error.message);
    return json(await readCart());
  } catch (e) {
    return handleError(e);
  }
}