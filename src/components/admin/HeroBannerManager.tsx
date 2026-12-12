"use client";
import { useEffect, useState } from "react";
import { imageUrl } from "@/lib/assets";
import { HERO_TITLE_MAX, MAX_HERO_BANNERS, type HeroBanner } from "@/lib/cms/sections";
import { adminApi, errMsg, useApi } from "./api";
import { MediaPicker } from "./MediaPicker";
import { Badge, ErrorBox, Field, Loading, useConfirm, useToast } from "./ui";

/* eslint-disable @typescript-eslint/no-explicit-any */
function extractBanners(sections: any[]): HeroBanner[] {
  const desk = sections.find((s) => s.type === "hero" && s.variant === "desktop");
  const mob = sections.find((s) => s.type === "hero" && s.variant === "mobile");
  if (desk?.banners && Array.isArray(desk.banners) && desk.banners.length > 0) {
    return desk.banners.slice(0, MAX_HERO_BANNERS).map((b: any, i: number) => ({
      media_type: b.media_type === "video" ? "video" : "image",
      ...b,
      id: b.id || `banner-${i + 1}`,
    }));
  }
  if (!desk) return [];
  return [
    {
      id: "banner-1",
      media_type: "image",
      image: desk.image || undefined,
      mobile_image: mob?.image && mob.image !== desk.image ? mob.image : undefined,
      alt: desk.alt ?? "RICHCO banner",
      kicker: desk.kicker ?? "",
      title: desk.title ?? "",
      text: desk.text ?? "",
      buttons: Array.isArray(desk.buttons) && desk.buttons.length ? desk.buttons : [{ label: "Shop now", href: "/shop/all", style: "white" }],
      status: "published",
    },
  ];
}

function MediaEmptyState({ actionLabel, onAction }: { actionLabel: string; onAction: () => void }) {
  return (
    <div style={{ padding: "22px 14px", textAlign: "center", background: "#f5f2ec", border: "1px dashed var(--a-line, #ddd6ca)", borderRadius: 8 }}>
      <div style={{ fontWeight: 700, fontSize: 13, color: "var(--a-ink, #171513)", marginBottom: 4 }}>No Banner Available</div>
      <p className="adm-hint" style={{ margin: "0 0 12px" }}>Currently No Banner Available.</p>
      <button type="button" className="adm-btn gold sm" onClick={onAction}>{actionLabel}</button>
    </div>
  );
}

