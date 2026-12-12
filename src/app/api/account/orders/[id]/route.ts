import { z } from "zod";
import { customerRoute } from "@/server/customer";
import { dbError, HttpError } from "@/server/http";
import type { Params } from "@/server/admin-route";

/** Own order only (RLS): items + status timeline. Payment/provider records are never exposed to customers. */
export const GET = customerRoute<Params<{ id: string }>>({}, async (c, _r, ctx) => {
  const { data, error } = await c.db.from("orders").select("*, items:order_items(*), history:order_status_history(id, from_status, to_status, note, created_at)").order("id", { referencedTable: "order_status_history", ascending: true }).eq("id", z.string().uuid().parse((await ctx.params).id)).maybeSingle();
  if (error) throw dbError(error);
  if (!data) throw new HttpError(404, "not_found");
  return data;
});