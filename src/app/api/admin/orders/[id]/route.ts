import { z } from "zod";
import { adminRoute, type Params } from "@/server/admin-route";
import { dbError, HttpError } from "@/server/http";

export const GET = adminRoute<Params<{ id: string }>>({}, async (a, _r, ctx) => {
  const id = z.string().uuid().parse((await ctx.params).id);
  const { data, error } = await a.db.from("orders").select("*, items:order_items(*), history:order_status_history(*), payment:payments(status, provider_order_id, provider_payment_id, method, amount_paise, error_code, error_description, signature_verified), refunds(*), emails:email_outbox(id, template, status, created_at)").eq("id", id).maybeSingle();
  if (error) throw dbError(error);
  if (!data) throw new HttpError(404, "not_found");
  return data;
});