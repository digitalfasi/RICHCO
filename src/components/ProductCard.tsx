"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { imageUrl } from "@/lib/assets";
import { formatMoney } from "@/lib/format";
import type { ProductCardData } from "@/lib/types";
import { useStore } from "./StoreProvider";

const label = (g: string) => g.charAt(0).toUpperCase() + g.slice(1);

export function ProductCard({ p }: { p: ProductCardData }) {
  const router = useRouter();
  const { isWished, toggleWish } = useStore();
  const [imgErr, setImgErr] = useState(false);
  const [hoverErr, setHoverErr] = useState(false);
  const wished = isWished(p.id);
  const hasDistinctHover = !!p.hoverImage && p.hoverImage !== p.cardImage && !hoverErr;
  const discountPct =
    p.comparePaise !== null && p.comparePaise > p.pricePaise
      ? Math.round(((p.comparePaise - p.pricePaise) / p.comparePaise) * 100)
      : null;
  const go = () => router.push(`/product/${p.slug}`);

  return (
    <article className="productCard">
      <div className="productMedia" onClick={go}>
        {(p.badge || (discountPct !== null && discountPct > 0)) && (
          <div className="cardBadges">
            {p.badge && <span className="badge">{p.badge}</span>}
            {discountPct !== null && discountPct > 0 && (
              <span className="badge badgeSale">-{discountPct}%</span>
            )}
          </div>
        )}
        <button
          type="button"
          className={`heart ${wished ? "active" : ""}`}
          aria-label={wished ? "Remove from saved" : "Save"}
          aria-pressed={wished}
          onClick={(e) => {
            e.stopPropagation();
            void toggleWish(p.id);
          }}
        >
          {wished ? "♥" : "♡"}
        </button>

        {!imgErr && p.cardImage ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className={`front${hasDistinctHover ? " hasHover" : ""}`}
              loading="lazy"
              decoding="async"
              src={imageUrl(p.cardImage)}
              alt={p.name}
              onError={() => setImgErr(true)}
            />
            {hasDistinctHover && (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                className="hover"
                loading="lazy"
                decoding="async"
                src={imageUrl(p.hoverImage)}
                alt={`${p.name} alternate view`}
                onError={() => setHoverErr(true)}
              />
            )}
          </>
        ) : (
          <div className="productMediaFallback" aria-hidden="true">RICHCO</div>
        )}
      </div>

      <div className="cardBody">
        <div className="pname">
          <Link href={`/product/${p.slug}`}>{p.name}</Link>
        </div>
        <div className="pmeta">
          <span>{p.color ?? p.style ?? label(p.gender)}</span>
          <span>{label(p.gender)}</span>
        </div>
        <div className="cardPriceRow">
          <span className="price">{formatMoney(p.pricePaise)}</span>
          {p.comparePaise !== null && p.comparePaise > p.pricePaise && (
            <span className="priceCompare">{formatMoney(p.comparePaise)}</span>
          )}
        </div>
      </div>
    </article>
  );
}
