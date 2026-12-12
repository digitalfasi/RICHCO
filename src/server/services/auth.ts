import "server-only";
import { errInfo, log } from "../log";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { clearPending, mergeGuest, readPending, setPending, type MergeResult } from "../guest";
import { dbError, HttpError } from "../http";
import { allow } from "../ratelimit";
import type { Db } from "../repositories/db";
import { consumeOtpToken, internalPhoneEmail, isInternalPhoneEmail, verifyMsg91AccessToken } from "./msg91";

export const password = z.string().min(10, "at least 10 characters").max(72)
  .regex(/[a-z]/, "needs a lowercase letter").regex(/[A-Z]/, "needs an uppercase letter").regex(/[0-9]/, "needs a digit");
export const credentials = z.object({ email: z.string().trim().toLowerCase().email().max(254), password: z.string().min(1).max(72) });
export const registration = z.object({ email: z.string().trim().toLowerCase().email().max(254), password, fullName: z.string().trim().min(1).max(200) });
export const otpTokenInput = z.object({ accessToken: z.string().trim().min(10).max(4096) });
export const legacyLinkInput = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(72),
  accessToken: z.string().trim().min(10).max(4096),
});

const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");

/** Current browser session's guest id (verified by Supabase), if the visitor is an anonymous guest. */
async function currentGuestId(): Promise<string | null> {
  const db = await createClient();
  const { data } = await db.auth.getUser();
  return data.user?.is_anonymous ? data.user.id : null;
}

/** Runs the merge for the freshly authenticated user; failure never blocks sign-in (it is retried via the signed pending cookie). */
async function migrateGuest(guestId: string | null, userId: string): Promise<MergeResult | "retry" | null> {
  const id = guestId ?? (await readPending());
  if (!id) return null;
  try { return await mergeGuest(id, userId); } catch (e) {
    log("error", "guest_merge_failed", errInfo(e));
    return "retry";
  }
}

export async function register(input: z.infer<typeof registration>) {
  const db = await createClient();
  const { error } = await db.auth.signUp({ email: input.email, password: input.password, options: { data: { full_name: input.fullName }, emailRedirectTo: `${siteUrl()}/account` } });
  if (error && error.status && error.status >= 500) throw new Error(error.message);
  if (error && /password/i.test(error.message)) throw new HttpError(422, "weak_password");
  // identical response whether or not the address already exists (no account enumeration)
  return { ok: true };
}

export async function login(input: z.infer<typeof credentials>) {
  const guestId = await currentGuestId();
  if (guestId) await setPending(guestId);          // survives a failed merge so it can be retried
  const db = await createClient();
  const { data, error } = await db.auth.signInWithPassword(input);
  if (error || !data.user) {
    if (error?.code === "email_not_confirmed") throw new HttpError(403, "email_not_confirmed");
    throw new HttpError(401, "invalid_credentials");   // same answer for unknown email and wrong password
  }
  return { ok: true, merge: await migrateGuest(guestId, data.user.id) };
}

export async function logout() {
  const db = await createClient();
  await db.auth.signOut();
  await clearPending();
  return { ok: true };
}

export async function forgotPassword(email: string) {
  const db = await createClient();
  await db.auth.resetPasswordForEmail(email, { redirectTo: `${siteUrl()}/account/reset-password` });
  return { ok: true };   // always the same answer
}

export async function resetPassword(newPassword: string) {
  const db = await createClient();
  const { data } = await db.auth.getUser();
  if (!data.user || data.user.is_anonymous) throw new HttpError(401, "unauthenticated");
  const { error } = await db.auth.updateUser({ password: newPassword });
  if (error) throw new HttpError(error.code === "same_password" ? 422 : 422, error.code === "same_password" ? "same_password" : "weak_password");
  await db.auth.signOut({ scope: "others" });      // revoke every other session after a password change
  return { ok: true };
}

/** Email-link verification (signup confirmation / password recovery): server-side OTP exchange, then guest merge. */
export async function confirmEmail(tokenHash: string, type: "signup" | "recovery" | "email") {
  const guestId = await currentGuestId();
  const db = await createClient();
  const { data, error } = await db.auth.verifyOtp({ type, token_hash: tokenHash });
  if (error || !data.user) throw new HttpError(400, "invalid_or_expired_link");
  if (type !== "recovery") await migrateGuest(guestId, data.user.id);
  return { userId: data.user.id };
}

const OTP_PHONE_LIMIT_PER_15M = 5;
const OTP_PHONE_WINDOW_MS = 15 * 60_000;

async function enforceOtpPhoneLimit(phoneE164: string): Promise<void> {
  if (!(await allow(`otp-phone:${phoneE164}`, OTP_PHONE_LIMIT_PER_15M, OTP_PHONE_WINDOW_MS))) {
    throw new HttpError(429, "too_many_requests");
  }
}

async function findVerifiedByPhone(admin: Db, phoneE164: string) {
  const { data, error } = await admin.rpc("find_verified_user_by_phone", { p_phone_e164: phoneE164 });
  if (error) throw dbError(error);
  return Array.isArray(data) && data.length > 0 ? data[0] : null;
}

