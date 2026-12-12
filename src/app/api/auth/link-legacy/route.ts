import { authRoute } from "@/server/customer";
import { legacyLinkInput, linkLegacyAccountWithOtp } from "@/server/services/auth";

/** One-time legacy account linking: proves email+password ownership, then binds a verified mobile number. */
export const POST = authRoute("link-legacy", async (req) => linkLegacyAccountWithOtp(legacyLinkInput.parse(await req.json())));
