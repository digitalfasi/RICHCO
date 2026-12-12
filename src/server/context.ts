import "server-only";
import { draftMode } from "next/headers";
import { createPublicClient } from "@/lib/supabase/public";
import { createClient } from "@/lib/supabase/server";
import type { Db } from "./repositories/db";

/**
 * Storefront data context. Normal visitors read through the anonymous client (published rows only, ISR-cacheable).
 * With Next draft mode enabled (staff only, see /api/preview) reads go through the staff session so drafts are visible.
 */
export async function contentContext(): Promise<{ db: Db; preview: boolean }> {
  const preview = (await draftMode()).isEnabled;
  return { db: preview ? await createClient() : (createPublicClient() as unknown as Db), preview };
}