import { z } from "zod";
import { adminRoute } from "@/server/admin-route";
import { dashboard } from "@/server/services/admin";

const q = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const GET = adminRoute({}, async (a, req) => {
  const { from, to } = q.parse(Object.fromEntries(new URL(req.url).searchParams));
  return { role: a.role, ...(await dashboard(a.db, a.role === "admin", from, to)) };
});
