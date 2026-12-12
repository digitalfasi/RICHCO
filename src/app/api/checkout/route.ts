import { customerRoute } from "@/server/customer";
import { checkout, checkoutInput } from "@/server/services/orders";

/** Creates the order from the server-side cart (never from client prices), reserves stock, opens a Razorpay order. Idempotent per idempotencyKey. */
export const POST = customerRoute({ mutate: true, limit: 10 }, async (c, req) => checkout({ id: c.userId, email: c.email }, checkoutInput.parse(await req.json())));