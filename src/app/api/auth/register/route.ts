import { authRoute } from "@/server/customer";
import { register, registration } from "@/server/services/auth";

/** Creates the account; the address must be verified by email before sign-in works. Same response for new and existing emails. */
export const POST = authRoute("register", async (req) => register(registration.parse(await req.json())));