async function syncVerifiedProfilePhone(admin: Db, userId: string, phoneE164: string): Promise<void> {
  const { error } = await admin
    .from("profiles")
    .update({ phone: phoneE164, phone_e164: phoneE164, phone_verified_at: new Date().toISOString() })
    .eq("id", userId);
  if (error) {
    if (error.code === "23505") throw new HttpError(409, "phone_already_linked");
    throw dbError(error);
  }
}

/**
 * Verifies a browser MSG91 OTP access token, resolves or provisions the customer in Supabase Auth,
 * mints a real SSR session via admin.generateLink() + verifyOtp(), and migrates any guest cart/wishlist.
 */
export async function loginWithMsg91Otp(input: z.infer<typeof otpTokenInput>) {
  const phoneE164 = await verifyMsg91AccessToken(input.accessToken);
  await enforceOtpPhoneLimit(phoneE164);

  const admin = createAdminClient() as unknown as Db;
  await consumeOtpToken(admin, input.accessToken, phoneE164);

  let existing = await findVerifiedByPhone(admin, phoneE164);
  let isNewUser = false;
  let userId: string;
  let emailForLink: string;

  if (existing) {
    if (!existing.email_confirmed && existing.email && !isInternalPhoneEmail(existing.email)) {
      throw new HttpError(403, "email_not_confirmed");
    }
    userId = existing.user_id;
    if (existing.email) {
      emailForLink = existing.email;
    } else {
      emailForLink = internalPhoneEmail(userId);
      const { error: updErr } = await admin.auth.admin.updateUserById(userId, { email: emailForLink, email_confirm: true });
      if (updErr) throw new HttpError(500, "session_creation_failed");
    }
    await admin
      .from("profiles")
      .update({ phone: phoneE164, phone_e164: phoneE164, phone_verified_at: new Date().toISOString() })
      .eq("id", userId)
      .is("phone_verified_at", null);
  } else {
    const alias = internalPhoneEmail();
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      phone: phoneE164,
      phone_confirm: true,
      email: alias,
      email_confirm: true,
      user_metadata: { auth_method: "msg91_otp" },
    });
    if (createErr || !created.user) {
      // Handle concurrent signup race for the same phone number.
      existing = await findVerifiedByPhone(admin, phoneE164);
      if (!existing || !existing.email) throw new HttpError(409, "phone_already_registered");
      userId = existing.user_id;
      emailForLink = existing.email;
    } else {
      isNewUser = true;
      userId = created.user.id;
      emailForLink = alias;
      await syncVerifiedProfilePhone(admin, userId, phoneE164);
    }
  }

  // Capture any anonymous guest session BEFORE verifyOtp() replaces the SSR session cookie.
  const guestId = await currentGuestId();
  if (guestId) await setPending(guestId);

  const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email: emailForLink,
  });
  if (linkErr || !linkData?.properties?.hashed_token) {
    log("error", "otp_session_link_failed", { userId, err: linkErr?.message ?? "missing_token" });
    throw new HttpError(500, "session_creation_failed");
  }

  const db = await createClient();
  const { data: sessData, error: sessErr } = await db.auth.verifyOtp({
    token_hash: linkData.properties.hashed_token,
    type: "magiclink",
  });
  if (sessErr || !sessData.user || !sessData.session) {
    log("error", "otp_session_verify_failed", { userId, err: sessErr?.message ?? "missing_session" });
    throw new HttpError(500, "session_creation_failed");
  }

  return { ok: true, isNewUser, merge: await migrateGuest(guestId, sessData.user.id) };
}

/** Links a verified MSG91 phone number to an already-authenticated customer account. */
export async function linkPhoneToAuthenticatedUser(userId: string, accessToken: string) {
  const phoneE164 = await verifyMsg91AccessToken(accessToken);
  await enforceOtpPhoneLimit(phoneE164);

  const admin = createAdminClient() as unknown as Db;
  await consumeOtpToken(admin, accessToken, phoneE164);

  const existing = await findVerifiedByPhone(admin, phoneE164);
  if (existing && existing.user_id !== userId) {
    throw new HttpError(409, "phone_already_linked");
  }

  const { error: authUpdErr } = await admin.auth.admin.updateUserById(userId, {
    phone: phoneE164,
    phone_confirm: true,
  });
  if (authUpdErr) {
    if (/already|exists|duplicate/i.test(authUpdErr.message)) throw new HttpError(409, "phone_already_linked");
    throw new HttpError(500, "phone_link_failed");
  }

  await syncVerifiedProfilePhone(admin, userId, phoneE164);
  return { ok: true, phone: phoneE164 };
}

/**
 * One-time legacy account linking: proves ownership via existing email + password,
 * verifies the new mobile number via MSG91, binds it to that existing user, and migrates guest data.
 */
export async function linkLegacyAccountWithOtp(input: z.infer<typeof legacyLinkInput>) {
  const guestId = await currentGuestId();
  if (guestId) await setPending(guestId);

  const db = await createClient();
  const { data, error } = await db.auth.signInWithPassword({ email: input.email, password: input.password });
  if (error || !data.user || data.user.is_anonymous) {
    if (error?.code === "email_not_confirmed") throw new HttpError(403, "email_not_confirmed");
    throw new HttpError(401, "invalid_credentials");
  }

  const linked = await linkPhoneToAuthenticatedUser(data.user.id, input.accessToken);
  const merge = await migrateGuest(guestId, data.user.id);
  return { ok: true, phone: linked.phone, merge };
}