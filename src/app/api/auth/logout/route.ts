import { authRoute } from "@/server/customer";
import { logout } from "@/server/services/auth";

export const POST = authRoute("logout", async () => logout());