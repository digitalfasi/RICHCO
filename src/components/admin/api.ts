"use client";
import { useCallback, useEffect, useState } from "react";

export interface ApiResult<T = any> { ok: boolean; status: number; data: T } // eslint-disable-line @typescript-eslint/no-explicit-any

export async function adminApi<T = any>(path: string, init: { method?: string; json?: unknown; form?: FormData } = {}): Promise<ApiResult<T>> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const res = await fetch(path, {
    method: init.method ?? (init.json !== undefined || init.form ? "POST" : "GET"),
    headers: init.json !== undefined ? { "content-type": "application/json" } : undefined,
    body: init.form ?? (init.json !== undefined ? JSON.stringify(init.json) : undefined),
    credentials: "same-origin", cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

const MESSAGES: Record<string, string> = {
  unauthenticated: "Your session has expired. Please sign in again.", forbidden: "You don’t have permission to do that.",
  stale_version: "Someone else changed this item. Reload to see the latest version, then re-apply your edit.",
  duplicate: "That value already exists (slug or SKU must be unique).", not_found: "That item no longer exists.",
  unpublish_first: "Unpublish or archive it before deleting.", collection_in_use: "This collection still contains products.",
  only_drafts_can_be_deleted_archive_instead: "Only drafts can be deleted. Archive published products instead.",
  cannot_change_own_role: "You can’t change your own role.", last_admin: "At least one admin must remain.",
  unsupported_image_type: "Only JPEG, PNG or WebP images are allowed.", file_too_large_or_empty: "That file is empty or too large.",
  constraint_violation: "Some values are not allowed. Please check the form.", internal_error: "Server error. Please try again.",
  no_draft: "There is no saved draft to publish.", reference_violation: "That item is referenced by other data.",
};
export function errMsg(r: ApiResult): string {
  const d = r.data ?? {};
  if (d.issues?.length) return d.issues.map((i: { path: string; message: string }) => `${i.path ? i.path + ": " : ""}${i.message}`).join(" · ");
  const e: string = d.error ?? "";
  if (e.startsWith("publish_requirements")) return "Can’t publish yet — " + e.replace("publish_requirements: ", "").replace("missing", "still missing") + ".";
  if (e.startsWith("media_in_use")) return "This file is still used by content and can’t be deleted.";
  if (e.startsWith("invalid_setting")) return e.replace("invalid_setting: ", "Invalid value: ");
  return MESSAGES[e] ?? (r.status === 0 ? "Network error." : `Request failed (${r.status}).`);
}

/** GET helper with loading/error state and manual reload. Pass null to skip. */
export function useApi<T = any>(path: string | null) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const [state, setState] = useState<{ data: T | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: !!path });
  const load = useCallback(async () => {
    if (!path) return;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const r = await adminApi<T>(path);
      setState(r.ok ? { data: r.data, error: null, loading: false } : { data: null, error: errMsg(r), loading: false });
    } catch { setState({ data: null, error: "Network error.", loading: false }); }
  }, [path]);
  useEffect(() => { void load(); }, [load]);
  return { ...state, reload: load };
}

export const money = (paise: number | null | undefined) => (paise == null ? "—" : "₹ " + (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 }));
export const toPaise = (rupees: string): number | null => { const n = Number(rupees); return rupees.trim() === "" || !Number.isFinite(n) || n < 0 ? null : Math.round(n * 100); };
export const fromPaise = (p: number | null | undefined) => (p == null ? "" : String(p / 100));
export const when = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—");
export const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);