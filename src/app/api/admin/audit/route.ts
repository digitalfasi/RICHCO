import { z } from "zod";
import { adminRoute } from "@/server/admin-route";
import { listAudit } from "@/server/services/admin";
import { createAdminClient } from "@/lib/supabase/admin";

const q = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(25), table: z.string().regex(/^[a-z_]+$/).optional(), action: z.enum(["INSERT", "UPDATE", "DELETE"]).optional() });
/** Admin only. Actor ids are resolved to emails server-side. */
export const GET = adminRoute({ admin: true }, async (a, req) => {
  const out = await listAudit(a.db, q.parse(Object.fromEntries(new URL(req.url).searchParams)));
  const ids = [...new Set(out.items.map((i) => i.actor_id).filter((x): x is string => !!x))];
  const emails: Record<string, string> = {};
  for (const id of ids) { const u = await createAdminClient().auth.admin.getUserById(id); if (u.data.user?.email) emails[id] = u.data.user.email; }
  return { ...out, items: out.items.map((i) => ({ ...i, actor_email: i.actor_id ? emails[i.actor_id] ?? null : null })) };
});