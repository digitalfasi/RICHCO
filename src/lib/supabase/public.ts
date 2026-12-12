import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { publicEnv } from "@/lib/env";

export const CMS_TAG = "cms";

/**
 * Public reads are cached in Next's data cache under one tag and refreshed (a) every 60s as a safety net and
 * (b) immediately when Admin/Staff save anything (revalidateTag(CMS_TAG, { expire: 0 })). Responses contain published data only.
 */
const taggedFetch: typeof fetch = (input, init) =>
  fetch(input, { ...init, next: { tags: [CMS_TAG], revalidate: 60 } } as RequestInit);

/** Cookie-less anon client for public catalogue/content reads (RLS limits it to published data). */
export function createPublicClient() {
  const env = publicEnv();
  return createClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: taggedFetch },
  });
}