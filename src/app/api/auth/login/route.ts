import { authRoute } from "@/server/customer";
import { credentials, login } from "@/server/services/auth";

export const POST = authRoute("login", async (req) => login(credentials.parse(await req.json())));