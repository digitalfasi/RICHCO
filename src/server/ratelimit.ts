import { log } from "./log";

/**
 * Rate limiting. Two backends behind one async `allow()`:
 *  - shared: Upstash Redis REST (UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN) — fixed-window counter, correct across every instance;
 *  - memory: per-instance sliding window (local development / tests / fallback if Redis is unreachable).
 * No extra dependency: Upstash is spoken to over its documented REST pipeline API with fetch.
 */
const hits = new Map<string, number[]>();

export function allowMemory(key: string, limit: number, windowMs = 60_000, now = Date.now()): boolean {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) { hits.set(key, recent); return false; }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 10_000) for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
  return true;
}

const redisConfig = () => {
  const url = process.env.UPSTASH_REDIS_REST_URL?.replace(/\/$/, ""), token = process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url, token } : null;
};
export const sharedLimiterEnabled = () => redisConfig() !== null;

let warned = false, downUntil = 0;

/** Fixed-window counter in Redis. Returns null when the store is unavailable (caller falls back to memory). */
async function allowShared(key: string, limit: number, windowMs: number, now: number): Promise<boolean | null> {
  const cfg = redisConfig();
  if (!cfg || now < downUntil) return null;
  const win = Math.floor(now / windowMs), k = `rc:rl:${key}:${win}`, ttl = Math.ceil(windowMs / 1000) + 1;
  try {
    const res = await fetch(`${cfg.url}/pipeline`, {
      method: "POST", cache: "no-store", signal: AbortSignal.timeout(800),
      headers: { authorization: `Bearer ${cfg.token}`, "content-type": "application/json" },
      body: JSON.stringify([["INCR", k], ["EXPIRE", k, ttl, "NX"]]),
    });
    if (!res.ok) throw new Error(`redis_http_${res.status}`);
    const out = (await res.json()) as { result?: number; error?: string }[];
    const n = out[0]?.result;
    if (typeof n !== "number") throw new Error("redis_bad_reply");
    return n <= limit;
  } catch (e) {
    downUntil = now + 10_000;   // circuit-breaker: do not add 800 ms to every request while Redis is down
    log("warn", "rate_limit_store_unavailable", { err: e instanceof Error ? e.message : "unknown" });
    return null;
  }
}

export async function allow(key: string, limit: number, windowMs = 60_000, now = Date.now()): Promise<boolean> {
  if (process.env.NODE_ENV === "production" && !redisConfig() && !warned) {
    warned = true;
    log("warn", "rate_limit_in_memory", { note: "UPSTASH_REDIS_REST_URL/TOKEN not set; limits are per-instance only" });
  }
  const shared = await allowShared(key, limit, windowMs, now);
  return shared ?? allowMemory(key, limit, windowMs, now);
}

export function clientKey(req: Request, scope: string): string {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  return `${scope}:${ip}`;
}

export const authLimit = () => Number(process.env.AUTH_RATE_LIMIT_PER_MIN ?? 10);
