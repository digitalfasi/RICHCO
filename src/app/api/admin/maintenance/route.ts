import { adminRoute } from "@/server/admin-route";
import { runMaintenance } from "@/server/services/orders";

/** Admin-triggered: expires stale unpaid orders (releasing stock) and retries due emails. */
export const POST = adminRoute({ admin: true, mutate: true }, async () => runMaintenance());