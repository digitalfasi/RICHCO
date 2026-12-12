"use client";
import { useCallback, useEffect, useState } from "react";
import {
  ADMIN_MODERATION_STATUSES,
  REVIEW_MAX_REPLY,
  REVIEW_STATUSES,
  REVIEWS_PAGE_SIZE,
  type ReviewMediaItem,
  type ReviewStatus,
} from "@/lib/reviews";
import { adminApi, errMsg } from "@/components/admin/api";
import {
  Badge,
  DataTable,
  Empty,
  ErrorBox,
  Field,
  Loading,
  Modal,
  PageHeader,
  Pagination,
  useConfirm,
  useDebounced,
  useRole,
  useToast,
  type Col,
} from "@/components/admin/ui";

interface AdminReviewRow {
  id: string;
  productId: string;
  productName: string;
  productSlug: string;
  userId: string;
  authorName: string;
  rating: number;
  title: string | null;
  body: string;
  status: ReviewStatus;
  adminReply: string | null;
  adminReplyAt: string | null;
  moderatedAt: string | null;
  createdAt: string;
  updatedAt: string;
  media: ReviewMediaItem[];
}

interface ProductOption {
  id: string;
  name: string;
  slug: string;
}

interface ListPayload {
  items: AdminReviewRow[];
  total: number;
  page: number;
  pageSize: number;
  products: ProductOption[];
}

const fmtDate = (iso: string | null) => {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  } catch {
    return "—";
  }
};

