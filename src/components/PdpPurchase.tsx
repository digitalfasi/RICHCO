"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { formatMoney } from "@/lib/format";
import type { ProductSizeGuide } from "@/lib/size-guides";
import type { VariantData } from "@/lib/types";
import { PdpSizeGuideModal } from "./PdpSizeGuideModal";
import { useStore } from "./StoreProvider";

export function PdpPurchase({
  variants,
  pricePaise,
  comparePaise,
  discountPct,
  productName,
  sizeGuide,
}: {
  variants: VariantData[];
  pricePaise?: number;
  comparePaise?: number | null;
  discountPct?: number | null;
  productName?: string;
  sizeGuide?: ProductSizeGuide | null;
}) {
  const router = useRouter();
  const { addToCart } = useStore();
  // Prototype preselects size 8; fall back to the first size that is actually available.
  const initial = variants.find((v) => v.size === "8" && v.inStock) ?? variants.find((v) => v.inStock) ?? null;
  const [selected, setSelected] = useState<string | null>(initial?.id ?? null);
  const [busy, setBusy] = useState(false);
  const [hideSticky, setHideSticky] = useState(false);
  const [sizeGuideOpen, setSizeGuideOpen] = useState(false);
  const anyStock = variants.some((v) => v.inStock);
  const activeVar = variants.find((v) => v.id === selected) ?? null;

  useEffect(() => {
    const footer = document.querySelector("footer.footer");
    if (!footer || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        setHideSticky(entries.some((e) => e.isIntersecting));
      },
      { threshold: 0.01 },
    );
    observer.observe(footer);
    return () => observer.disconnect();
  }, []);

  async function add(thenCheckout: boolean) {
    if (!selected || busy) return;
    setBusy(true);
    const ok = await addToCart(selected);
    if (!ok || !thenCheckout) {
      setBusy(false);
      return;
    }
    try {
      const auth = await fetch("/api/account/profile", { cache: "no-store", credentials: "same-origin" });
      setBusy(false);
      router.push(auth.ok ? "/checkout" : "/account?next=/checkout");
    } catch {
      setBusy(false);
      router.push("/account?next=/checkout");
    }
  }

  return (
    <>
      <div className="pdpSection">
        <div className="pdLabel">
          <span>Select size{activeVar ? ` — ${sizeGuide?.sizeSystem ?? "UK"} ${activeVar.size}` : ""}</span>
          {sizeGuide && sizeGuide.isEnabled && (
            <button type="button" className="sizeGuide" onClick={() => setSizeGuideOpen(true)}>
              Size guide
            </button>
          )}
        </div>
        <div className="sizes">
          {variants.map((v) => (
            <button
              key={v.id}
              type="button"
              className={`size ${v.id === selected ? "active" : ""}`}
              disabled={!v.inStock}
              aria-pressed={v.id === selected}
              aria-label={`Size ${v.size}${v.inStock ? "" : " (out of stock)"}`}
              onClick={() => setSelected(v.id)}
            >
              {v.size}
            </button>
          ))}
        </div>
        <div className={`pdpStockNote${anyStock ? "" : " out"}`} role="status">
          {anyStock
            ? activeVar
              ? `UK ${activeVar.size} is in stock and ready to ship`
              : "Select an available size"
            : "Currently out of stock"}
        </div>
      </div>

      <div className="buyrowDesktop">
        <button
          type="button"
          className="buy primary"
          disabled={!selected || busy}
          onClick={() => void add(false)}
        >
          {busy ? "Adding…" : anyStock ? "Add to bag" : "Out of stock"}
        </button>
        <button
          type="button"
          className="buy accent"
          disabled={!selected || busy}
          onClick={() => void add(true)}
        >
          Buy now
        </button>
      </div>

      {/* Independent mobile sticky purchase bar */}
      <div className={`pdpStickyBar${hideSticky ? " hidden" : ""}`} role="region" aria-label="Quick purchase" aria-hidden={hideSticky ? "true" : undefined}>
        {pricePaise !== undefined && (
          <div className="pdpStickyPrice">
            <div className="pdpStickyPriceRow">
              <b>{formatMoney(pricePaise)}</b>
              {comparePaise !== null && comparePaise !== undefined && comparePaise > pricePaise && (
                <span className="pdpStickyCompare">{formatMoney(comparePaise)}</span>
              )}
            </div>
            {discountPct !== null && discountPct !== undefined && discountPct > 0 && (
              <span className="pdpStickySave">{discountPct}% OFF</span>
            )}
          </div>
        )}
        <div className="pdpStickyActions">
          <button
            type="button"
            className="buy primary"
            disabled={!selected || busy}
            onClick={() => void add(false)}
          >
            {busy ? "Adding…" : anyStock ? "Add to bag" : "Out of stock"}
          </button>
          <button
            type="button"
            className="buy accent"
            disabled={!selected || busy}
            onClick={() => void add(true)}
          >
            Buy now
          </button>
        </div>
      </div>
      {sizeGuide && sizeGuide.isEnabled && (
        <PdpSizeGuideModal
          open={sizeGuideOpen}
          onClose={() => setSizeGuideOpen(false)}
          productName={productName}
          guide={sizeGuide}
        />
      )}
    </>
  );
}
