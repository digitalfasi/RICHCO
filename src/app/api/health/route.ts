import { NextResponse, connection } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";

/** Public liveness + database reachability. Anonymous client only (no service-role key, no user data); never served from cache. */
export async function GET() {
  await connection();
  const env = publicEnv(); const started = Date.now();
  const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false }, global: { fetch: (i, init) => fetch(i, { ...init, cache: "no-store", signal: AbortSignal.timeout(3000) }) } });
  const { error } = await db.from("collections").select("id", { head: true }).limit(1);
  return NextResponse.json({ status: error ? "degraded" : "ok", db: error ? "down" : "up", ms: Date.now() - started }, { status: error ? 503 : 200, headers: { "cache-control": "no-store" } });
}