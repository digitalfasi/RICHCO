"use client";
import { useCallback, useEffect, useState } from "react";
import {
  DEFAULT_SIZE_GUIDE_TEMPLATE,
  SIZE_GUIDE_MAX_COLS,
  SIZE_GUIDE_MAX_ROWS,
  SIZE_GUIDE_MIN_COLS,
  cloneSizeGuideConfig,
  type CopyableSizeGuideItem,
  type ProductSizeGuide,
} from "@/lib/size-guides";
import { adminApi, errMsg } from "./api";
import { ErrorBox, Field, Loading, useConfirm, useRole, useToast } from "./ui";

type GuideDraft = Omit<ProductSizeGuide, "productId" | "updatedAt">;

const EMPTY_DRAFT: GuideDraft = {
  isEnabled: false,
  title: "Measure, compare, choose.",
  description: "",
  sizeSystem: "UK",
  measurementUnit: "cm",
  columns: ["UK Size", "Suggested Foot Length"],
  rows: [["6", "24.2–24.8 cm"]],
  fitRecommendation: "",
  instructions: "",
};

function toDraft(g: ProductSizeGuide | null): GuideDraft {
  if (!g) return cloneSizeGuideConfig(EMPTY_DRAFT);
  return {
    isEnabled: g.isEnabled,
    title: g.title,
    description: g.description ?? "",
    sizeSystem: g.sizeSystem,
    measurementUnit: g.measurementUnit,
    columns: [...g.columns],
    rows: g.rows.map((r) => [...r]),
    fitRecommendation: g.fitRecommendation ?? "",
    instructions: g.instructions ?? "",
  };
}

