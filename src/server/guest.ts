import "server-only";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { TTL_SECONDS, decodePending, encodePending } from "./guest-token";

/**
 * Guest -> customer migration.
 * The guest id is NEVER taken from the request body: it comes from the verified Supabase session of the browser (anonymous user)
 * or from a server-signed "pending merge" cookie that lets a failed merge be retried safely on a later request.
 */
export const PENDING_COOKIE = "rc_guest_pending";
const secret = () => {
  const s = process.env.GUEST_MERGE_SECRET;
  if (!s || s.length < 16) throw new Error("GUEST_MERGE_SECRET is not configured");
  return s;
};

export async function setPending(guestId: string) {
  (await cookies()).set(PENDING_COOKIE, encodePending(secret(), guestId), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: TTL_SECONDS });
}
export async function clearPending() { (await cookies()).delete(PENDING_COOKIE); }
export async function readPending(): Promise<string | null> { return decodePending(secret(), (await cookies()).get(PENDING_COOKIE)?.value); }

export interface MergeResult { merged: number; capped: number; dropped: number; wishlist_added: number }

/** Atomic merge in SQL (service role). On success the guest user is deleted. Returns null if there was nothing valid to merge. */
export async function mergeGuest(guestId: string, userId: string): Promise<MergeResult | null> {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("merge_guest_into_user", { p_guest: guestId, p_user: userId });
  if (error) {
    if (error.code === "22023") { await clearPending(); return null; }   // not a guest / not a customer: nothing (more) to do
    throw new Error(`merge: ${error.message}`);
  }
  await admin.auth.admin.deleteUser(guestId).catch(() => undefined);      // best effort; rows are already moved
  await clearPending();
  return data as unknown as MergeResult;
}