export async function post<T = Record<string, unknown>>(path: string, body: unknown, method = "POST"): Promise<{ ok: boolean; status: number; data: T & { error?: string; issues?: { path: string; message: string }[] } }> {
  const res = await fetch(path, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body), credentials: "same-origin" });
  return { ok: res.ok, status: res.status, data: await res.json().catch(() => ({})) };
}
export const errorText = (d: { error?: string; issues?: { path: string; message: string }[] }): string => {
  if (d.issues?.length) return d.issues.map((i) => `${i.path ? i.path + ": " : ""}${i.message}`).join(". ");
  return ({
    invalid_credentials: "Email or password is incorrect.", email_not_confirmed: "Please confirm your email first — check your inbox.",
    too_many_requests: "Too many attempts. Please wait a minute and try again.", weak_password: "That password is too weak or unchanged.",
    same_password: "Choose a password different from your current one.", unauthenticated: "Please sign in again.",
    invalid_or_expired_otp_token: "That verification code is invalid or expired. Please request a new OTP.",
    otp_token_already_used: "That verification session was already used. Please request a new OTP.",
    otp_provider_not_configured: "Mobile verification is currently unavailable. Please try again shortly.",
    otp_verification_unavailable: "Could not reach the verification service. Please check your connection and try again.",
    phone_already_linked: "This mobile number is already linked to another RICHCO account.",
    phone_already_registered: "An account with this mobile number already exists. Please try signing in again.",
    session_creation_failed: "We verified your number, but couldn’t start your session. Please try again.",
  } as Record<string, string>)[d.error ?? ""] ?? "Something went wrong. Please try again.";
};