export function ProductSizeGuideTab({ productId, productName }: { productId: string; productName: string }) {
  const role = useRole();
  const toast = useToast();
  const confirm = useConfirm();
  const isAdmin = role === "admin";

  const [draft, setDraft] = useState<GuideDraft>(() => cloneSizeGuideConfig(EMPTY_DRAFT));
  const [hasSaved, setHasSaved] = useState(false);
  const [copyables, setCopyables] = useState<CopyableSizeGuideItem[]>([]);
  const [copyFromId, setCopyFromId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    const [gRes, cRes] = await Promise.all([
      adminApi<{ guide: ProductSizeGuide | null }>(`/api/admin/products/${productId}/size-guide`),
      adminApi<{ items: CopyableSizeGuideItem[] }>(`/api/admin/size-guides?excludeProductId=${encodeURIComponent(productId)}`),
    ]);
    if (!gRes.ok) {
      setErr(errMsg(gRes));
      setLoading(false);
      return;
    }
    setHasSaved(Boolean(gRes.data.guide));
    setDraft(toDraft(gRes.data.guide));
    setCopyables(cRes.ok ? cRes.data.items : []);
    setDirty(false);
    setLoading(false);
  }, [productId]);

  useEffect(() => {
    void load();
  }, [load]);

  const patch = <K extends keyof GuideDraft>(k: K, v: GuideDraft[K]) => {
    setDraft((prev) => ({ ...prev, [k]: v }));
    setDirty(true);
    setErr(null);
  };

  const addColumn = () => {
    if (draft.columns.length >= SIZE_GUIDE_MAX_COLS) return;
    setDraft((prev) => ({
      ...prev,
      columns: [...prev.columns, `Column ${prev.columns.length + 1}`],
      rows: prev.rows.map((r) => [...r, ""]),
    }));
    setDirty(true);
  };

  const removeColumn = (colIdx: number) => {
    if (draft.columns.length <= SIZE_GUIDE_MIN_COLS) return;
    setDraft((prev) => ({
      ...prev,
      columns: prev.columns.filter((_, i) => i !== colIdx),
      rows: prev.rows.map((r) => r.filter((_, i) => i !== colIdx)),
    }));
    setDirty(true);
  };

  const updateColumn = (colIdx: number, value: string) => {
    setDraft((prev) => ({
      ...prev,
      columns: prev.columns.map((c, i) => (i === colIdx ? value : c)),
    }));
    setDirty(true);
  };

  const addRow = () => {
    if (draft.rows.length >= SIZE_GUIDE_MAX_ROWS) return;
    setDraft((prev) => ({
      ...prev,
      rows: [...prev.rows, prev.columns.map(() => "")],
    }));
    setDirty(true);
  };

  const removeRow = (rowIdx: number) => {
    setDraft((prev) => ({
      ...prev,
      rows: prev.rows.filter((_, i) => i !== rowIdx),
    }));
    setDirty(true);
  };

  const moveRow = (rowIdx: number, dir: -1 | 1) => {
    const nextIdx = rowIdx + dir;
    if (nextIdx < 0 || nextIdx >= draft.rows.length) return;
    setDraft((prev) => {
      const next = [...prev.rows];
      const [moved] = next.splice(rowIdx, 1);
      next.splice(nextIdx, 0, moved);
      return { ...prev, rows: next };
    });
    setDirty(true);
  };

  const updateCell = (rowIdx: number, colIdx: number, value: string) => {
    setDraft((prev) => ({
      ...prev,
      rows: prev.rows.map((r, ri) => (ri === rowIdx ? r.map((cell, ci) => (ci === colIdx ? value : cell)) : r)),
    }));
    setDirty(true);
  };

  const handleCopy = () => {
    const src = copyables.find((c) => c.productId === copyFromId);
    if (!src) return;
    setDraft(cloneSizeGuideConfig(src.guide));
    setDirty(true);
    toast(`Copied "${src.productName}" size guide into editor. Click Save Size Guide to apply independently.`);
  };

  const handleLoadStarter = () => {
    setDraft(cloneSizeGuideConfig(DEFAULT_SIZE_GUIDE_TEMPLATE));
    setDirty(true);
  };

  const handleSave = async () => {
    if (!isAdmin || saving) return;
    setSaving(true);
    setErr(null);
    const res = await adminApi<{ guide: ProductSizeGuide }>(`/api/admin/products/${productId}/size-guide`, {
      method: "PUT",
      json: {
        isEnabled: draft.isEnabled,
        title: draft.title,
        description: draft.description || null,
        sizeSystem: draft.sizeSystem,
        measurementUnit: draft.measurementUnit,
        columns: draft.columns,
        rows: draft.rows,
        fitRecommendation: draft.fitRecommendation || null,
        instructions: draft.instructions || null,
      },
    });
    setSaving(false);
    if (!res.ok) {
      setErr(errMsg(res));
      return;
    }
    setHasSaved(true);
    setDraft(toDraft(res.data.guide));
    setDirty(false);
    toast("Product size guide saved and storefront cache updated.");
  };

  const handleDelete = async () => {
    if (!isAdmin || !hasSaved || saving) return;
    const ok = await confirm({
      title: "Remove product size guide?",
      body: `This removes the custom size guide from ${productName || "this product"} and hides the Size guide button on the storefront.`,
      confirm: "Remove guide",
      danger: true,
    });
    if (!ok) return;
    setSaving(true);
    const res = await adminApi(`/api/admin/products/${productId}/size-guide`, { method: "DELETE" });
    setSaving(false);
    if (!res.ok) {
      setErr(errMsg(res));
      return;
    }
    setHasSaved(false);
    setDraft(cloneSizeGuideConfig(EMPTY_DRAFT));
    setDirty(false);
    toast("Size guide removed.");
  };

  if (loading) return <div className="adm-card"><Loading /></div>;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="adm-card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
          <div>
            <h3 style={{ margin: "0 0 4px", fontSize: 16 }}>Product-specific Size Guide</h3>
            <p className="adm-hint" style={{ margin: 0 }}>
              Independent from other products and from Sizes &amp; stock SKUs. Changes here affect only {productName || "this product"}.
            </p>
          </div>
          {isAdmin && (
            <div className="adm-actions">
              {hasSaved && (
                <button type="button" className="adm-btn bad sm" onClick={handleDelete} disabled={saving}>
                  Remove guide
                </button>
              )}
              <button type="button" className="adm-btn" onClick={handleSave} disabled={saving}>
                {saving ? "Saving…" : "Save Size Guide"}
              </button>
            </div>
          )}
        </div>

        {!isAdmin && (
          <div className="adm-box" style={{ marginBottom: 12 }}>
            Only Administrators can edit or publish product size guides.
          </div>
        )}
        {err && <ErrorBox message={err} />}
        {dirty && (
          <div className="adm-box" style={{ marginBottom: 12 }}>
            You have unsaved Size Guide changes. Click <strong>Save Size Guide</strong> to publish them to the storefront.
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", padding: "10px 12px", background: "#faf8f4", border: "1px solid var(--a-line)", marginBottom: 14 }}>
          <label className="adm-chk" style={{ fontWeight: 600 }}>
            <input
              type="checkbox"
              checked={draft.isEnabled}
              disabled={!isAdmin}
              onChange={(e) => patch("isEnabled", e.target.checked)}
            />
            Enable Size Guide on storefront for this product
          </label>

          {isAdmin && (
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              {copyables.length > 0 && (
                <>
                  <select
                    className="adm-in"
                    style={{ width: 210 }}
                    value={copyFromId}
                    onChange={(e) => setCopyFromId(e.target.value)}
                    aria-label="Copy size guide from another product"
                  >
                    <option value="">Copy from another product…</option>
                    {copyables.map((c) => (
                      <option key={c.productId} value={c.productId}>
                        {c.productName} ({c.sizeSystem} · {c.rowCount} rows)
                      </option>
                    ))}
                  </select>
                  <button type="button" className="adm-btn sec sm" disabled={!copyFromId} onClick={handleCopy}>
                    Copy into editor
                  </button>
                </>
              )}
              <button type="button" className="adm-btn sec sm" onClick={handleLoadStarter}>
                Load UK starter
              </button>
            </div>
          )}
        </div>

        <div className="adm-grid3">
          <Field label="Size Guide title *" id="sg-title">
            <input
              id="sg-title"
              type="text"
              value={draft.title}
              disabled={!isAdmin}
              onChange={(e) => patch("title", e.target.value)}
              placeholder="Measure, compare, choose."
            />
          </Field>
          <Field label="Size system *" id="sg-sys" hint="e.g. UK, US, EU, or custom">
            <div style={{ display: "flex", gap: 6 }}>
              <input
                id="sg-sys"
                type="text"
                maxLength={32}
                value={draft.sizeSystem}
                disabled={!isAdmin}
                onChange={(e) => patch("sizeSystem", e.target.value)}
              />
              {isAdmin && (["UK", "US", "EU"] as const).map((sys) => (
                <button
                  key={sys}
                  type="button"
                  className={`adm-btn sm ${draft.sizeSystem === sys ? "" : "sec"}`}
                  onClick={() => patch("sizeSystem", sys)}
                >
                  {sys}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Measurement unit *" id="sg-unit" hint="e.g. cm, inches, or custom">
            <div style={{ display: "flex", gap: 6 }}>
              <input
                id="sg-unit"
                type="text"
                maxLength={24}
                value={draft.measurementUnit}
                disabled={!isAdmin}
                onChange={(e) => patch("measurementUnit", e.target.value)}
              />
              {isAdmin && (["cm", "inches"] as const).map((unit) => (
                <button
                  key={unit}
                  type="button"
                  className={`adm-btn sm ${draft.measurementUnit === unit ? "" : "sec"}`}
                  onClick={() => patch("measurementUnit", unit)}
                >
                  {unit}
                </button>
              ))}
            </div>
          </Field>
        </div>

        <Field label="Short description" id="sg-desc">
          <textarea
            id="sg-desc"
            rows={2}
            value={draft.description ?? ""}
            disabled={!isAdmin}
            onChange={(e) => patch("description", e.target.value)}
            placeholder="Brief guidance shown above the measurement table."
          />
        </Field>

        <div className="adm-grid2">
          <Field label="Fit recommendation (optional)" id="sg-fit">
            <textarea
              id="sg-fit"
              rows={2}
              value={draft.fitRecommendation ?? ""}
              disabled={!isAdmin}
              onChange={(e) => patch("fitRecommendation", e.target.value)}
              placeholder="e.g. True to size. Wide feet may prefer half a size up."
            />
          </Field>
          <Field label="Additional measurement instructions (optional)" id="sg-inst">
            <textarea
              id="sg-inst"
              rows={2}
              value={draft.instructions ?? ""}
              disabled={!isAdmin}
              onChange={(e) => patch("instructions", e.target.value)}
              placeholder="How to measure foot length accurately at home."
            />
          </Field>
        </div>
      </div>

      <div className="adm-card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
          <div>
            <h3 style={{ margin: "0 0 2px", fontSize: 15 }}>Size table ({draft.rows.length} rows × {draft.columns.length} columns)</h3>
            <p className="adm-hint" style={{ margin: 0 }}>Edit column headings, size values, measurement ranges, and row order.</p>
          </div>
          {isAdmin && (
            <div className="adm-actions">
              <button
                type="button"
                className="adm-btn sec sm"
                disabled={draft.columns.length >= SIZE_GUIDE_MAX_COLS}
                onClick={addColumn}
              >
                + Add column
              </button>
              <button
                type="button"
                className="adm-btn sm"
                disabled={draft.rows.length >= SIZE_GUIDE_MAX_ROWS}
                onClick={addRow}
              >
                + Add row
              </button>
            </div>
          )}
        </div>

        <div className="adm-tw">
          <table className="adm-t">
            <thead>
              <tr>
                {draft.columns.map((col, ci) => (
                  <th key={ci} style={{ minWidth: 150 }}>
                    <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                      <input
                        type="text"
                        className="adm-in"
                        value={col}
                        disabled={!isAdmin}
                        aria-label={`Column ${ci + 1} heading`}
                        onChange={(e) => updateColumn(ci, e.target.value)}
                      />
                      {isAdmin && draft.columns.length > SIZE_GUIDE_MIN_COLS && (
                        <button
                          type="button"
                          className="adm-btn bad sm"
                          title="Remove column"
                          aria-label={`Remove column ${col}`}
                          onClick={() => removeColumn(ci)}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  </th>
                ))}
                {isAdmin && <th style={{ width: 120 }}>Row order</th>}
              </tr>
            </thead>
            <tbody>
              {draft.rows.length === 0 ? (
                <tr>
                  <td colSpan={draft.columns.length + (isAdmin ? 1 : 0)} style={{ textAlign: "center", color: "var(--a-muted)", padding: 18 }}>
                    No size rows yet. Click &ldquo;+ Add row&rdquo; to add sizes.
                  </td>
                </tr>
              ) : (
                draft.rows.map((row, ri) => (
                  <tr key={ri}>
                    {draft.columns.map((_, ci) => (
                      <td key={ci}>
                        <input
                          type="text"
                          className="adm-in"
                          value={row[ci] ?? ""}
                          disabled={!isAdmin}
                          placeholder={ci === 0 ? "e.g. 8" : "e.g. 25.6–26.2 cm"}
                          aria-label={`Row ${ri + 1} column ${ci + 1}`}
                          onChange={(e) => updateCell(ri, ci, e.target.value)}
                        />
                      </td>
                    ))}
                    {isAdmin && (
                      <td>
                        <div className="adm-actions" style={{ gap: 4 }}>
                          <button type="button" className="adm-btn sec sm" disabled={ri === 0} onClick={() => moveRow(ri, -1)} aria-label="Move row up">↑</button>
                          <button type="button" className="adm-btn sec sm" disabled={ri === draft.rows.length - 1} onClick={() => moveRow(ri, 1)} aria-label="Move row down">↓</button>
                          <button type="button" className="adm-btn bad sm" onClick={() => removeRow(ri)} aria-label="Remove row">×</button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="adm-card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <h3 style={{ margin: 0, fontSize: 15 }}>Storefront preview</h3>
          <span className="adm-hint">{draft.isEnabled ? "Visible on product page" : "Disabled (hidden on product page)"}</span>
        </div>
        <div style={{ padding: 16, border: "1px solid var(--a-line)", background: "#faf9f7" }}>
          <div style={{ fontSize: 10, letterSpacing: ".14em", textTransform: "uppercase", color: "var(--a-muted)" }}>
            {draft.sizeSystem} SIZES · {draft.measurementUnit}
          </div>
          <div style={{ fontFamily: "var(--a-serif)", fontSize: 22, margin: "4px 0 6px" }}>{draft.title || "Size Guide"}</div>
          {draft.description && <p style={{ margin: "0 0 12px", fontSize: 13, color: "var(--a-muted)" }}>{draft.description}</p>}
          {draft.rows.length > 0 && (
            <div style={{ overflowX: "auto" }}>
              <table className="adm-t" style={{ background: "#fff" }}>
                <thead>
                  <tr>{draft.columns.map((c, i) => <th key={i}>{c}</th>)}</tr>
                </thead>
                <tbody>
                  {draft.rows.map((r, ri) => (
                    <tr key={ri}>{draft.columns.map((_, ci) => <td key={ci}>{r[ci] || "—"}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {draft.fitRecommendation && (
            <p style={{ margin: "12px 0 0", fontSize: 13 }}><strong>Fit note:</strong> {draft.fitRecommendation}</p>
          )}
          {draft.instructions && (
            <p style={{ margin: "6px 0 0", fontSize: 12, color: "var(--a-muted)" }}>{draft.instructions}</p>
          )}
        </div>
      </div>
    </div>
  );
}
