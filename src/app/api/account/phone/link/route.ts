import { customerRoute } from "@/server/customer";
import { linkPhoneToAuthenticatedUser, otpTokenInput } from "@/server/services/auth";

/** Links a verified MSG91 mobile number to the currently authenticated customer account. */
export const POST = customerRoute({ mutate: true, limit: 10 }, async (c, req) => {
  const { accessToken } = otpTokenInput.parse(await req.json());
  return linkPhoneToAuthenticatedUser(c.userId, accessToken);
});