export default function AdminReviewsPage() {
  const role = useRole();
  const toast = useToast();
  const confirm = useConfirm();

  const [productId, setProductId] = useState("");
  const [status, setStatus] = useState("");
  const [rating, setRating] = useState("");
  const [q, setQ] = useState("");
  const debouncedQ = useDebounced(q, 300);
  const [page, setPage] = useState(1);

  const [data, setData] = useState<ListPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [editing, setEditing] = useState<AdminReviewRow | null>(null);
  const [editStatus, setEditStatus] = useState<(typeof ADMIN_MODERATION_STATUSES)[number]>("published");
  const [editReply, setEditReply] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (role !== "admin") {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErr(null);
    const params = new URLSearchParams();
    if (productId) params.set("productId", productId);
    if (status) params.set("status", status);
    if (rating) params.set("rating", rating);
    if (debouncedQ.trim()) params.set("q", debouncedQ.trim());
    params.set("page", String(page));
    params.set("pageSize", String(REVIEWS_PAGE_SIZE));

    const res = await adminApi<ListPayload>(`/api/admin/reviews?${params.toString()}`);
    if (!res.ok) {
      setErr(errMsg(res));
      setLoading(false);
      return;
    }
    setData(res.data);
    setLoading(false);
  }, [role, productId, status, rating, debouncedQ, page]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setPage(1);
  }, [productId, status, rating, debouncedQ]);

  const quickStatus = async (row: AdminReviewRow, nextStatus: ReviewStatus) => {
    setBusyId(row.id);
    const res = await adminApi(`/api/admin/reviews/${row.id}`, {
      method: "PUT",
      json: { status: nextStatus },
    });
    setBusyId(null);
    if (!res.ok) {
      toast(errMsg(res), "bad");
      return;
    }
    toast(`Review marked ${nextStatus}.`);
    void load();
  };

  const handleDelete = async (row: AdminReviewRow) => {
    const ok = await confirm({
      title: "Delete review permanently?",
      body: `This will permanently remove ${row.authorName}'s ${row.rating}★ review for ${row.productName}.`,
      confirm: "Delete review",
      danger: true,
    });
    if (!ok) return;
    setBusyId(row.id);
    const res = await adminApi(`/api/admin/reviews/${row.id}`, { method: "DELETE" });
    setBusyId(null);
    if (!res.ok) {
      toast(errMsg(res), "bad");
      return;
    }
    toast("Review deleted.");
    void load();
  };

  const openEditor = (row: AdminReviewRow) => {
    setEditing(row);
    setEditStatus(row.status === "pending" ? "published" : row.status);
    setEditReply(row.adminReply ?? "");
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || saving) return;
    setSaving(true);
    const res = await adminApi(`/api/admin/reviews/${editing.id}`, {
      method: "PUT",
      json: {
        status: editStatus,
        adminReply: editReply.trim() || null,
      },
    });
    setSaving(false);
    if (!res.ok) {
      toast(errMsg(res), "bad");
      return;
    }
    toast("Review updated.");
    setEditing(null);
    void load();
  };

  if (role !== "admin") {
    return (
      <>
        <PageHeader title="Product Reviews" sub="Administrator access required." />
        <ErrorBox message="Only Administrators may moderate customer reviews or manage official replies." />
      </>
    );
  }

  const cols: Col<AdminReviewRow>[] = [
    {
      key: "product",
      head: "Product & Author",
      cell: (r) => (
        <div style={{ minWidth: 160 }}>
          <div style={{ fontWeight: 600 }}>{r.productName}</div>
          <div style={{ fontSize: 12, color: "var(--muted)" }}>{r.authorName}</div>
        </div>
      ),
    },
    {
      key: "review",
      head: "Review",
      cell: (r) => (
        <div style={{ maxWidth: 420 }}>
          <div style={{ fontSize: 13, marginBottom: 4 }}>
            <strong aria-label={`${r.rating} out of 5 stars`}>{"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)}</strong>
            {r.title && <span style={{ fontWeight: 600, marginLeft: 8 }}>{r.title}</span>}
          </div>
          <p style={{ margin: 0, fontSize: 13, lineHeight: 1.45, whiteSpace: "pre-line" }}>{r.body}</p>
          {r.media.length > 0 && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
              {r.media.map((m) =>
                m.mediaType === "image" ? (
                  <a key={m.id} href={m.url} target="_blank" rel="noreferrer" style={{ display: "block", width: 48, height: 48, border: "1px solid var(--line)", overflow: "hidden" }}>
                    <img src={m.url} alt="Review attachment" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  </a>
                ) : (
                  <video key={m.id} src={m.url} controls preload="metadata" style={{ width: 96, height: 48, objectFit: "cover", border: "1px solid var(--line)", background: "#000" }} />
                ),
              )}
            </div>
          )}
          {r.adminReply && (
            <div style={{ marginTop: 8, padding: "8px 10px", background: "#faf8f4", borderLeft: "2px solid #8a7356", fontSize: 12 }}>
              <strong>Admin reply:</strong> {r.adminReply}
            </div>
          )}
        </div>
      ),
    },
    {
      key: "status",
      head: "Status & Dates",
      cell: (r) => (
        <div style={{ minWidth: 150, display: "flex", flexDirection: "column", gap: 4 }}>
          <div><Badge value={r.status} /></div>
          <span style={{ fontSize: 11, color: "var(--muted)" }}>Submitted: {fmtDate(r.createdAt)}</span>
          {r.moderatedAt && <span style={{ fontSize: 11, color: "var(--muted)" }}>Moderated: {fmtDate(r.moderatedAt)}</span>}
        </div>
      ),
    },
    {
      key: "actions",
      head: "Actions",
      cell: (r) => {
        const disabled = busyId === r.id;
        return (
          <div className="adm-actions" style={{ flexWrap: "wrap", gap: 6, maxWidth: 260 }}>
            {r.status !== "published" && (
              <button className="adm-btn sm" disabled={disabled} onClick={() => quickStatus(r, "published")}>
                {r.status === "hidden" || r.status === "rejected" ? "Restore" : "Publish"}
              </button>
            )}
            {r.status === "published" && (
              <button className="adm-btn sec sm" disabled={disabled} onClick={() => quickStatus(r, "hidden")}>
                Hide
              </button>
            )}
            {r.status !== "rejected" && (
              <button className="adm-btn sec sm" disabled={disabled} onClick={() => quickStatus(r, "rejected")}>
                Reject
              </button>
            )}
            <button className="adm-btn sec sm" disabled={disabled} onClick={() => openEditor(r)}>
              Reply / Moderate
            </button>
            <button className="adm-btn bad sm" disabled={disabled} onClick={() => handleDelete(r)}>
              Delete
            </button>
          </div>
        );
      },
    },
  ];

  return (
    <>
      <PageHeader title="Product Reviews" sub="Moderate customer feedback, publish verified reviews, and post official RICHCO replies." />

      <div className="adm-toolbar" style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 16 }}>
        <input
          className="adm-in"
          style={{ minWidth: 220, flex: "1 1 220px" }}
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search author, title, review text, or reply…"
          aria-label="Search reviews"
        />
        <select
          className="adm-in"
          style={{ width: 200 }}
          value={productId}
          onChange={(e) => setProductId(e.target.value)}
          aria-label="Filter by product"
        >
          <option value="">All products</option>
          {(data?.products ?? []).map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <select
          className="adm-in"
          style={{ width: 160 }}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="Filter by moderation status"
        >
          <option value="">All statuses</option>
          {REVIEW_STATUSES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <select
          className="adm-in"
          style={{ width: 140 }}
          value={rating}
          onChange={(e) => setRating(e.target.value)}
          aria-label="Filter by rating"
        >
          <option value="">All ratings</option>
          {[5, 4, 3, 2, 1].map((r) => (
            <option key={r} value={String(r)}>{r} stars</option>
          ))}
        </select>
      </div>

      {err && <ErrorBox message={err} retry={load} />}
      {loading && !data ? (
        <Loading />
      ) : (
        <>
          <DataTable
            cols={cols}
            rows={data?.items ?? []}
            rowKey={(r) => r.id}
            empty={<Empty title="No matching reviews" body="Customer reviews submitted from the storefront will appear here for moderation." />}
          />
          {data && (
            <Pagination
              page={data.page}
              pageSize={data.pageSize}
              total={data.total}
              onPage={(p) => setPage(p)}
            />
          )}
        </>
      )}

      {editing && (
        <Modal title={`Moderate & Reply — ${editing.productName}`} onClose={() => setEditing(null)} wide>
          <form onSubmit={saveEdit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ padding: "12px 14px", background: "#faf8f4", border: "1px solid var(--line)", display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--muted)" }}>
                <span>Customer: <strong style={{ color: "var(--ink)" }}>{editing.authorName}</strong></span>
                <span>{"★".repeat(editing.rating)}{"☆".repeat(5 - editing.rating)} ({editing.rating}/5)</span>
              </div>
              {editing.title && <div style={{ fontWeight: 600, fontSize: 14 }}>{editing.title}</div>}
              <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, whiteSpace: "pre-line" }}>{editing.body}</p>
              {editing.media.length > 0 && (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
                  {editing.media.map((m) =>
                    m.mediaType === "image" ? (
                      <a key={m.id} href={m.url} target="_blank" rel="noreferrer" style={{ display: "block", width: 72, height: 72, border: "1px solid var(--line)", overflow: "hidden" }}>
                        <img src={m.url} alt="Customer review attachment" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                      </a>
                    ) : (
                      <video key={m.id} src={m.url} controls preload="metadata" style={{ width: 140, height: 78, border: "1px solid var(--line)", background: "#000" }} />
                    ),
                  )}
                </div>
              )}
              <span style={{ fontSize: 11, color: "var(--muted)" }}>Customer-written rating, title, and review text cannot be altered.</span>
            </div>

            <Field label="Moderation status" id="rev-status">
              <select
                id="rev-status"
                className="adm-in"
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as (typeof ADMIN_MODERATION_STATUSES)[number])}
              >
                {ADMIN_MODERATION_STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </Field>

            <Field
              label="Official Admin reply"
              hint="Leave empty to remove an existing reply. Visible publicly only when the review is published."
              id="rev-reply"
            >
              <textarea
                id="rev-reply"
                className="adm-in"
                rows={3}
                maxLength={REVIEW_MAX_REPLY}
                value={editReply}
                onChange={(e) => setEditReply(e.target.value)}
                placeholder="Write a public response from RICHCO Concierge…"
              />
            </Field>

            <div className="adm-actions" style={{ justifyContent: "space-between", marginTop: 6 }}>
              <div>
                {editReply.trim() && (
                  <button
                    type="button"
                    className="adm-btn sec"
                    onClick={() => setEditReply("")}
                    disabled={saving}
                  >
                    Clear reply
                  </button>
                )}
              </div>
              <div className="adm-actions">
                <button type="button" className="adm-btn sec" onClick={() => setEditing(null)} disabled={saving}>
                  Cancel
                </button>
                <button type="submit" className="adm-btn" disabled={saving}>
                  {saving ? "Saving…" : "Save changes"}
                </button>
              </div>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
