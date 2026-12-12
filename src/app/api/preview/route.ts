import { draftMode } from "next/headers";
import { NextResponse } from "next/server";
import { requireStaff } from "@/server/auth";
import { handleError } from "@/server/http";

/** Staff-only: enables Next draft mode (unpublished drafts become visible to THIS browser) and redirects to a same-site path. */
export async function GET(req: Request) {
  try {
    await requireStaff(req);
    const path = new URL(req.url).searchParams.get("path") ?? "/";
    if (!/^\/(?!\/)[A-Za-z0-9/_\-?=&#.%]*$/.test(path)) return NextResponse.json({ error: "invalid_path" }, { status: 400 });
    (await draftMode()).enable();
    return NextResponse.redirect(new URL(path, req.url));
  } catch (e) {
    return handleError(e);
  }
}