import { customerRoute } from "@/server/customer";
import { verifyCheckout, verifyInput } from "@/server/services/orders";

/** Browser callback after Razorpay Checkout. Never trusted on its own: signature + server-to-server payment lookup + amount check. */
export const POST = customerRoute({ mutate: true, limit: 30 }, async (c, req) => verifyCheckout(c.userId, verifyInput.parse(await req.json())));