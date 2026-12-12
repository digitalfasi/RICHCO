import { authRoute } from "@/server/customer";
import { loginWithMsg91Otp, otpTokenInput } from "@/server/services/auth";

/** Verifies a browser MSG91 OTP access token, creates/resolves the customer, and establishes an SSR session. */
export const POST = authRoute("otp-verify", async (req) => loginWithMsg91Otp(otpTokenInput.parse(await req.json())));
