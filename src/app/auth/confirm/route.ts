import { NextResponse } from "next/server";
import { confirmEmail } from "@/server/services/auth";

const safeNext = (n: string | null) => (n && /^\/(?!\/)[A-Za-z0-9/_\-?=&#.%]*$/.test(n) ? n : "/account");

/** Target of the emailed links (templates in supabase/templates): token_hash is exchanged server-side for a session cookie. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const type = url.searchParams.get("type");
  const hash = url.searchParams.get("token_hash");
  if (!hash || (type !== "signup" && type !== "recovery" && type !== "email")) return NextResponse.redirect(new URL("/account?error=invalid_link", url));
  try {
    await confirmEmail(hash, type);
    return NextResponse.redirect(new URL(type === "recovery" ? "/account/reset-password" : safeNext(url.searchParams.get("next")) + (type === "signup" ? "?verified=1" : ""), url));
  } catch {
    return NextResponse.redirect(new URL("/account?error=invalid_link", url));
  }
}