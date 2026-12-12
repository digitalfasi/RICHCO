"use client";
import { useState } from "react";
import { imageUrl } from "@/lib/assets";
import { MediaPicker } from "./MediaPicker";
import { Modal, useConfirm } from "./ui";

export function MediaField({
  label,
  hint,
  value,
  bucket = "site-media",
  allowAnyBucket = false,
  onChange,
  large = false,
}: {
  label: string;
  hint?: string;
  value: string;
  bucket?: "product-images" | "site-media";
  allowAnyBucket?: boolean;
  onChange: (v: string) => void;
  large?: boolean;
}) {
  const [picking, setPicking] = useState(false);
  const [preview, setPreview] = useState(false);
  const confirm = useConfirm();

  async function handleDelete() {
    if (!(await confirm({ title: `Remove ${label.toLowerCase()}?`, body: "This removes the image from this item without deleting the file from your Media Library.", confirm: "Remove image", danger: true }))) return;
    onChange("");
  }

  return (
    <div className="adm-field">
      <span className="adm-lbl">{label}</span>
      {hint && <span className="adm-hint" style={{ marginBottom: 4 }}>{hint}</span>}
      <div style={{ border: "1px solid var(--a-line)", borderRadius: 8, padding: 12, background: "#faf8f5" }}>
        {value ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ borderRadius: 6, overflow: "hidden", background: "#ede9e1", aspectRatio: large ? "16/9" : "16/10", maxHeight: large ? 240 : 170, display: "grid", placeItems: "center" }}>
              <img src={imageUrl(value)} alt={label} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            </div>
            <div className="adm-actions">
              <button type="button" className="adm-btn sec sm" onClick={() => setPreview(true)}>Preview</button>
              <button type="button" className="adm-btn sec sm" onClick={() => setPicking(true)}>Replace image</button>
              <button type="button" className="adm-btn ghost sm" style={{ color: "var(--a-bad)" }} onClick={handleDelete}>Delete image</button>
            </div>
          </div>
        ) : (
          <div style={{ padding: "22px 12px", textAlign: "center", background: "#f4f1ec", borderRadius: 6 }}>
            <p className="adm-hint" style={{ margin: "0 0 10px" }}>No image selected</p>
            <button type="button" className="adm-btn gold sm" onClick={() => setPicking(true)}>+ Choose or upload image</button>
          </div>
        )}
      </div>

      {picking && (
        <MediaPicker
          bucket={allowAnyBucket || value.startsWith("product-images/") || /^the-/.test(value) ? undefined : bucket}
          onClose={() => setPicking(false)}
          onPick={(m) => { onChange(m.ref); setPicking(false); }}
        />
      )}
      {preview && value && (
        <Modal title={label} onClose={() => setPreview(false)} wide>
          <div style={{ background: "#f4f1ec", borderRadius: 8, padding: 10, textAlign: "center" }}>
            <img src={imageUrl(value)} alt={label} style={{ maxWidth: "100%", maxHeight: "70vh", objectFit: "contain", borderRadius: 6 }} />
          </div>
          <div className="adm-actions"><button type="button" className="adm-btn sec" onClick={() => setPreview(false)}>Close</button></div>
        </Modal>
      )}
    </div>
  );
}
