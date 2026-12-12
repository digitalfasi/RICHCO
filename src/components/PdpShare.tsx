"use client";

import { useState } from "react";
import { useStore } from "./StoreProvider";

export function PdpShare({ title, slug }: { title: string; slug: string }) {
  const { toast } = useStore();
  const [copied, setCopied] = useState(false);

  async function share() {
    const url = typeof window !== "undefined" ? `${window.location.origin}/product/${slug}` : `/product/${slug}`;
    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({ title: `${title} — RICHCO`, url });
        return;
      }
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        toast("Product link copied");
        setTimeout(() => setCopied(false), 2500);
        return;
      }
      toast("Unable to share from this browser");
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      toast("Could not share product link");
    }
  }

  return (
    <button
      type="button"
      className="pdpShareBtn"
      onClick={() => void share()}
      aria-label={`Share ${title}`}
      title="Share product"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
        <circle cx="18" cy="5" r="3" />
        <circle cx="6" cy="12" r="3" />
        <circle cx="18" cy="19" r="3" />
        <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
        <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
      </svg>
      <span className="pdpShareLabel">{copied ? "Copied" : "Share"}</span>
    </button>
  );
}
