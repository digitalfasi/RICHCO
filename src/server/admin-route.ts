import "server-only";
import { requireStaff, usesCookies, type Actor } from "./auth";
import { assertSameOrigin, crossSite, fail, handleError, json } from "./http";
import { rateLimit } from "./limits";

/** Wraps an Admin API handler: CSRF check (cookie auth), authentication, role check, uniform error mapping. */
export function adminRoute<C = unknown>(opts: { admin?: boolean; mutate?: boolean; multipart?: boolean; limit?: number }, fn: (a: Actor, req: Request, ctx: C) => Promise<unknown>) {
  return async (req: Request, ctx: C): Promise<Response> => {
    try {
      if (usesCookies(req) && (opts.mutate || opts.multipart || req.method === "DELETE")) {
        if (req.method === "DELETE" || opts.multipart) {   // bodyless / multipart: same-site check only
          if (crossSite(req)) return fail("forbidden", 403);
        } else {
          const bad = assertSameOrigin(req);
          if (bad) return bad;
        }
      }
      const actor = await requireStaff(req, { admin: opts.admin });
      if (opts.mutate || opts.multipart || req.method === "DELETE") { const limited = await rateLimit(req, new URL(req.url).pathname.replace(/[0-9a-f-]{36}/g, ":id"), opts.limit ?? 120, actor.userId); if (limited) return limited; }
      const out = await fn(actor, req, ctx);
      return out instanceof Response ? out : json(out);
    } catch (e) {
      return handleError(e);
    }
  };
}
export type Params<T> = { params: Promise<T> };