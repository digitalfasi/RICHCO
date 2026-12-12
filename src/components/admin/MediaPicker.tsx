"use client";
import { useRef, useState } from "react";
import { imageUrl } from "@/lib/assets";
import { adminApi, errMsg, useApi } from "./api";
import { Empty, ErrorBox, Loading, Modal, Pagination, Spinner, useDebounced, useToast } from "./ui";

export interface PickedMedia { bucket: "product-images" | "site-media"; path: string; ref: string; alt: string | null; mime_type?: string }
interface Item { id: string; bucket: "product-images" | "site-media"; path: string; alt_text: string | null; mime_type?: string }

const isVideo = (m: { path: string; mime_type?: string }) => m.mime_type?.startsWith("video/") || /\.(mp4|webm)$/i.test(m.path);

/** Choose an existing file from the media library or upload a new one (validated server-side). */
export function MediaPicker({
  bucket,
  accept = "image",
  onPick,
  onClose,
}: {
  bucket?: "product-images" | "site-media";
  accept?: "image" | "video" | "media";
  onPick: (m: PickedMedia) => void;
  onClose: () => void;
}) {
  const [b, setB] = useState<"product-images" | "site-media">(bucket ?? "site-media");
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const file = useRef<HTMLInputElement>(null);
  const { data, error, loading, reload } = useApi<{ items: Item[]; total: number }>(`/api/admin/media?bucket=${b}&q=${encodeURIComponent(dq)}&page=${page}&pageSize=24`);

  const allowVideo = b === "site-media" && (accept === "video" || accept === "media");
  const acceptAttr = accept === "video" ? "video/mp4,video/webm" : allowVideo ? "image/jpeg,image/png,image/webp,video/mp4,video/webm" : "image/jpeg,image/png,image/webp";

  async function upload(f: File) {
    setBusy(true);
    const form = new FormData();
    form.set("bucket", b);
    form.set("file", f);
    form.set("alt", f.name.replace(/\.[^.]+$/, ""));
    const r = await adminApi("/api/admin/media", { form });
    setBusy(false);
    if (!r.ok) {
      const msg = r.data?.error === "file_too_large_or_empty"
        ? `File exceeds the ${b === "product-images" ? "5 MB" : "25 MB"} limit or is empty.`
        : r.data?.error === "unsupported_media_type"
          ? "Unsupported format. Upload JPEG, PNG, WebP, MP4, or WebM."
          : errMsg(r);
      return toast(msg, "bad");
    }
    toast("Uploaded");
    onPick({ bucket: b, path: r.data.path, ref: r.data.ref, alt: f.name.replace(/\.[^.]+$/, ""), mime_type: r.data.mime_type });
  }

  const items = (data?.items ?? []).filter((m) => (accept === "video" ? isVideo(m) : accept === "image" ? !isVideo(m) : true));

  return (
    <Modal title="Media library" onClose={onClose} wide>
      <div className="adm-bar">
        {!bucket && <select aria-label="Bucket" value={b} onChange={(e) => { setB(e.target.value as typeof b); setPage(1); }}><option value="site-media">Site media</option><option value="product-images">Product images</option></select>}
        <input type="search" placeholder="Search files…" aria-label="Search files" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <input ref={file} type="file" accept={acceptAttr} hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} />
        <button className="adm-btn gold" disabled={busy} onClick={() => file.current?.click()}>{busy ? <Spinner /> : "⬆ Upload new"}</button>
        <span className="adm-hint">
          {accept === "video" ? "MP4 or WebM · max 25 MB" : allowVideo ? "JPEG, PNG, WebP, MP4 or WebM · max 25 MB" : `JPEG, PNG or WebP · max ${b === "product-images" ? "5" : "25"} MB`}
        </span>
      </div>
      {loading ? <Loading /> : error ? <ErrorBox message={error} retry={reload} /> : items.length === 0 ? <Empty title="No matching files" body="Upload a file to get started." /> : (
        <>
          <div className="adm-media">{items.map((m) => (
            <button key={m.id} className="adm-mi" title={m.path} onClick={() => onPick({ bucket: m.bucket, path: m.path, ref: `${m.bucket}/${m.path}`, alt: m.alt_text, mime_type: m.mime_type })}>
              <span className="th">
                {isVideo(m) ? (
                  <video src={imageUrl(`${m.bucket}/${m.path}`)} muted playsInline preload="metadata" style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "cover" }} />
                ) : (
                  <img src={imageUrl(`${m.bucket}/${m.path}`)} alt={m.alt_text ?? ""} loading="lazy" />
                )}
              </span>
              <span className="nm" style={{ display: "block" }}>{m.path}</span>
            </button>
          ))}</div>
          <Pagination page={page} pageSize={24} total={data?.total ?? 0} onPage={setPage} />
        </>
      )}
      <div className="adm-actions"><button className="adm-btn sec" onClick={onClose}>Close</button></div>
    </Modal>
  );
}
