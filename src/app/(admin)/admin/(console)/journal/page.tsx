"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { imageUrl } from "@/lib/assets";
import { adminApi, errMsg, slugify, useApi, when } from "@/components/admin/api";
import { Badge, Empty, ErrorBox, Field, Loading, Modal, PageHeader, useConfirm, useToast } from "@/components/admin/ui";

interface A {
  id: string;
  slug: string;
  title: string;
  kicker: string | null;
  cover_path: string | null;
  card_path: string | null;
  status: "draft" | "published" | "archived";
  is_demo: boolean;
  updated_at: string;
}

export default function Journal() {
  const router = useRouter();
  const { data, error, loading, reload } = useApi<A[]>("/api/admin/content/articles");
  const toast = useToast();
  const confirm = useConfirm();
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [err, setErr] = useState<string | null>(null);

  async function create() {
    if (!title.trim() || !slug) return setErr("Title and URL are required.");
    const r = await adminApi("/api/admin/content/articles", { json: { slug, title: title.trim(), body_md: "Write your story in **Markdown**.", kicker: "STORY" } });
    if (!r.ok) return setErr(errMsg(r));
    router.push(`/admin/journal/${r.data.id}`);
  }
  async function del(a: A) {
    if (!(await confirm({ title: `Delete “${a.title}”?`, body: "Only unpublished articles can be deleted.", confirm: "Delete", danger: true }))) return;
    const r = await adminApi(`/api/admin/content/articles/${a.id}`, { method: "DELETE" });
    r.ok ? toast("Deleted") : toast(errMsg(r), "bad");
    reload();
  }

  const rows = data ?? [];
  return (
    <>
      <PageHeader title="Journal" sub="Editorial stories for The Vault with visual cover management.">
        <button className="adm-btn" onClick={() => { setCreating(true); setTitle(""); setSlug(""); setErr(null); }}>+ New article</button>
      </PageHeader>
      {loading ? <Loading /> : error ? <ErrorBox message={error} retry={reload} /> : rows.length === 0 ? (
        <div className="adm-card"><Empty title="No articles yet" body="Write your first story." action={<button className="adm-btn" onClick={() => { setCreating(true); setTitle(""); setSlug(""); setErr(null); }}>+ New article</button>} /></div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))", gap: 18 }}>
          {rows.map((a) => {
            const img = a.card_path || a.cover_path;
            return (
              <article key={a.id} className="adm-card" style={{ padding: 0, overflow: "hidden", marginBottom: 0, display: "flex", flexDirection: "column" }}>
                <Link href={`/admin/journal/${a.id}`} style={{ display: "block", aspectRatio: "16/10", background: "#f2eee7", overflow: "hidden" }}>
                  {img ? (
                    <img src={imageUrl(img)} alt={a.title} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                  ) : (
                    <div style={{ width: "100%", height: "100%", display: "grid", placeItems: "center", color: "var(--a-muted)", fontSize: 13 }}>No cover image</div>
                  )}
                </Link>
                <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 8, flex: 1 }}>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                    <Badge value={a.status} />
                    {a.kicker && <Badge value="gold" label={a.kicker} />}
                  </div>
                  <Link href={`/admin/journal/${a.id}`} style={{ fontFamily: "var(--a-serif)", fontSize: 18, fontWeight: 600, textDecoration: "none", lineHeight: 1.3 }}>
                    {a.title}
                  </Link>
                  <div className="adm-hint" style={{ marginTop: "auto" }}>Updated {when(a.updated_at)}</div>
                  <div className="adm-actions" style={{ marginTop: 6 }}>
                    <Link className="adm-btn sec sm" href={`/admin/journal/${a.id}`}>Edit article</Link>
                    {a.status !== "published" && <button className="adm-btn ghost sm" style={{ color: "var(--a-bad)" }} onClick={() => del(a)}>Delete</button>}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {creating && (
        <Modal title="New article" onClose={() => setCreating(false)}>
          {err && <div className="adm-box bad" role="alert">{err}</div>}
          <Field label="Title" id="at"><input id="at" type="text" value={title} onChange={(e) => { setTitle(e.target.value); setSlug(slugify(e.target.value)); }} /></Field>
          <Field label="URL" id="as" hint={`/article/${slug || "…"} — auto-updates from title`}><input id="as" type="text" value={slug} disabled readOnly /></Field>
          <div className="adm-actions"><button className="adm-btn sec" onClick={() => setCreating(false)}>Cancel</button><button className="adm-btn" onClick={create}>Create &amp; write</button></div>
        </Modal>
      )}
    </>
  );
}
