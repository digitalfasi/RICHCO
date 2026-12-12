import { z } from "zod";
import { adminRoute } from "@/server/admin-route";
import { listUsers } from "@/server/services/admin";

const q = z.object({ q: z.string().max(100).optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(25) });
/** Admin only (also enforced inside the SQL function). */
export const GET = adminRoute({ admin: true }, async (a, req) => listUsers(a.db, q.parse(Object.fromEntries(new URL(req.url).searchParams))));