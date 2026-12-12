import "server-only";
import { allow, authLimit, clientKey } from "./ratelimit";
import { fail } from "./http";

/** Scales limits with AUTH_RATE_LIMIT_PER_MIN (default 10 => base limits; the local test env sets 1000 => x100). In-memory: see docs/RATE_LIMITING.md. */
const scale = () => Math.max(1, authLimit() / 10);

/** Returns a 429 Response when the caller exceeded `perMin` for this scope (keyed by user when known, else IP), else null. */
export async function rateLimit(req: Request, scope: string, perMin: number, userId?: string): Promise<Response | null> {
  const key = userId ? `u:${userId}:${scope}` : clientKey(req, scope);
  if (await allow(key, Math.ceil(perMin * scale()))) return null;
  const res = fail("too_many_requests", 429);
  res.headers.set("retry-after", "60");
  return res;
}