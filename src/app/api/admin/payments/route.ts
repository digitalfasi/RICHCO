import { z } from "zod";
import { adminRoute } from "@/server/admin-route";
import { dbError } from "@/server/http";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional();
const q = z.object({
  tab: z.enum(["transactions", "refunds"]).default("transactions"),
  status: z.string().max(40).optional(),
  q: z.string().max(100).optional(),
  from: isoDate,
  to: isoDate,
  sort: z.enum(["newest", "oldest", "amount_desc", "amount_asc"]).default("newest"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

const nextIstDay = (d: string) => {
  const dt = new Date(`${d}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + 1);
  return `${dt.toISOString().slice(0, 10)}T00:00:00+05:30`;
};

export const GET = adminRoute({ admin: true }, async (a, req) => {
  const p = q.parse(Object.fromEntries(new URL(req.url).searchParams));
  const mode = process.env.RAZORPAY_KEY_ID?.startsWith("rzp_live_") ? "live" : "test";

  // 1. Compute exact persisted KPIs (filtered by IST date range if provided)
  let pq = a.db.from("payments").select("status, amount_paise");
  let rq = a.db.from("refunds").select("status, amount_paise");
  if (p.from) {
    const start = `${p.from}T00:00:00+05:30`;
    pq = pq.gte("created_at", start);
    rq = rq.gte("created_at", start);
  }
  if (p.to) {
    const end = nextIstDay(p.to);
    pq = pq.lt("created_at", end);
    rq = rq.lt("created_at", end);
  }
  const [pAll, rAll] = await Promise.all([pq, rq]);
  if (pAll.error) throw dbError(pAll.error);
  if (rAll.error) throw dbError(rAll.error);

  const kpis = {
    successful_count: 0,
    successful_paise: 0,
    pending_count: 0,
    pending_paise: 0,
    failed_count: 0,
    failed_paise: 0,
    refunded_count: 0,
    refunded_paise: 0,
    refunds_pending_count: 0,
    refunds_pending_paise: 0,
  };
  for (const row of pAll.data ?? []) {
    if (row.status === "captured") {
      kpis.successful_count++;
      kpis.successful_paise += row.amount_paise;
    } else if (row.status === "created" || row.status === "authorized") {
      kpis.pending_count++;
      kpis.pending_paise += row.amount_paise;
    } else if (row.status === "failed") {
      kpis.failed_count++;
      kpis.failed_paise += row.amount_paise;
    }
  }
  for (const row of rAll.data ?? []) {
    if (row.status === "processed") {
      kpis.refunded_count++;
      kpis.refunded_paise += row.amount_paise;
    } else if (row.status === "pending" || row.status === "failed") {
      kpis.refunds_pending_count++;
      kpis.refunds_pending_paise += row.amount_paise;
    }
  }

  // 2. Paginated, filtered, sorted list for active tab
  const asc = p.sort === "oldest" || p.sort === "amount_asc";
  const orderCol = p.sort === "amount_desc" || p.sort === "amount_asc" ? "amount_paise" : "created_at";
  const fromIdx = (p.page - 1) * p.pageSize;
  const toIdx = p.page * p.pageSize - 1;

  if (p.tab === "refunds") {
    let query = a.db
      .from("refunds")
      .select(
        "id, order_id, payment_id, provider_refund_id, amount_paise, status, reason, created_at, order:orders!inner(id, order_number, email, shipping_address)",
        { count: "exact" },
      );
    if (p.status === "pending_or_failed") query = query.in("status", ["pending", "failed"]);
    else if (p.status && ["pending", "processed", "failed"].includes(p.status)) query = query.eq("status", p.status);
    if (p.from) query = query.gte("created_at", `${p.from}T00:00:00+05:30`);
    if (p.to) query = query.lt("created_at", nextIstDay(p.to));
    if (p.q) {
      const s = p.q.replace(/[%_,()\\]/g, "");
      const { data: ordIds } = await a.db.from("orders").select("id").or(`order_number.ilike.%${s}%,email.ilike.%${s}%`);
      const ids = (ordIds ?? []).map((x) => x.id);
      if (ids.length) query = query.or(`provider_refund_id.ilike.%${s}%,order_id.in.(${ids.join(",")})`);
      else query = query.ilike("provider_refund_id", `%${s}%`);
    }
    const res = await query.order(orderCol, { ascending: asc }).range(fromIdx, toIdx);
    if (res.error) throw dbError(res.error);
    return { mode, kpis, items: res.data ?? [], total: res.count ?? 0, page: p.page, pageSize: p.pageSize };
  }

  let query = a.db
    .from("payments")
    .select(
      "id, order_id, provider, provider_order_id, provider_payment_id, status, amount_paise, currency, method, error_code, error_description, signature_verified, created_at, updated_at, order:orders!inner(id, order_number, email, status, payment_status, paid_at, shipping_address)",
      { count: "exact" },
    );
  if (p.status === "successful") query = query.eq("status", "captured");
  else if (p.status === "pending") query = query.in("status", ["created", "authorized"]);
  else if (p.status && ["created", "authorized", "captured", "failed"].includes(p.status)) {
    query = query.eq("status", p.status as "captured");
  }
  if (p.from) query = query.gte("created_at", `${p.from}T00:00:00+05:30`);
  if (p.to) query = query.lt("created_at", nextIstDay(p.to));
  if (p.q) {
    const s = p.q.replace(/[%_,()\\]/g, "");
    const { data: ordIds } = await a.db.from("orders").select("id").or(`order_number.ilike.%${s}%,email.ilike.%${s}%`);
    const ids = (ordIds ?? []).map((x) => x.id);
    if (ids.length) {
      query = query.or(`provider_order_id.ilike.%${s}%,provider_payment_id.ilike.%${s}%,order_id.in.(${ids.join(",")})`);
    } else {
      query = query.or(`provider_order_id.ilike.%${s}%,provider_payment_id.ilike.%${s}%`);
    }
  }
  const res = await query.order(orderCol, { ascending: asc }).range(fromIdx, toIdx);
  if (res.error) throw dbError(res.error);
  return { mode, kpis, items: res.data ?? [], total: res.count ?? 0, page: p.page, pageSize: p.pageSize };
});
