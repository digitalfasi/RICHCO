"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { imageUrl } from "@/lib/assets";
import { useStore } from "./StoreProvider";

export function PdpGallery({
  productId,
  productName,
  images,
}: {
  productId: string;
  productName: string;
  images: string[];
}) {
  const { isWished, toggleWish } = useStore();
  const wished = isWished(productId);
  const safeImages = images.length > 0 ? images : [];
  const [idx, setIdx] = useState(0);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [failed, setFailed] = useState<Record<number, boolean>>({});
  const trackRef = useRef<HTMLDivElement>(null);

  const count = safeImages.length;
  const current = count > 0 ? Math.min(idx, count - 1) : 0;

  const go = useCallback(
    (next: number) => {
      if (count <= 1) return;
      const wrapped = ((next % count) + count) % count;
      setIdx(wrapped);
      setZoomed(false);
      if (trackRef.current) {
        const el = trackRef.current;
        el.scrollTo({ left: wrapped * el.clientWidth, behavior: "smooth" });
      }
    },
    [count],
  );

  useEffect(() => {
    if (!zoomOpen) return;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.classList.add("lock");
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setZoomOpen(false);
        setZoomed(false);
      } else if (e.key === "ArrowRight") {
        go(current + 1);
      } else if (e.key === "ArrowLeft") {
        go(current - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.classList.remove("lock");
      window.removeEventListener("keydown", onKey);
    };
  }, [zoomOpen, current, go]);

  function onMobileScroll() {
    const el = trackRef.current;
    if (!el || !el.clientWidth) return;
    const next = Math.round(el.scrollLeft / el.clientWidth);
    if (next !== current && next >= 0 && next < count) setIdx(next);
  }

  return (
    <div className="pdpGallery">
      {/* Desktop vertical thumbnail rail */}
      {count > 1 && (
        <div className="pdpThumbRail" aria-label="Product angles">
          {safeImages.map((img, i) => (
            <button
              key={`${img}-${i}`}
              type="button"
              className={`pdpThumbBtn${i === current ? " active" : ""}`}
              aria-label={`View image ${i + 1} of ${count}`}
              aria-current={i === current ? "true" : undefined}
              onClick={() => go(i)}
            >
              {!failed[i] ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={imageUrl(img)} alt={`${productName} thumbnail ${i + 1}`} onError={() => setFailed((f) => ({ ...f, [i]: true }))} />
              ) : (
                <span className="pdpThumbFallback">R</span>
              )}
            </button>
          ))}
        </div>
      )}

      {/* Main stage (desktop single frame + mobile swipeable track) */}
      <div className="pdpStageWrap">
        <button
          type="button"
          className={`pdpWishBtn${wished ? " active" : ""}`}
          aria-label={wished ? "Remove from saved" : "Save to wishlist"}
          aria-pressed={wished}
          onClick={() => void toggleWish(productId)}
        >
          {wished ? "♥" : "♡"}
        </button>

        {/* Desktop stage */}
        <div className="pdpStageDesktop">
          {count > 0 && !failed[current] ? (
            <button
              type="button"
              className="pdpZoomTrigger"
              aria-label={`Zoom ${productName} image ${current + 1}`}
              onClick={() => {
                setZoomed(false);
                setZoomOpen(true);
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imageUrl(safeImages[current])}
                alt={`${productName} view ${current + 1}`}
                fetchPriority="high"
                decoding="async"
                onError={() => setFailed((f) => ({ ...f, [current]: true }))}
              />
              <span className="pdpZoomHint" aria-hidden="true">Click to zoom</span>
            </button>
          ) : (
            <div className="pdpStageFallback">RICHCO</div>
          )}

          {count > 1 && (
            <>
              <button type="button" className="pdpArrow prev" aria-label="Previous image" onClick={() => go(current - 1)}>‹</button>
              <button type="button" className="pdpArrow next" aria-label="Next image" onClick={() => go(current + 1)}>›</button>
            </>
          )}
        </div>

        {/* Mobile swipeable stage */}
        <div className="pdpStageMobile">
          <div ref={trackRef} className="pdpMobileTrack" onScroll={onMobileScroll}>
            {count > 0 ? (
              safeImages.map((img, i) => (
                <div className="pdpMobileSlide" key={`mob-${img}-${i}`}>
                  {!failed[i] ? (
                    <button
                      type="button"
                      className="pdpMobileZoomBtn"
                      aria-label={`View ${productName} image ${i + 1} fullscreen`}
                      onClick={() => {
                        setIdx(i);
                        setZoomed(false);
                        setZoomOpen(true);
                      }}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={imageUrl(img)}
                        alt={`${productName} view ${i + 1}`}
                        loading={i === 0 ? "eager" : "lazy"}
                        decoding="async"
                        onError={() => setFailed((f) => ({ ...f, [i]: true }))}
                      />
                    </button>
                  ) : (
                    <div className="pdpStageFallback">RICHCO</div>
                  )}
                </div>
              ))
            ) : (
              <div className="pdpMobileSlide">
                <div className="pdpStageFallback">RICHCO</div>
              </div>
            )}
          </div>

          {count > 1 && (
            <div className="pdpMobileMeta">
              <div className="pdpDots" aria-hidden="true">
                {safeImages.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    className={`pdpDot${i === current ? " active" : ""}`}
                    aria-label={`Go to image ${i + 1}`}
                    onClick={() => go(i)}
                  />
                ))}
              </div>
              <span className="pdpCounter">{current + 1} / {count}</span>
            </div>
          )}
        </div>
      </div>

      {/* Fullscreen Zoom Viewer (portaled to body so navbar/page stacking contexts never overlap it) */}
      {zoomOpen &&
        count > 0 &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="pdpLightbox"
            role="dialog"
            aria-modal="true"
            aria-label={`${productName} image viewer`}
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) {
                setZoomOpen(false);
                setZoomed(false);
              }
            }}
          >
            <div className="pdpLightboxTop">
              <span className="pdpLightboxCount">{current + 1} / {count}</span>
              <div className="pdpLightboxTools">
                <button
                  type="button"
                  className="pdpLightboxBtn"
                  onClick={() => setZoomed((z) => !z)}
                  aria-pressed={zoomed}
                >
                  {zoomed ? "Reset zoom" : "Zoom in"}
                </button>
                <button
                  type="button"
                  className="pdpLightboxClose"
                  aria-label="Close image viewer"
                  onClick={() => {
                    setZoomOpen(false);
                    setZoomed(false);
                  }}
                >
                  ✕
                </button>
              </div>
            </div>

            <div className={`pdpLightboxStage${zoomed ? " zoomed" : ""}`} onClick={() => setZoomed((z) => !z)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imageUrl(safeImages[current])}
                alt={`${productName} zoomed view ${current + 1}`}
              />
            </div>

            {count > 1 && (
              <>
                <button type="button" className="pdpLightboxNav prev" aria-label="Previous image" onClick={() => go(current - 1)}>‹</button>
                <button type="button" className="pdpLightboxNav next" aria-label="Next image" onClick={() => go(current + 1)}>›</button>
              </>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}
