import { z } from "zod";
import { adminRoute } from "@/server/admin-route";
import { dbError } from "@/server/http";
import { emailConfig } from "@/server/email/outbox";

const q = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(25), status: z.enum(["pending", "sent", "failed", "not_sent"]).optional() });
export const GET = adminRoute({}, async (a, req) => {
  const p = q.parse(Object.fromEntries(new URL(req.url).searchParams));
  let query = a.db.from("email_outbox").select("id, order_id, to_email, template, subject, status, attempts, last_error, created_at, sent_at", { count: "exact" });
  if (p.status) query = query.eq("status", p.status);
  const res = await query.order("created_at", { ascending: false }).range((p.page - 1) * p.pageSize, p.page * p.pageSize - 1);
  if (res.error) throw dbError(res.error);
  const c = emailConfig();
  return { emails: res.data, total: res.count ?? 0, page: p.page, pageSize: p.pageSize, provider: { mode: c.mode, live: c.live } };
});