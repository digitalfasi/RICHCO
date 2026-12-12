import { adminRoute } from "@/server/admin-route";
import { listSettings, settingInput, updateSetting } from "@/server/services/admin";

export const GET = adminRoute({}, async (a) => listSettings(a.db));
/** Staff may change only `staff_editable` keys; shipping/GST/returns/etc. need Admin (RLS + DB trigger enforce this). */
export const PUT = adminRoute({ mutate: true }, async (a, req) => updateSetting(a.db, settingInput.parse(await req.json())));