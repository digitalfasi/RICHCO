"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import type { ProductSizeGuide } from "@/lib/size-guides";

export function PdpSizeGuideModal({
  open,
  onClose,
  productName,
  guide,
}: {
  open: boolean;
  onClose: () => void;
  productName?: string;
  guide: ProductSizeGuide;
}) {
  useEffect(() => {
    if (!open) return;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.classList.add("lock");
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.classList.remove("lock");
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="pdpSizeModalBack"
      role="dialog"
      aria-modal="true"
      aria-label={`${productName ? `${productName} — ` : ""}${guide.title}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="pdpSizeModal">
        <div className="pdpSizeModalHead">
          <div>
            <div className="pdpSizeModalKicker">
              {guide.sizeSystem} SIZES · {guide.measurementUnit}
              {productName ? ` · ${productName}` : ""}
            </div>
            <h2 className="pdpSizeModalTitle">{guide.title}</h2>
          </div>
          <button type="button" className="pdpSizeModalClose" onClick={onClose} aria-label="Close size guide">
            ✕
          </button>
        </div>

        {guide.description && <p className="pdpSizeModalDesc">{guide.description}</p>}

        <div className="pdpSizeTableWrap">
          <table className="pdpSizeTable">
            <thead>
              <tr>
                {guide.columns.map((col, idx) => (
                  <th key={idx} scope="col">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {guide.rows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {guide.columns.map((_, cIdx) => (
                    <td key={cIdx}>{row[cIdx] || "—"}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {(guide.fitRecommendation || guide.instructions) && (
          <div className="pdpSizeModalNotes">
            {guide.fitRecommendation && (
              <p className="pdpSizeModalFit">
                <strong>Fit note:</strong> {guide.fitRecommendation}
              </p>
            )}
            {guide.instructions && <p className="pdpSizeModalInst">{guide.instructions}</p>}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
