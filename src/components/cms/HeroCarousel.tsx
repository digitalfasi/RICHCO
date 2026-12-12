"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { hasUsableBannerMedia, safeHref, type Button, type HeroBanner } from "@/lib/cms/sections";
import { imageUrl } from "@/lib/assets";
import { Img } from "../Img";

const btnClass = (s: Button["style"]) => ({ white: "btn btnWhite", outline: "btn btnOutline", dark: "btn btnDark", light: "mBtn light", gold: "mBtn gold" }[s]);
const IMAGE_SLIDE_MS = 4000;
const VIDEO_MAX_MS = 12000;

export function HeroCarousel({ variant, banners }: { variant: "desktop" | "mobile"; banners: HeroBanner[] }) {
  const [idx, setIdx] = useState(0);
  const [failedKeys, setFailedKeys] = useState<Record<string, boolean>>({});
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const playable = useMemo(
    () => banners.filter((b, i) => hasUsableBannerMedia(b, variant) && !failedKeys[b.id || String(i)]),
    [banners, variant, failedKeys],
  );

  const safeIdx = playable.length ? idx % playable.length : 0;
  const b = playable[safeIdx] ?? playable[0];
  const slideKey = b ? (b.id || String(safeIdx)) : "empty";
  const isVideo = b?.media_type === "video";

  const advance = useCallback(() => {
    setIdx((i) => (playable.length > 1 ? (i + 1) % playable.length : 0));
  }, [playable.length]);

  const markVideoFailed = useCallback((key: string) => {
    setFailedKeys((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
  }, []);

  useEffect(() => {
    if (playable.length <= 1) return;
    const reduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;
    const delay = isVideo ? VIDEO_MAX_MS : IMAGE_SLIDE_MS;
    const t = setTimeout(advance, delay);
    return () => clearTimeout(t);
  }, [playable.length, safeIdx, isVideo, advance]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !isVideo) return;
    if (el.error) {
      markVideoFailed(slideKey);
      return;
    }
    const p = el.play();
    if (p && typeof p.catch === "function") {
      p.catch(() => {
        // Autoplay may be blocked in headless/restricted environments without marking the media broken
      });
    }
    return () => {
      el.pause();
    };
  }, [slideKey, isVideo, markVideoFailed]);

  if (!b) {
    return variant === "desktop" ? (
      <section className="hero heroDesktop" aria-label="Homepage banners">
        <div style={{ width: "100%", height: "100%", background: "#171513" }} />
        <div className="heroCopy">
          <div className="heroK">RICHCO</div>
          <h1>No Banner Available</h1>
          <p>Currently No Banner Available.</p>
        </div>
      </section>
    ) : (
      <section className="mHomeHero" aria-label="RICHCO mobile hero">
        <div className="mHeroKicker">RICHCO</div>
        <div className="mHeroTitle" role="heading" aria-level={1}>No Banner Available</div>
        <p style={{ fontSize: 13, color: "var(--muted, #6f675c)", margin: "6px 0 12px" }}>Currently No Banner Available.</p>
      </section>
    );
  }

  const imageSrc = variant === "mobile" ? (b.mobile_image || b.image) : b.image;
  const videoSrc = variant === "mobile" ? (b.mobile_video_path || b.video_path) : b.video_path;

  const mediaEl = isVideo && videoSrc ? (
    <video
      ref={videoRef}
      key={videoSrc}
      src={imageUrl(videoSrc)}
      autoPlay
      muted
      playsInline
      loop={playable.length === 1}
      preload="metadata"
      aria-label={b.alt || b.title}
      onEnded={() => {
        if (playable.length > 1) advance();
      }}
      onError={() => markVideoFailed(slideKey)}
      style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
    />
  ) : imageSrc ? (
    <Img name={imageSrc} alt={b.alt} fetchPriority="high" />
  ) : null;

  if (variant === "mobile") {
    return (
      <section className="mHomeHero" aria-label="RICHCO mobile hero">
        <div className="mHeroKicker">{b.kicker}</div>
        <div className="mHeroTitle" role="heading" aria-level={1}>{b.title}</div>
        {b.text && <p className="mHeroText">{b.text}</p>}
        <div className="mHeroActions">
          {b.buttons.map((btn) => <Link key={btn.label} className={btnClass(btn.style)} href={safeHref(btn.href)}>{btn.label}</Link>)}
        </div>
        <div className="mHeroVisual">{mediaEl}</div>
        {playable.length > 1 && (
          <div style={{ display: "flex", justifyContent: "center", gap: 8, marginTop: 10 }}>
            {playable.map((item, i) => (
              <button key={item.id || i} type="button" aria-label={`Banner ${i + 1}`} aria-pressed={i === safeIdx} onClick={() => setIdx(i)}
                style={{ width: 8, height: 8, borderRadius: "50%", border: 0, padding: 0, cursor: "pointer", background: i === safeIdx ? "#171513" : "#cfc8bd" }} />
            ))}
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="hero heroDesktop" aria-roledescription={playable.length > 1 ? "carousel" : undefined} aria-label="Homepage banners">
      {mediaEl}
      <div className="heroCopy">
        <div className="heroK">{b.kicker}</div>
        <h1>{b.title}</h1>
        {b.text && <p>{b.text}</p>}
        <div className="heroBtns">
          {b.buttons.map((btn) => <Link key={btn.label} className={btnClass(btn.style)} href={safeHref(btn.href)}>{btn.label}</Link>)}
        </div>
      </div>
      {playable.length > 1 && (
        <div className="heroDots">
          {playable.map((item, i) => (
            <i key={item.id || i} className={i === safeIdx ? "active" : ""} role="button" tabIndex={0} aria-label={`Show banner ${i + 1}`} aria-pressed={i === safeIdx}
              onClick={() => setIdx(i)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setIdx(i); }} style={{ cursor: "pointer" }} />
          ))}
        </div>
      )}
    </section>
  );
}
