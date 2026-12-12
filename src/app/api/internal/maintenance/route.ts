import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { handleError } from "@/server/http";
import { runMaintenance } from "@/server/services/orders";

function authorised(req: Request): boolean {
  const want = process.env.MAINTENANCE_SECRET ?? "";
  if (want.length < 16) return false;                                           // disabled until configured
  const bearer = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1] ?? "";   // Vercel Cron sends Authorization: Bearer $CRON_SECRET
  const got = req.headers.get("x-maintenance-secret") ?? bearer;
  return got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want));
}
async function run(req: Request) {
  try {
    if (!authorised(req)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
    const r = await runMaintenance();
    return NextResponse.json(r, { status: r.errors.length ? 207 : 200 });      // 207: ran, but some steps failed (see errors)
  } catch (e) { return handleError(e); }
}
/** Scheduler entry point. GET (Vercel Cron) and POST (any scheduler); secret via `x-maintenance-secret` or `Authorization: Bearer`. */
export const GET = run;
export const POST = run;