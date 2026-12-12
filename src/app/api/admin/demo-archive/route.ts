import { adminRoute } from "@/server/admin-route";
import { archiveDemoContent } from "@/server/services/admin";

/** Admin only: archives every row flagged is_demo (prototype data). Reversible by re-publishing. */
export const POST = adminRoute({ admin: true, mutate: true }, async (a) => archiveDemoContent(a.db));