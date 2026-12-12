import { customerRoute } from "@/server/customer";
import { quote } from "@/server/services/orders";

export const GET = customerRoute({}, async (c) => quote(c.userId));