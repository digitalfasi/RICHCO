import { adminRoute } from "@/server/admin-route";
import { adminListReviews } from "@/server/services/reviews";

export const GET = adminRoute({ admin: true }, async (a, req) => {
  const sp = Object.fromEntries(new URL(req.url).searchParams.entries());
  return adminListReviews(a.db, sp);
});
