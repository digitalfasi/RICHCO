import { z } from "zod";
import { adminRoute } from "@/server/admin-route";
import { dbError } from "@/server/http";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional();
const q = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  q: z.string().max(100).optional(),
  status: z.enum(["pending_payment", "paid", "processing", "shipped", "delivered", "cancelled"]).optional(),
  payment: z.enum(["unpaid", "paid", "failed", "refunded", "partially_refunded"]).optional(),
  refund_required: z.enum(["1"]).optional(),
  paid: z.enum(["1"]).optional(),
  created_from: isoDate,
  created_to: isoDate,
  paid_from: isoDate,
  paid_to: isoDate,
});

const nextIstDay = (d: string) => {
  const dt = new Date(`${d}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + 1);
  return `${dt.toISOString().slice(0, 10)}T00:00:00+05:30`;
};

export const GET = adminRoute({}, async (a, req) => {
  const p = q.parse(Object.fromEntries(new URL(req.url).searchParams));
  let query = a.db.from("orders").select("id, order_number, email, status, payment_status, total_paise, refund_required, created_at, paid_at, shipping_address", { count: "exact" });
  if (p.status) query = query.eq("status", p.status);
  if (p.payment) query = query.eq("payment_status", p.payment);
  if (p.refund_required) query = query.eq("refund_required", true);
  if (p.paid) query = query.not("paid_at", "is", null);
  if (p.created_from) query = query.gte("created_at", `${p.created_from}T00:00:00+05:30`);
  if (p.created_to) query = query.lt("created_at", nextIstDay(p.created_to));
  if (p.paid_from) query = query.gte("paid_at", `${p.paid_from}T00:00:00+05:30`);
  if (p.paid_to) query = query.lt("paid_at", nextIstDay(p.paid_to));
  if (p.q) {
    const s = p.q.replace(/[%_,()\\]/g, "");
    query = query.or(`order_number.ilike.%${s}%,email.ilike.%${s}%`);
  }
  const res = await query.order("created_at", { ascending: false }).range((p.page - 1) * p.pageSize, p.page * p.pageSize - 1);
  if (res.error) throw dbError(res.error);
  return { orders: res.data, total: res.count ?? 0, page: p.page, pageSize: p.pageSize };
});
