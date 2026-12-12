import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { APP, SUPABASE, ANON, service } from "./helpers";

export const PASSWORD = "Local-Test-Passw0rd!";
const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:55324";
const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
export const GUEST_SECRET = env.GUEST_MERGE_SECRET;
export const RZP_SECRET = env.RAZORPAY_KEY_SECRET;
export const RZP_WEBHOOK_SECRET = env.RAZORPAY_WEBHOOK_SECRET;
export const MAINTENANCE_SECRET = env.MAINTENANCE_SECRET;

/** One simulated browser: keeps cookies (including HttpOnly ones) across calls. */
export function browser(initial: Record<string, string> = {}) {
  const jar = new Map<string, string>(Object.entries(initial));
  const call = async (path: string, init: RequestInit & { json?: unknown; origin?: string | null } = {}) => {
    const headers = new Headers(init.headers);
    if (init.json !== undefined) { headers.set("content-type", "application/json"); init.body = JSON.stringify(init.json); }
    if (init.origin !== null) headers.set("origin", init.origin ?? APP);
    if (jar.size) headers.set("cookie", [...jar].map(([k, v]) => `${k}=${v}`).join("; "));
    const res = await fetch(APP + path, { ...init, headers, redirect: "manual" });
    for (const c of res.headers.getSetCookie()) {
      const [kv, ...attrs] = c.split(";"); const i = kv.indexOf("=");
      const name = kv.slice(0, i), value = kv.slice(i + 1);
      const gone = value === "" || attrs.some((a) => /^\s*max-age=0/i.test(a)) || attrs.some((a) => /expires=thu, 01 jan 1970/i.test(a));
      if (gone) jar.delete(name); else jar.set(name, value);
    }
    const text = await res.text();
    let body: any = text; // eslint-disable-line @typescript-eslint/no-explicit-any
    try { body = JSON.parse(text); } catch { /* html/redirect */ }
    return { status: res.status, body, text, location: res.headers.get("location") };
  };
  return Object.assign(call, { jar, cookieHeader: () => [...jar].map(([k, v]) => `${k}=${v}`).join("; "), clone: () => browser(Object.fromEntries(jar)) });
}
export type Browser = ReturnType<typeof browser>;

// ---- Mailpit (local SMTP sink) ----
export const clearMail = () => fetch(`${MAILPIT}/api/v1/messages`, { method: "DELETE" });
export async function latestMail(to: string, timeoutMs = 8000): Promise<{ subject: string; text: string }> {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const list = await (await fetch(`${MAILPIT}/api/v1/messages`)).json();
    const m = (list.messages ?? []).find((x: { To: { Address: string }[] }) => x.To.some((t) => t.Address.toLowerCase() === to.toLowerCase()));
    if (m) { const d = await (await fetch(`${MAILPIT}/api/v1/message/${m.ID}`)).json(); return { subject: d.Subject, text: `${d.Text}\n${d.HTML}` }; }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no email for ${to}`);
}
/** Extracts the /auth/confirm?... path from an email body. */
export const confirmLink = (body: string): string => {
  const m = /\/auth\/confirm\?[^"'\s<>]+/.exec(body.replace(/&amp;/g, "&"));
  if (!m) throw new Error("no confirm link in email");
  return m[0];
};

// ---- users ----
export async function createCustomer(email: string) {
  const c = await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: "QA " + email.split("@")[0] } });
  if (c.error) { const id = (await service.auth.admin.listUsers({ perPage: 1000 })).data.users.find((u) => u.email === email)?.id; if (id) await service.auth.admin.updateUserById(id, { password: PASSWORD }); return id!; }
  return c.data.user.id;
}
export const deleteUsers = async (prefix: string) => {
  for (const u of (await service.auth.admin.listUsers({ perPage: 1000 })).data.users) if (u.email?.startsWith(prefix)) {
    // orders are financial records (ON DELETE RESTRICT): test cleanup removes them explicitly, children first
    const ids = ((await service.from("orders").select("id").eq("user_id", u.id)).data ?? []).map((o) => o.id);
    if (ids.length) { await service.from("refunds").delete().in("order_id", ids); await service.from("payments").delete().in("order_id", ids); await service.from("email_outbox").delete().in("order_id", ids); await service.from("orders").delete().in("id", ids); }
    await service.auth.admin.deleteUser(u.id);
  }
};
export const login = (b: Browser, email: string, password = PASSWORD, extra: Record<string, unknown> = {}) => b("/api/auth/login", { method: "POST", json: { email, password, ...extra } });

/** A brand-new anonymous (guest) Supabase user, as the storefront creates on first cart/wishlist write. */
export async function newGuestId(): Promise<string> {
  const r = await fetch(`${SUPABASE}/auth/v1/signup`, { method: "POST", headers: { apikey: ANON, "content-type": "application/json" }, body: "{}" });
  return (await r.json()).user.id;
}

// ---- forged session cookie (expired access token + unusable refresh token) ----
const b64u = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
export function expiredSessionCookie(userId: string, cookieName: string): string {
  const now = Math.floor(Date.now() / 1000), head = b64u({ alg: "HS256", typ: "JWT" });
  const payload = b64u({ iss: "forged", sub: userId, aud: "authenticated", role: "authenticated", exp: now - 3600, iat: now - 7200, session_id: "00000000-0000-0000-0000-000000000000" });
  const sig = createHmac("sha256", "super-secret-jwt-token-with-at-least-32-characters-long").update(`${head}.${payload}`).digest("base64url");
  const session = { access_token: `${head}.${payload}.${sig}`, refresh_token: "invalid-refresh-token", expires_in: 3600, expires_at: now - 3600, token_type: "bearer", user: { id: userId } };
  return `${cookieName}=base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
}
