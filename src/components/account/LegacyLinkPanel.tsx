"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useStore } from "../StoreProvider";
import { errorText, post } from "./api";
import { OtpCodeInputs } from "./OtpCodeInputs";
import { COUNTRY_CODES, useMsg91Otp, validatePhoneInput } from "./useMsg91Otp";

/**
 * Mobile-only verification & linking panel.
 * When authenticated, binds the verified mobile number via POST /api/account/phone/link.
 * When signed out, authenticates via POST /api/auth/otp/verify without exposing email/password fields.
 */
export function LegacyLinkPanel({ authenticated = false }: { authenticated?: boolean }) {
  const router = useRouter();
  const { refresh, toast } = useStore();
  const otp = useMsg91Otp();

  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [countryCode, setCountryCode] = useState("91");
  const [phoneInput, setPhoneInput] = useState("");
  const [target, setTarget] = useState<{ identifier: string; masked: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function handleSendOtp(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const check = validatePhoneInput(countryCode, phoneInput);
    if (!check.ok) {
      setMsg({ ok: false, text: check.error });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      await otp.sendOtp(check.identifier);
      setTarget({ identifier: check.identifier, masked: check.masked });
      setCode("");
      setStep("otp");
      setMsg({ ok: true, text: `We sent a 4-digit code to ${check.masked}.` });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Could not send OTP. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  async function submitLink(enteredCode: string) {
    if (busy || enteredCode.length !== 4) return;
    setBusy(true);
    setMsg(null);
    try {
      const accessToken = await otp.verifyOtpCode(enteredCode);
      const endpoint = authenticated ? "/api/account/phone/link" : "/api/auth/otp/verify";
      const r = await post<{ ok: boolean; phone?: string }>(endpoint, { accessToken });
      if (!r.ok) {
        setMsg({ ok: false, text: errorText(r.data) });
        return;
      }
      await refresh();
      toast(authenticated ? "Mobile number linked" : "Signed in");
      router.push("/account");
      router.refresh();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Network error. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifySubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (code.length !== 4) {
      setMsg({ ok: false, text: "Please enter the 4-digit verification code." });
      return;
    }
    await submitLink(code);
  }

  async function handleResend() {
    if (!target || busy) return;
    setBusy(true);
    setMsg(null);
    try {
      await otp.resendOtp(target.identifier);
      setCode("");
      setMsg({ ok: true, text: `A new 4-digit code was sent to ${target.masked}.` });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Could not resend OTP." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="otpPanelBody">
      <div className="kicker">MOBILE VERIFICATION</div>
      <h1 className="otpHeading">Link mobile.</h1>
      <p className="otpSub">
        Enter your mobile number and verify with a 4-digit OTP to link it to your RICHCO account.
      </p>

      {step === "phone" && (
        <form onSubmit={handleSendOtp} noValidate>
          <div className="otpField">
            <label htmlFor="lg-phone">Mobile number to link</label>
            <div className="otpPhoneRow">
              <select
                aria-label="Country code"
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value)}
                disabled={busy}
              >
                {COUNTRY_CODES.map((c) => (
                  <option key={c.code} value={c.code}>{c.label}</option>
                ))}
              </select>
              <input
                id="lg-phone"
                name="phone"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                placeholder={countryCode === "91" ? "98765 43210" : "Mobile number"}
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                disabled={busy}
                required
              />
            </div>
          </div>

          <button className="btn btnDark otpSubmit" type="submit" disabled={busy}>
            {busy ? "SENDING OTP…" : "SEND VERIFICATION CODE"}
          </button>

          {msg && (
            <p className={`otpMsg ${msg.ok ? "ok" : "err"}`} role={msg.ok ? "status" : "alert"}>
              {msg.text}
            </p>
          )}
        </form>
      )}

      {step === "otp" && (
        <form onSubmit={handleVerifySubmit} noValidate>
          <div className="otpEditRow">
            <span>{target?.masked}</span>
            <button
              type="button"
              className="otpTextBtn"
              onClick={() => { otp.resetTimer(); setCode(""); setMsg(null); setStep("phone"); }}
              disabled={busy}
            >
              Edit number
            </button>
          </div>

          <OtpCodeInputs
            value={code}
            onChange={setCode}
            disabled={busy}
            onComplete={(filled) => { void submitLink(filled); }}
          />

          <button className="btn btnDark otpSubmit" type="submit" disabled={busy || code.length !== 4}>
            {busy ? "VERIFYING…" : "VERIFY & LINK MOBILE"}
          </button>

          <div className="otpResendRow">
            {otp.cooldown > 0 ? (
              <span className="otpMuted">Resend OTP in {otp.cooldown}s</span>
            ) : otp.resendsRemaining > 0 ? (
              <button type="button" className="otpTextBtn" onClick={handleResend} disabled={busy}>
                Resend OTP ({otp.resendsRemaining} left)
              </button>
            ) : (
              <span className="otpMuted">Resend limit reached</span>
            )}
          </div>

          {msg && (
            <p className={`otpMsg ${msg.ok ? "ok" : "err"}`} role={msg.ok ? "status" : "alert"}>
              {msg.text}
            </p>
          )}
        </form>
      )}

      <div className="otpLegacyBox">
        <Link href="/account">{authenticated ? "← Back to account" : "← Back to mobile sign-in"}</Link>
      </div>
    </div>
  );
}
