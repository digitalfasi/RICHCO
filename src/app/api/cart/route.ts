import { connection } from "next/server";
import { readCart } from "@/server/cart";
import { handleError, json } from "@/server/http";

export async function GET() {
  await connection();
  try {
    return json(await readCart());
  } catch (e) {
    return handleError(e);
  }
}