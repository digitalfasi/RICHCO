import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";

const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(env.NEXT_PUBLIC_SUPABASE_URL)) throw new Error("API tests run against LOCAL Supabase only");

export const APP = process.env.APP_URL ?? "http://localhost:3000";
export const SUPABASE = env.NEXT_PUBLIC_SUPABASE_URL;
export const ANON = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
export const service = createClient(SUPABASE, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const PASSWORD = "Local-Test-Passw0rd!";
export const USERS = { admin: "admin@richco.test", staff: "staff@richco.test", customer: "customer@richco.test" } as const;

export async function ensureUsers() {
  for (const [role, email] of Object.entries(USERS)) {
    let id: string | undefined;
    const c = await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
    if (c.error) {
      id = (await service.auth.admin.listUsers({ perPage: 1000 })).data.users.find((u) => u.email === email)?.id;
      if (id) await service.auth.admin.updateUserById(id, { password: PASSWORD });
    } else id = c.data.user.id;
    // idempotent and NON-destructive: parallel test files call this concurrently, so never drop a role that is already correct
    const have = (await service.from("user_roles").select("role").eq("user_id", id!)).data?.map((r) => r.role) ?? [];
    const want = role === "customer" ? [] : [role];
    if (JSON.stringify(have) !== JSON.stringify(want)) {
      await service.from("user_roles").delete().eq("user_id", id!);
      if (role !== "customer") await service.from("user_roles").insert({ user_id: id!, role: role as "admin" | "staff" });
    }
  }
}

export async function token(email: string): Promise<string> {
  const r = await fetch(`${SUPABASE}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: ANON, "content-type": "application/json" }, body: JSON.stringify({ email, password: PASSWORD }) });
  return (await r.json()).access_token;
}

export function api(tok?: string) {
  return async (path: string, init: RequestInit & { json?: unknown } = {}) => {
    const headers = new Headers(init.headers);
    if (tok) headers.set("authorization", `Bearer ${tok}`);
    if (init.json !== undefined) { headers.set("content-type", "application/json"); init.body = JSON.stringify(init.json); }
    const res = await fetch(APP + path, { ...init, headers, redirect: "manual" });
    const text = await res.text();
    let body: unknown = text;
    try { body = JSON.parse(text); } catch { /* html */ }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { status: res.status, body: body as any, text };
  };
}

/** 1x1 PNG */
export const PNG_1PX = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
/** Real browser-style session: signs in and returns the Supabase auth cookies exactly as @supabase/ssr would set them. */
export async function sessionCookies(email: string): Promise<string> {
  const jar = new Map<string, string>();
  const c = createServerClient(SUPABASE, ANON, { cookies: { getAll: () => [...jar].map(([name, value]) => ({ name, value })), setAll: (l) => l.forEach(({ name, value }) => jar.set(name, value)) } });
  const { error } = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw error;
  return [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
}