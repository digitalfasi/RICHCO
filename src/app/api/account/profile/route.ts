import { customerRoute } from "@/server/customer";
import { getProfile, profileInput, updateProfile } from "@/server/services/account";

export const GET = customerRoute({}, async (c) => ({ email: c.email, ...(await getProfile(c.db, c.userId)) }));
export const PUT = customerRoute({ mutate: true }, async (c, req) => updateProfile(c.db, c.userId, profileInput.parse(await req.json())));