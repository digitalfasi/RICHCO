import { z } from "zod";
import { authRoute } from "@/server/customer";
import { password, resetPassword } from "@/server/services/auth";

/** Requires the short-lived session created by the emailed recovery link. */
export const POST = authRoute("reset", async (req) => resetPassword(z.object({ password }).parse(await req.json()).password));