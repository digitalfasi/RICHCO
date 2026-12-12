import { customerRoute } from "@/server/customer";
import { dbError } from "@/server/http";

export const GET = customerRoute({}, async (c) => {
  const { data, error } = await c.db.from("orders").select("id, order_number, status, payment_status, payment_method, total_paise, created_at, items:order_items(product_name, size_label, quantity)").order("created_at", { ascending: false }).limit(100);
  if (error) throw dbError(error);
  return { orders: data };
});