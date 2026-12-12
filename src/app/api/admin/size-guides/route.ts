import { z } from "zod";
import { adminRoute } from "@/server/admin-route";
import { adminListCopyableSizeGuides } from "@/server/services/size-guides";

const uuidOpt = z.string().uuid().optional();

export const GET = adminRoute({}, async (a, req) => {
  const exclude = uuidOpt.safeParse(new URL(req.url).searchParams.get("excludeProductId") ?? undefined);
  const items = await adminListCopyableSizeGuides(a.db, exclude.success ? exclude.data : undefined);
  return { items };
});
