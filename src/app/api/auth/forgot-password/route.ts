import { z } from "zod";
import { authRoute } from "@/server/customer";
import { forgotPassword } from "@/server/services/auth";

export const POST = authRoute("forgot", async (req) => forgotPassword(z.object({ email: z.string().trim().toLowerCase().email().max(254) }).parse(await req.json()).email));