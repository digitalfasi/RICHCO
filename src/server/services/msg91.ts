import "server-only";
import { createHash, randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { dbError, HttpError } from "../http";
import { errInfo, log } from "../log";

export const MSG91_VERIFY_URL = "https://api.msg91.com/api/v5/widget/verifyAccessToken";
export const INTERNAL_PHONE_EMAIL_DOMAIN = "phone.richco.invalid";
const E164_REGEX = /^\+[1-9][0-9]{6,14}$/;
const OTP_TOKEN_TTL_MS = 20 * 60_000;

export function internalPhoneEmail(tag: string = randomUUID()): string {
  return `phone+${tag}@${INTERNAL_PHONE_EMAIL_DOMAIN}`;
}

export function isInternalPhoneEmail(email: string | null | undefined): boolean {
  return typeof email === "string" && email.toLowerCase().endsWith(`@${INTERNAL_PHONE_EMAIL_DOMAIN}`);
}

export function maskInternalEmail(email: string | null | undefined): string | null {
  if (!email || isInternalPhoneEmail(email)) return null;
  return email;
}

/** Normalizes a phone string returned by MSG91 into strict E.164 (+<country><number>). */
export function normalizeMsg91Phone(raw: string): string | null {
  const cleaned = raw.trim().replace(/[\s().-]/g, "");
  if (!cleaned) return null;
  const withPlus = cleaned.startsWith("+")
    ? cleaned
    : cleaned.startsWith("00")
      ? `+${cleaned.slice(2)}`
      : `+${cleaned}`;
  return E164_REGEX.test(withPlus) ? withPlus : null;
}

/** Extracts the verified mobile number from MSG91's verifyAccessToken response payload. */
export function extractVerifiedPhone(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as Record<string, unknown>;
  const status = String(record.type ?? record.status ?? "").toLowerCase();
  if (status !== "success") return null;

  const data = record.data && typeof record.data === "object" ? (record.data as Record<string, unknown>) : null;
  const candidates = [data?.mobile, data?.identifier, data?.phone, record.message];
  for (const c of candidates) {
    if (typeof c !== "string") continue;
    // Only accept strings that are purely phone-like (digits, optional leading +, separators).
    if (!/^\+?[0-9\s().-]{7,20}$/.test(c.trim())) continue;
    const e164 = normalizeMsg91Phone(c);
    if (e164) return e164;
  }
  return null;
}

export function hashOtpToken(accessToken: string): string {
  return createHash("sha256").update(accessToken).digest("hex");
}

function msg91AuthKey(): string {
  const key = process.env.MSG91_AUTHKEY?.trim();
  if (!key) throw new HttpError(503, "otp_provider_not_configured");
  return key;
}

export interface Msg91VerifyDeps {
  fetchFn?: typeof fetch;
  authKey?: string;
  verifyUrl?: string;
}

/**
 * Independently verifies a browser MSG91 OTP Widget access token with MSG91's server API.
 * Never trusts a phone number sent by the browser; returns the E.164 phone confirmed by MSG91.
 */
export async function verifyMsg91AccessToken(accessToken: string, deps: Msg91VerifyDeps = {}): Promise<string> {
  const authkey = deps.authKey ?? msg91AuthKey();
  const fetchFn = deps.fetchFn ?? fetch;
  const url = deps.verifyUrl ?? MSG91_VERIFY_URL;

  let res: Response;
  try {
    res = await fetchFn(url, {
      method: "POST",
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
      headers: {
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({ authkey, "access-token": accessToken }),
    });
  } catch (e) {
    log("warn", "msg91_verify_network_error", errInfo(e));
    throw new HttpError(502, "otp_verification_unavailable");
  }

  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }

  if (!res.ok) {
    log("warn", "msg91_verify_http_error", { status: res.status });
    throw new HttpError(res.status >= 500 ? 502 : 401, res.status >= 500 ? "otp_verification_unavailable" : "invalid_or_expired_otp_token");
  }

  const phoneE164 = extractVerifiedPhone(body);
  if (!phoneE164) {
    throw new HttpError(401, "invalid_or_expired_otp_token");
  }
  return phoneE164;
}

/**
 * Atomically records a consumed MSG91 access token hash in public.otp_consumed_tokens.
 * Rejects replayed tokens with 401 otp_token_already_used.
 */
export async function consumeOtpToken(
  admin: SupabaseClient<Database>,
  accessToken: string,
  phoneE164: string,
  nowMs = Date.now(),
): Promise<void> {
  const tokenHash = hashOtpToken(accessToken);
  const expiresAt = new Date(nowMs + OTP_TOKEN_TTL_MS).toISOString();
  const { error } = await admin.from("otp_consumed_tokens").insert({
    token_hash: tokenHash,
    phone_e164: phoneE164,
    expires_at: expiresAt,
  });
  if (error) {
    if (error.code === "23505") throw new HttpError(401, "otp_token_already_used");
    throw dbError(error);
  }
}
