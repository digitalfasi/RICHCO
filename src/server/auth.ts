import "server-only";
import { createClient as createBearerClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { publicEnv } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { HttpError } from "./http";
import type { Db } from "./repositories/db";

export interface Actor { db: Db; userId: string; role: "admin" | "staff" }

/**
 * Authenticates an Admin API caller (cookie session OR `Authorization: Bearer <access token>`) and authorises the role
 * server-side. All DB access then runs as that user, so RLS is enforced as a second layer.
 * `admin: true` => Admin only (roles/settings/security operations); otherwise Admin or Staff.
 */
export async function requireStaff(req: Request, opts: { admin?: boolean } = {}): Promise<Actor> {
  const bearer = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  let db: Db;
  if (bearer) {
    const env = publicEnv();
    db = createBearerClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${bearer}` } }, auth: { persistSession: false, autoRefreshToken: false },
    }) as unknown as Db;
  } else {
    db = (await createClient()) as unknown as Db;
  }
  const { data, error } = bearer ? await db.auth.getUser(bearer) : await db.auth.getUser();
  if (error || !data.user || data.user.is_anonymous) throw new HttpError(401, "unauthenticated");
  const [{ data: isAdmin }, { data: isStaff }] = await Promise.all([db.rpc("is_admin"), db.rpc("is_staff")]);
  if (!isStaff) throw new HttpError(403, "forbidden");
  if (opts.admin && !isAdmin) throw new HttpError(403, "forbidden");
  return { db, userId: data.user.id, role: isAdmin ? "admin" : "staff" };
}

/** Cookie-authenticated mutations must pass the same-origin check; bearer tokens are not ambient credentials. */
export const usesCookies = (req: Request) => !/^Bearer\s/i.test(req.headers.get("authorization") ?? "");