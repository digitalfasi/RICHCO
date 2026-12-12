import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { CartLine, CartState } from "@/lib/types";
import { mergeGuest, readPending } from "./guest";

type CartRow = {
  quantity: number;
  variant: {
    id: string; size_label: string; price_override_paise: number | null;
    product: {
      id: string; slug: string; name: string; color: string | null; price_paise: number;
      images: { storage_path: string; is_hero: boolean }[];
    };
  };
};

/** Returns the session's cart + wishlist. Prices always come from the database, never from the client. */
export async function readCart(): Promise<CartState> {
  const db = await createClient();
  const { data: auth } = await db.auth.getUser();
  if (!auth.user) return { items: [], subtotalPaise: 0, wishlist: [] };
  if (!auth.user.is_anonymous) {
    // retry a previously failed guest merge (server-signed cookie; the browser cannot choose which guest is merged)
    const pending = await readPending();
    if (pending) await mergeGuest(pending, auth.user.id).catch(() => undefined);
  }

  const [cart, wish] = await Promise.all([
    db.from("cart_items")
      .select("quantity, variant:product_variants(id, size_label, price_override_paise, product:products(id, slug, name, color, price_paise, images:product_images(storage_path, is_hero)))")
      .order("created_at").returns<CartRow[]>(),
    db.from("wishlist_items").select("product_id"),
  ]);
  if (cart.error) throw new Error(`cart: ${cart.error.message}`);

  const items: CartLine[] = (cart.data ?? []).map((r) => {
    const p = r.variant.product;
    return {
      variantId: r.variant.id, productId: p.id, slug: p.slug, name: p.name, color: p.color,
      size: r.variant.size_label, quantity: r.quantity,
      image: (() => { const i = p.images.find((x) => x.is_hero) ?? p.images[0]; return i ? `product-images/${i.storage_path}` : ""; })(),
      unitPaise: r.variant.price_override_paise ?? p.price_paise,
    };
  });
  return {
    items,
    subtotalPaise: items.reduce((s, i) => s + i.unitPaise * i.quantity, 0),
    wishlist: (wish.data ?? []).map((w) => w.product_id),
  };
}

/** Creates a guest (anonymous) session on first write so RLS-protected cart/wishlist rows have an owner. */
export async function ensureSession() {
  const db = await createClient();
  const { data } = await db.auth.getUser();
  if (data.user) return db;
  const { error } = await db.auth.signInAnonymously();
  if (error) throw new Error(`session: ${error.message}`);
  return db;
}