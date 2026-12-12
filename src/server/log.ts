/**
 * Structured (one JSON object per line) logger with automatic redaction, so secrets/PII never reach logs even by accident.
 * Keys that look sensitive are replaced; string values are scrubbed of emails, JWTs and provider keys; long strings are truncated.
 */
const SENSITIVE_KEY = /pass|token|secret|authorization|cookie|signature|api[_-]?key|email|phone|contact|card|vpa|address|note/i;
const PATTERNS: [RegExp, string][] = [
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[email]"],
  [/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, "[jwt]"],
  [/\b(sb_secret|sb_publishable|rzp_(test|live)|re)_[A-Za-z0-9_]{6,}/g, "[key]"],
  [/Bearer\s+[A-Za-z0-9._-]{10,}/gi, "Bearer [redacted]"],
];
export const scrub = (s: string): string => PATTERNS.reduce((acc, [re, to]) => acc.replace(re, to), s).slice(0, 400);

export function redact(v: unknown, depth = 0): unknown {
  if (v == null || typeof v === "number" || typeof v === "boolean") return v;
  if (typeof v === "string") return scrub(v);
  if (depth > 3) return "[deep]";
  if (Array.isArray(v)) return v.slice(0, 10).map((x) => redact(x, depth + 1));
  if (typeof v === "object") return Object.fromEntries(Object.entries(v as Record<string, unknown>).slice(0, 25).map(([k, x]) => [k, SENSITIVE_KEY.test(k) ? "[redacted]" : redact(x, depth + 1)]));
  return String(v).slice(0, 50);
}

export function log(level: "info" | "warn" | "error", msg: string, fields: Record<string, unknown> = {}): void {
  const line = JSON.stringify({ t: new Date().toISOString(), level, msg, ...(redact(fields) as object) });
  (level === "error" ? console.error : level === "warn" ? console.warn : console.log)(line);
}
export const errInfo = (e: unknown) => ({ name: e instanceof Error ? e.name : "Unknown", detail: e instanceof Error ? scrub(e.message) : "unknown" });