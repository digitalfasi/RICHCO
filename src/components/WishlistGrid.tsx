"use client";

import type { ProductCardData } from "@/lib/types";
import { ProductCard } from "./ProductCard";
import { useStore } from "./StoreProvider";

export function WishlistGrid({ products }: { products: ProductCardData[] }) {
  const { cart, loaded } = useStore();
  const saved = products.filter((p) => cart.wishlist.includes(p.id));
  if (!loaded) return <div className="productRail"><div className="empty" style={{ width: "100%" }}><p>Loading your saved pieces…</p></div></div>;
  return (
    <div className="productRail">
      {saved.length ? saved.map((p) => <ProductCard key={p.id} p={p} />)
        : <div className="empty" style={{ width: "100%" }}><h2>Nothing saved yet.</h2><p>Save a pair while exploring RICHCO.</p></div>}
    </div>
  );
}