import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { errInfo, log } from "./log";

export const json = (data: unknown, status = 200) => NextResponse.json(data, { status });
export const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status });

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** CSRF defence for cookie-authenticated mutations: require JSON content-type and a same-origin Origin header. */
/** True for browser requests that originate from another site (Origin mismatch or Sec-Fetch-Site: cross-site). */
export function crossSite(req: Request): boolean {
  const origin = req.headers.get("origin");
  try { if (origin && new URL(origin).host !== req.headers.get("host")) return true; } catch { return true; }
  return req.headers.get("sec-fetch-site") === "cross-site";
}

export function assertSameOrigin(req: Request): Response | null {
  if (!(req.headers.get("content-type") ?? "").includes("application/json")) return fail("unsupported_media_type", 415);
  if (crossSite(req)) return fail("forbidden", 403);
  return null;
}

/** Maps Postgres/PostgREST error codes to stable API errors. */
export function dbError(e: { code?: string; message: string }): Error {
  const m = e.message ?? "";
  switch (e.code) {
    case "40001": return new HttpError(409, "stale_version");
    case "42501": return new HttpError(403, "forbidden");
    case "P0002": return new HttpError(404, "not_found");
    case "23505": return new HttpError(409, "duplicate");
    case "23503": return new HttpError(409, "reference_violation");
    case "23514": case "22P02": case "22023": return new HttpError(422, /^(publish_requirements|invalid_setting|cannot_change_own_role|last_admin|invalid_role|address_limit|no_draft)/.test(m) ? m : "constraint_violation");
    default: return m.includes("version_required") ? new HttpError(422, "version_required") : m.includes("stale_version") ? new HttpError(409, "stale_version") : new Error(m);
  }
}

export function handleError(e: unknown): Response {
  if (e instanceof HttpError) {
    const detail = (e as HttpError & { detail?: string }).detail;
    return NextResponse.json(detail ? { error: e.message, detail } : { error: e.message }, { status: e.status });
  }
  if (e instanceof ZodError) return NextResponse.json({ error: "invalid_request", issues: e.issues.map((i) => ({ path: i.path.join("."), message: i.message })) }, { status: 422 });
  log("error", "unhandled_error", errInfo(e));
  return fail("internal_error", 500);
}