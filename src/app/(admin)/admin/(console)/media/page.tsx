"use client";
import { useRef, useState } from "react";
import { imageUrl } from "@/lib/assets";
import { adminApi, errMsg, useApi, when } from "@/components/admin/api";
import { Empty, ErrorBox, Loading, Modal, PageHeader, Pagination, Spinner, useConfirm, useDebounced, useToast } from "@/components/admin/ui";

interface Item { id: string; bucket: "product-images" | "site-media"; path: string; alt_text: string | null; bytes: number | null; mime_type: string | null; created_at: string; is_demo: boolean }
const isVid = (m: { path: string; mime_type?: string | null }) => m.mime_type?.startsWith("video/") || /\.(mp4|webm)$/i.test(m.path);

export default function MediaLibrary() {
  const [bucket, setBucket] = useState(""); const [q, setQ] = useState(""); const dq = useDebounced(q); const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useApi<{ items: Item[]; total: number }>(`/api/admin/media?page=${page}&pageSize=24&q=${encodeURIComponent(dq)}${bucket ? `&bucket=${bucket}` : ""}`);
  const [sel, setSel] = useState<Item | null>(null); const [usage, setUsage] = useState<Record<string, number> | null>(null);
  const [up, setUp] = useState<"product-images" | "site-media">("site-media"); const [busy, setBusy] = useState(false); const file = useRef<HTMLInputElement>(null);
  const toast = useToast(); const confirm = useConfirm();

  async function upload(f: File) {
    setBusy(true); const form = new FormData(); form.set("bucket", up); form.set("file", f); form.set("alt", f.name.replace(/\.[^.]+$/, ""));
    const r = await adminApi("/api/admin/media", { form }); setBusy(false); r.ok ? toast("Uploaded") : toast(errMsg(r), "bad"); reload();
  }
  async function open(m: Item) { setSel(m); setUsage(null); const r = await adminApi(`/api/admin/media/${m.id}`); if (r.ok) setUsage(r.data.usage); }
  async function del(m: Item) {
    if (!(await confirm({ title: "Delete this file?", body: m.path, confirm: "Delete", danger: true }))) return;
    const r = await adminApi(`/api/admin/media/${m.id}`, { method: "DELETE" }); if (r.ok) { toast("File deleted"); setSel(null); reload(); } else toast(errMsg(r), "bad");
  }
  const used = usage ? Object.values(usage).reduce((a, b) => a + b, 0) : 0;

  return (
    <>
      <PageHeader title="Media Library" sub="Images and videos used across products and website content.">
        <select aria-label="Upload destination" value={up} onChange={(e) => setUp(e.target.value as typeof up)} style={{ width: "auto" }}><option value="site-media">Upload to: Site media</option><option value="product-images">Upload to: Product images</option></select>
        <input ref={file} type="file" accept={up === "site-media" ? "image/jpeg,image/png,image/webp,video/mp4,video/webm" : "image/jpeg,image/png,image/webp"} hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} />
        <button className="adm-btn gold" disabled={busy} onClick={() => file.current?.click()}>{busy ? <Spinner /> : "⬆ Upload"}</button>
      </PageHeader>
      <div className="adm-bar"><input type="search" aria-label="Search media" placeholder="Search files…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <select aria-label="Filter bucket" value={bucket} onChange={(e) => { setBucket(e.target.value); setPage(1); }}><option value="">All files</option><option value="site-media">Site media</option><option value="product-images">Product images</option></select></div>
      {loading ? <Loading /> : error ? <ErrorBox message={error} retry={reload} /> : !data || data.items.length === 0 ? <Empty title="No files" body="Upload JPEG, PNG, WebP (max 5 MB for products) or MP4/WebM (max 25 MB for site media)." /> : (
        <>
          <div className="adm-media">{data.items.map((m) => (
            <button key={m.id} className="adm-mi" onClick={() => open(m)}>
              <span className="th">
                {isVid(m) ? <video src={imageUrl(`${m.bucket}/${m.path}`)} muted playsInline preload="metadata" style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "cover" }} /> : <img src={imageUrl(`${m.bucket}/${m.path}`)} alt={m.alt_text ?? ""} loading="lazy" />}
              </span>
              <span className="nm" style={{ display: "block" }}>{m.path}</span>
            </button>
          ))}</div>
          <Pagination page={page} pageSize={24} total={data.total} onPage={setPage} />
        </>
      )}
      {sel && (
        <Modal title="File details" onClose={() => setSel(null)}>
          <div style={{ background: "#f4f1ec", borderRadius: 8, display: "grid", placeItems: "center", padding: 10, marginBottom: 12 }}>
            {isVid(sel) ? <video src={imageUrl(`${sel.bucket}/${sel.path}`)} controls muted playsInline style={{ maxWidth: "100%", maxHeight: 260 }} /> : <img src={imageUrl(`${sel.bucket}/${sel.path}`)} alt={sel.alt_text ?? ""} style={{ maxWidth: "100%", maxHeight: 260 }} />}
          </div>
          <p><b>{sel.path}</b></p>
          <p className="adm-hint">{sel.bucket} · {sel.mime_type ?? "image"} · {sel.bytes ? `${Math.round(sel.bytes / 1024)} KB` : "size n/a"} · {when(sel.created_at)}</p>
          <p className="adm-hint">Reference: <code>{sel.bucket}/{sel.path}</code></p>
          {usage === null ? <Spinner /> : used === 0 ? <div className="adm-box ok">Not used anywhere — safe to delete.</div> : <div className="adm-box warn">In use: {Object.entries(usage).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${k}`).join(", ")}. Remove those references before deleting.</div>}
          <div className="adm-actions"><button className="adm-btn sec" onClick={() => setSel(null)}>Close</button><button className="adm-btn bad" disabled={usage === null || used > 0} onClick={() => del(sel)}>Delete file</button></div>
        </Modal>
      )}
    </>
  );
}