export function HeroBannerManager({ homeId }: { homeId: string }) {
  const { data, error, loading, reload } = useApi<{ row: any; draft: any }>(`/api/admin/content/pages/${homeId}`);
  const cols = useApi<{ slug: string; name: string; status: string }[]>("/api/admin/content/collections");
  const pages = useApi<{ slug: string; title: string; status: string }[]>("/api/admin/content/pages");

  const [banners, setBanners] = useState<HeroBanner[]>([]);
  const [sel, setSel] = useState(0);
  const [previewMode, setPreviewMode] = useState<"desktop" | "mobile">("desktop");
  const [pickerTarget, setPickerTarget] = useState<{ kind: "desktop" | "mobile" | "video" | "mobile_video"; accept: "image" | "video" } | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const toast = useToast();
  const confirm = useConfirm();

  useEffect(() => {
    if (!data) return;
    const src = data.draft ?? data.row;
    const secs = src.sections ?? data.row.sections ?? [];
    const next = extractBanners(secs);
    setBanners(next);
    setSel((prev) => (next.length ? Math.min(prev, next.length - 1) : 0));
    setDirty(false);
  }, [data]);

  const quickLinks = Array.from(
    new Map(
      [
        { label: "All Footwear", href: "/shop/all" },
        { label: "Men", href: "/shop/men" },
        { label: "Women", href: "/shop/women" },
        { label: "Journal", href: "/journal" },
        ...(cols.data ?? []).filter((c) => c.status === "published").map((c) => ({ label: `Collection: ${c.name}`, href: `/shop/${c.slug}` })),
        ...(pages.data ?? []).filter((p) => p.status === "published" && p.slug !== "home").map((p) => ({ label: `Page: ${p.title}`, href: `/${p.slug}` })),
      ].map((q) => [q.href, q]),
    ).values(),
  );

  const current = banners[sel] ?? banners[0];

  function updateCurrent(patch: Partial<HeroBanner>) {
    setBanners((prev) => prev.map((b, i) => (i === sel ? { ...b, ...patch } : b)));
    setDirty(true);
    setProblem(null);
  }

  function addBanner() {
    if (banners.length >= MAX_HERO_BANNERS) return;
    const next: HeroBanner = {
      id: `banner-${Date.now().toString(36)}-${banners.length + 1}`,
      media_type: "image",
      image: undefined,
      mobile_image: undefined,
      alt: "RICHCO Footwear",
      kicker: "NEW SEASON",
      title: "Crafted.",
      text: "",
      buttons: [{ label: "Shop now", href: "/shop/all", style: "white" }],
      status: "published",
    };
    setBanners((prev) => [...prev, next]);
    setSel(banners.length);
    setDirty(true);
  }

  function move(i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= banners.length) return;
    setBanners((prev) => {
      const copy = [...prev];
      [copy[i], copy[j]] = [copy[j], copy[i]];
      return copy;
    });
    setSel(j);
    setDirty(true);
  }

  async function removeBanner(i: number) {
    if (banners.length <= 1) return toast("At least 1 homepage banner is required.", "bad");
    if (!(await confirm({ title: `Remove Banner #${i + 1}?`, body: "You can discard the draft to undo before publishing.", confirm: "Remove", danger: true }))) return;
    setBanners((prev) => prev.filter((_, idx) => idx !== i));
    setSel((s) => Math.max(0, s >= i ? s - 1 : s));
    setDirty(true);
  }

  async function clearMedia(field: "image" | "mobile_image" | "video_path" | "mobile_video_path", label: string) {
    if (!(await confirm({ title: `Remove ${label}?`, body: "This unselects the media from this banner without deleting the file from your Media Library.", confirm: "Remove", danger: true }))) return;
    updateCurrent({ [field]: undefined });
  }

  function sanitizedBanners(): HeroBanner[] {
    return banners.map((b) => ({
      id: b.id,
      media_type: b.media_type === "video" ? "video" : "image",
      image: b.image || undefined,
      mobile_image: b.mobile_image || undefined,
      video_path: b.video_path || undefined,
      mobile_video_path: b.mobile_video_path || undefined,
      alt: b.alt,
      kicker: b.kicker,
      title: b.title,
      text: b.text || undefined,
      buttons: b.buttons,
      status: b.status,
    }));
  }

  function buildSections(baseSections: any[]) {
    const secs: any[] = JSON.parse(JSON.stringify(baseSections));
    const cleanBanners = sanitizedBanners();
    const primaryImgBanner = cleanBanners.find((b) => b.status === "published" && b.image)
      ?? cleanBanners.find((b) => b.image);
    const primary = cleanBanners.find((b) => b.status === "published") ?? cleanBanners[0];
    return secs.map((s) => {
      if (s.type !== "hero") return s;
      if (s.variant === "desktop") {
        return {
          ...s,
          image: primaryImgBanner?.image || undefined,
          alt: primary.alt,
          kicker: primary.kicker,
          title: primary.title,
          text: primary.text || undefined,
          buttons: primary.buttons,
          banners: cleanBanners,
        };
      }
      return {
        ...s,
        image: primaryImgBanner ? (primaryImgBanner.mobile_image || primaryImgBanner.image) : undefined,
        alt: primary.alt,
        kicker: primary.kicker,
        title: primary.title,
        buttons: primary.buttons,
        banners: cleanBanners,
      };
    });
  }

  async function saveDraft(skipReload = false): Promise<boolean> {
    if (banners.length > MAX_HERO_BANNERS) { setProblem(`Maximum of ${MAX_HERO_BANNERS} banners allowed.`); return false; }
    for (let i = 0; i < banners.length; i++) {
      const b = banners[i];
      const t = b.title.trim();
      if (!t || t.length > HERO_TITLE_MAX) {
        setProblem(`Banner #${i + 1} title must be 1–${HERO_TITLE_MAX} characters.`);
        setSel(i);
        return false;
      }
    }
    setBusy(true); setProblem(null);
    const cur = await adminApi(`/api/admin/content/pages/${homeId}`);
    const src = cur.data?.draft ?? cur.data?.row ?? data!.draft ?? data!.row;
    const baseSections = src.sections ?? cur.data?.row?.sections ?? data!.row.sections ?? [];
    const r = await adminApi(`/api/admin/content/pages/${homeId}`, {
      method: "PUT",
      json: {
        version: cur.data?.row?.version ?? data!.row.version,
        draft: {
          title: src.title ?? data!.row.title,
          seo_title: src.seo_title ?? data!.row.seo_title ?? null,
          seo_description: src.seo_description ?? data!.row.seo_description ?? null,
          sections: buildSections(baseSections),
        },
      },
    });
    setBusy(false);
    if (!r.ok) { setProblem(errMsg(r)); return false; }
    toast("Banner draft saved");
    setDirty(false);
    if (!skipReload) reload();
    return true;
  }

  async function publish() {
    if (dirty && !(await saveDraft(true))) return;
    setBusy(true);
    const cur = await adminApi(`/api/admin/content/pages/${homeId}`);
    const r = await adminApi(`/api/admin/content/pages/${homeId}/publish`, { json: { version: cur.data.row.version } });
    setBusy(false);
    if (!r.ok) return setProblem(errMsg(r));
    toast("Homepage banners published");
    reload();
  }

  if (loading) return <Loading />;
  if (error || !data) return <ErrorBox message={error ?? "Could not load homepage banners"} retry={reload} />;

  const hasDraft = !!data.draft;
  const primaryBtn = current?.buttons[0] ?? { label: "Shop now", href: "/shop/all", style: "white" as const };
  const previewVideo = previewMode === "mobile" ? (current?.mobile_video_path || current?.video_path) : current?.video_path;
  const previewImage = previewMode === "mobile" ? (current?.mobile_image || current?.image) : current?.image;
  const hasPreviewMedia = current?.media_type === "video" ? !!previewVideo : !!previewImage;

  return (
    <>
      <div className="adm-card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
          <div>
            <h2 style={{ marginBottom: 2 }}>Homepage banners ({banners.length} / {MAX_HERO_BANNERS})</h2>
            <p className="adm-hint" style={{ margin: 0 }}>
              Upload images or videos (MP4/WebM), reorder, and preview up to {MAX_HERO_BANNERS} storefront hero banners. Images rotate every 4 seconds; videos advance on completion (max 12 seconds).
            </p>
          </div>
          <div className="adm-actions">
            {dirty && <Badge value="draft" label="unsaved edits" />}
            {hasDraft && !dirty && <Badge value="draft" label="unpublished draft" />}
            <a className="adm-btn sec" target="_blank" rel="noreferrer" href="/api/preview?path=/">Preview on Storefront ↗</a>
            <button className="adm-btn" disabled={busy || !dirty} onClick={() => void saveDraft()}>{busy ? "Saving…" : "Save draft"}</button>
            <button className="adm-btn gold" disabled={busy || (!dirty && !hasDraft)} onClick={publish}>Publish changes</button>
          </div>
        </div>
      </div>

      {problem && <div className="adm-box bad" role="alert">{problem}</div>}

      <div className="adm-banner-grid">
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <b style={{ fontSize: 13 }}>Banner slots ({banners.length}/{MAX_HERO_BANNERS})</b>
            <button className="adm-btn gold sm" disabled={banners.length >= MAX_HERO_BANNERS} onClick={addBanner}>+ Add banner</button>
          </div>
          {banners.length >= MAX_HERO_BANNERS && (
            <div className="adm-box info" style={{ padding: "8px 10px", fontSize: 12 }}>
              Maximum of {MAX_HERO_BANNERS} homepage banners reached. Remove or replace an existing banner to add another.
            </div>
          )}
          {banners.map((b, i) => {
            const hasImage = !!b.image;
            const hasVideo = !!b.video_path;
            const slotHasMedia = hasImage || hasVideo;
            return (
              <div key={b.id || i} className={`adm-banner-slot ${i === sel ? "on" : ""}`}>
                <button type="button" onClick={() => setSel(i)} style={{ display: "flex", gap: 10, alignItems: "center", flex: 1, minWidth: 0, background: "none", border: 0, padding: 0, textAlign: "left", cursor: "pointer", font: "inherit", color: "inherit" }}>
                  {b.media_type === "video" && hasVideo ? (
                    <video className="adm-thumb" src={imageUrl(b.video_path!)} muted playsInline preload="metadata" style={{ objectFit: "cover", background: "#171513" }} />
                  ) : hasImage ? (
                    <img className="adm-thumb" src={imageUrl(b.image!)} alt={b.alt || b.title} />
                  ) : hasVideo ? (
                    <video className="adm-thumb" src={imageUrl(b.video_path!)} muted playsInline preload="metadata" style={{ objectFit: "cover", background: "#171513" }} />
                  ) : (
                    <div className="adm-thumb" style={{ display: "flex", alignItems: "center", justifyContent: "center", background: "#f0ebe2", color: "var(--a-muted, #6f675c)", fontSize: 10, fontWeight: 600, textAlign: "center", lineHeight: 1.1, padding: 4 }}>
                      No media
                    </div>
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      #{i + 1} · {b.title || "Untitled"}
                    </div>
                    <div style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 4, flexWrap: "wrap" }}>
                      <Badge value={b.status === "published" ? "published" : "draft"} label={b.status === "published" ? "Published" : "Hidden"} />
                      {(hasImage || b.media_type === "image") && <Badge value="gold" label="Image" />}
                      {(hasVideo || b.media_type === "video") && <Badge value="info" label="Video" />}
                      {!slotHasMedia && <Badge value="draft" label="No media" />}
                    </div>
                  </div>
                </button>
                <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  <button className="adm-btn ghost sm" aria-label={`Move banner ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                  <button className="adm-btn ghost sm" aria-label={`Move banner ${i + 1} down`} disabled={i === banners.length - 1} onClick={() => move(i, 1)}>↓</button>
                </div>
              </div>
            );
          })}
        </div>

        {current && (
          <div className="adm-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 14, paddingBottom: 10, borderBottom: "1px solid var(--a-line)" }}>
              <div>
                <span className="adm-hint">Editing Banner #{sel + 1}</span>
                <h2 style={{ margin: 0 }}>{current.title || "Untitled banner"}</h2>
              </div>
              <div className="adm-actions">
                <select aria-label="Banner media type" value={current.media_type ?? "image"} onChange={(e) => updateCurrent({ media_type: e.target.value as "image" | "video" })} style={{ width: "auto" }}>
                  <option value="image">Image banner</option>
                  <option value="video">Video banner</option>
                </select>
                <select aria-label="Banner visibility" value={current.status} onChange={(e) => updateCurrent({ status: e.target.value as "published" | "hidden" })} style={{ width: "auto" }}>
                  <option value="published">Published</option>
                  <option value="hidden">Hidden</option>
                </select>
                <button className="adm-btn ghost sm" style={{ color: "var(--a-bad)" }} disabled={banners.length <= 1} onClick={() => removeBanner(sel)}>Remove</button>
              </div>
            </div>

            {current.media_type === "video" ? (
              <div className="adm-grid2" style={{ marginBottom: 14 }}>
                <div className="adm-li">
                  <div className="adm-lbl" style={{ marginBottom: 6 }}>Desktop video (MP4 / WebM)</div>
                  {current.video_path ? (
                    <>
                      <video src={imageUrl(current.video_path)} controls muted playsInline style={{ width: "100%", maxHeight: 160, borderRadius: 6, background: "#171513", marginBottom: 8 }} />
                      <div className="adm-actions">
                        <button type="button" className="adm-btn sec sm" onClick={() => setPickerTarget({ kind: "video", accept: "video" })}>Replace video</button>
                        <button type="button" className="adm-btn ghost sm" style={{ color: "var(--a-bad)" }} onClick={() => clearMedia("video_path", "desktop video")}>Delete</button>
                      </div>
                    </>
                  ) : (
                    <MediaEmptyState actionLabel="+ Choose or upload video" onAction={() => setPickerTarget({ kind: "video", accept: "video" })} />
                  )}
                </div>
                <div className="adm-li">
                  <div className="adm-lbl" style={{ marginBottom: 6 }}>Mobile video</div>
                  {current.mobile_video_path ? (
                    <>
                      <video src={imageUrl(current.mobile_video_path)} controls muted playsInline style={{ width: "100%", maxHeight: 160, borderRadius: 6, background: "#171513", marginBottom: 8 }} />
                      <div className="adm-actions">
                        <button type="button" className="adm-btn sec sm" onClick={() => setPickerTarget({ kind: "mobile_video", accept: "video" })}>Replace</button>
                        <button type="button" className="adm-btn ghost sm" style={{ color: "var(--a-bad)" }} onClick={() => clearMedia("mobile_video_path", "mobile video")}>Delete</button>
                      </div>
                    </>
                  ) : (
                    <MediaEmptyState actionLabel="Choose mobile video" onAction={() => setPickerTarget({ kind: "mobile_video", accept: "video" })} />
                  )}
                </div>
              </div>
            ) : (
              <div className="adm-grid2" style={{ marginBottom: 14 }}>
                <div className="adm-li">
                  <div className="adm-lbl" style={{ marginBottom: 6 }}>Desktop image</div>
                  {current.image ? (
                    <>
                      <img className="adm-thumb-lg" style={{ maxHeight: 150, marginBottom: 8 }} src={imageUrl(current.image)} alt={current.alt || "Desktop banner"} />
                      <div className="adm-actions">
                        <button type="button" className="adm-btn sec sm" onClick={() => setPickerTarget({ kind: "desktop", accept: "image" })}>Replace desktop image</button>
                        <button type="button" className="adm-btn ghost sm" style={{ color: "var(--a-bad)" }} onClick={() => clearMedia("image", "desktop image")}>Delete</button>
                      </div>
                    </>
                  ) : (
                    <MediaEmptyState actionLabel="+ Choose or upload image" onAction={() => setPickerTarget({ kind: "desktop", accept: "image" })} />
                  )}
                </div>
                <div className="adm-li">
                  <div className="adm-lbl" style={{ marginBottom: 6 }}>Mobile image</div>
                  {current.mobile_image ? (
                    <>
                      <img className="adm-thumb-lg" style={{ maxHeight: 150, marginBottom: 8 }} src={imageUrl(current.mobile_image)} alt="Mobile banner" />
                      <div className="adm-actions">
                        <button type="button" className="adm-btn sec sm" onClick={() => setPickerTarget({ kind: "mobile", accept: "image" })}>Replace</button>
                        <button type="button" className="adm-btn ghost sm" style={{ color: "var(--a-bad)" }} onClick={() => clearMedia("mobile_image", "mobile image")}>Delete</button>
                      </div>
                    </>
                  ) : (
                    <MediaEmptyState actionLabel="Choose mobile image" onAction={() => setPickerTarget({ kind: "mobile", accept: "image" })} />
                  )}
                </div>
              </div>
            )}

            <div className="adm-grid2">
              <Field label="Banner title *" id="bt" hint={`${current.title.length}/${HERO_TITLE_MAX} characters`}>
                <input id="bt" type="text" maxLength={HERO_TITLE_MAX} value={current.title} onChange={(e) => updateCurrent({ title: e.target.value })} />
              </Field>
              <Field label="Eyebrow / kicker" id="bk">
                <input id="bk" type="text" maxLength={80} value={current.kicker} onChange={(e) => updateCurrent({ kicker: e.target.value })} />
              </Field>
            </div>

            <Field label="Supporting text" id="btxt">
              <textarea id="btxt" style={{ minHeight: 60 }} maxLength={400} value={current.text ?? ""} onChange={(e) => updateCurrent({ text: e.target.value })} />
            </Field>

            <div className="adm-grid3">
              <Field label="Button label" id="bbl">
                <input id="bbl" type="text" maxLength={80} value={primaryBtn.label}
                  onChange={(e) => updateCurrent({ buttons: [{ ...primaryBtn, label: e.target.value }, ...current.buttons.slice(1)] })} />
              </Field>
              <Field label="Destination" id="bbp">
                <select id="bbp" value={quickLinks.some((q) => q.href === primaryBtn.href) ? primaryBtn.href : ""}
                  onChange={(e) => { if (e.target.value) updateCurrent({ buttons: [{ ...primaryBtn, href: e.target.value }, ...current.buttons.slice(1)] }); }}>
                  <option value="">Custom link…</option>
                  {quickLinks.map((q) => <option key={q.href} value={q.href}>{q.label}</option>)}
                </select>
              </Field>
              <Field label="Link path" id="bbh">
                <input id="bbh" type="text" value={primaryBtn.href}
                  onChange={(e) => updateCurrent({ buttons: [{ ...primaryBtn, href: e.target.value }, ...current.buttons.slice(1)] })} />
              </Field>
            </div>

            <Field label="Media description (alt text)" id="ba">
              <input id="ba" type="text" maxLength={200} value={current.alt} onChange={(e) => updateCurrent({ alt: e.target.value })} />
            </Field>

            <div style={{ marginTop: 18, paddingTop: 14, borderTop: "1px solid var(--a-line)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                <b style={{ fontSize: 13 }}>Storefront preview</b>
                <div style={{ display: "flex", gap: 6 }}>
                  <button className={`adm-btn sm ${previewMode === "desktop" ? "" : "sec"}`} onClick={() => setPreviewMode("desktop")}>Desktop</button>
                  <button className={`adm-btn sm ${previewMode === "mobile" ? "" : "sec"}`} onClick={() => setPreviewMode("mobile")}>Mobile</button>
                </div>
              </div>
              <div style={{ position: "relative", borderRadius: 8, overflow: "hidden", maxWidth: previewMode === "mobile" ? 340 : "100%", margin: previewMode === "mobile" ? "0 auto" : undefined, aspectRatio: previewMode === "mobile" ? "3/4" : "16/6", background: "#171513", color: "#fff" }}>
                {hasPreviewMedia ? (
                  current.media_type === "video" && previewVideo ? (
                    <video src={imageUrl(previewVideo)} autoPlay muted playsInline loop
                      style={{ width: "100%", height: "100%", objectFit: "cover", opacity: 0.78 }} />
                  ) : previewImage ? (
                    <img src={imageUrl(previewImage)} alt={current.alt} style={{ width: "100%", height: "100%", objectFit: "cover", opacity: 0.78 }} />
                  ) : null
                ) : (
                  <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: 20 }}>
                    <div style={{ fontFamily: "var(--a-serif)", fontSize: 22, marginBottom: 4 }}>No Banner Available</div>
                    <div style={{ fontSize: 12, color: "#cfc8bd" }}>Currently No Banner Available.</div>
                  </div>
                )}
                {hasPreviewMedia && (
                  <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", justifyContent: "flex-end", padding: 20, background: "linear-gradient(transparent 35%, rgba(0,0,0,.65))" }}>
                    {current.kicker && <div style={{ fontSize: 11, letterSpacing: ".14em", textTransform: "uppercase", color: "#e6d7bb" }}>{current.kicker}</div>}
                    <div style={{ fontFamily: "var(--a-serif)", fontSize: previewMode === "mobile" ? 26 : 34, lineHeight: 1.1, margin: "4px 0 8px" }}>{current.title || "Banner title"}</div>
                    {primaryBtn.label && <span style={{ alignSelf: "flex-start", background: "#fff", color: "#171513", padding: "6px 14px", fontSize: 12, fontWeight: 700, borderRadius: 4 }}>{primaryBtn.label}</span>}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {pickerTarget && (
        <MediaPicker
          bucket="site-media"
          accept={pickerTarget.accept}
          onClose={() => setPickerTarget(null)}
          onPick={(m) => {
            const ref = `site-media/${m.path}`;
            if (pickerTarget.kind === "desktop") updateCurrent({ image: ref, alt: current?.alt || m.alt || current?.title || "RICHCO banner" });
            else if (pickerTarget.kind === "mobile") updateCurrent({ mobile_image: ref });
            else if (pickerTarget.kind === "video") updateCurrent({ video_path: ref });
            else updateCurrent({ mobile_video_path: ref });
            setPickerTarget(null);
          }}
        />
      )}
    </>
  );
}
