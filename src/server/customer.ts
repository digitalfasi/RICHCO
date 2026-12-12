import "server-only";
import { createClient } from "@/lib/supabase/server";
import { allow, authLimit, clientKey } from "./ratelimit";
import { rateLimit } from "./limits";
import { assertSameOrigin, crossSite, fail, handleError, HttpError, json } from "./http";
import type { Db } from "./repositories/db";
import { maskInternalEmail } from "./services/msg91";

export interface Customer { db: Db; userId: string; email: string | null }

/** Signed-in, non-guest customer for Server Components / routes; null otherwise. */
export async function getCustomer(): Promise<Customer | null> {
  const db = (await createClient()) as unknown as Db;
  const { data } = await db.auth.getUser();
  if (!data.user || data.user.is_anonymous) return null;
  return { db, userId: data.user.id, email: maskInternalEmail(data.user.email) };
}

/** Customer-API wrapper: same-origin JSON for writes, authentication required, uniform error mapping. */
export function customerRoute<C = unknown>(opts: { mutate?: boolean; multipart?: boolean; limit?: number }, fn: (c: Customer, req: Request, ctx: C) => Promise<unknown>) {
  return async (req: Request, ctx: C): Promise<Response> => {
    try {
      if (opts.mutate && req.method !== "DELETE") {
        if (opts.multipart) {
          if (crossSite(req)) return fail("forbidden", 403);
        } else {
          const bad = assertSameOrigin(req);
          if (bad) return bad;
        }
      }
      if (req.method === "DELETE" && crossSite(req)) throw new HttpError(403, "forbidden");
      const c = await getCustomer();
      if (!c) throw new HttpError(401, "unauthenticated");
      if (opts.mutate) { const limited = await rateLimit(req, new URL(req.url).pathname.replace(/[0-9a-f-]{36}/g, ":id"), opts.limit ?? 60, c.userId); if (limited) return limited; }
      const out = await fn(c, req, ctx);
      return out instanceof Response ? out : json(out);
    } catch (e) { return handleError(e); }
  };
}

/** Public auth endpoints: origin check + per-IP rate limit. */
export function authRoute(scope: string, fn: (req: Request) => Promise<unknown>) {
  return async (req: Request): Promise<Response> => {
    try {
      const bad = assertSameOrigin(req);
      if (bad) return bad;
      if (!(await allow(clientKey(req, scope), authLimit()))) { const res = fail("too_many_requests", 429); res.headers.set("retry-after", "60"); return res; }
      const out = await fn(req);
      return out instanceof Response ? out : json(out);
    } catch (e) { return handleError(e); }
  };
}