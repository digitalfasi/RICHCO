import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/** Customer-only pages: real HTTP redirect for signed-out visitors (pages re-check on the server as well). */
const PROTECTED: { prefix: string; redirect: string; except?: string }[] = [{ prefix: "/account/orders", redirect: "/account" }, { prefix: "/admin", redirect: "/admin/login", except: "/admin/login" }];

const isDev = process.env.NODE_ENV !== "production";
const origin = (u?: string) => { try { return u ? new URL(u).origin : ""; } catch { return ""; } };
const https = (process.env.NEXT_PUBLIC_SITE_URL ?? "").startsWith("https://");

/**
 * Strict per-request CSP for the Admin console (no inline-script allowance: only nonce'd scripts + what they load, `strict-dynamic`).
 * Admin pages are always rendered dynamically ((admin)/layout.tsx), so Next.js can stamp the nonce on its own scripts. The public storefront
 * is statically/ISR rendered (no per-request nonce possible) and keeps the static CSP from next.config.ts — see docs/SECURITY_CSP.md.
 */
function adminCsp(nonce: string): string {
  const supabase = origin(process.env.NEXT_PUBLIC_SUPABASE_URL), storage = origin(process.env.NEXT_PUBLIC_STORAGE_URL);
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${storage} ${supabase}`.replace(/\s+/g, " "),
    `media-src 'self' data: blob: ${storage} ${supabase}`.replace(/\s+/g, " "),
    "font-src 'self' data:",
    `connect-src 'self' ${supabase}`.replace(/\s+/g, " "),
    "frame-src 'none'", "form-action 'self'", "frame-ancestors 'none'", "base-uri 'self'", "object-src 'none'",
    ...(https ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

/**
 * Refreshes the Supabase session cookie on requests that already carry one and gates protected account routes.
 * Never creates sessions (no bot-generated guests).
 */
export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const gate = PROTECTED.find((p) => (path === p.prefix || path.startsWith(p.prefix + "/")) && path !== p.except);
  let csp: string | null = null;
  if (path === "/admin" || path.startsWith("/admin/")) {
    const nonce = btoa(crypto.randomUUID());
    csp = adminCsp(nonce);
    request.headers.set("x-nonce", nonce);
    request.headers.set("content-security-policy", csp);   // Next.js reads the nonce from the request's CSP header
  }
  const finish = (r: NextResponse) => { if (csp) r.headers.set("Content-Security-Policy", csp); return r; };
  const hasSession = request.cookies.getAll().some((c) => c.name.startsWith("sb-"));
  if (!hasSession) return finish(gate ? NextResponse.redirect(new URL(gate.redirect, request.url)) : NextResponse.next({ request }));
  let response = NextResponse.next({ request });
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  const { data } = await supabase.auth.getUser();
  if (gate && (!data.user || data.user.is_anonymous)) return finish(NextResponse.redirect(new URL(gate.redirect, request.url)));
  return finish(response);
}

export const config = { matcher: ["/((?!_next/static|_next/image|images/|favicon.ico).*)"] };