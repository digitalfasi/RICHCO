"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Img } from "../Img";
import { useStore } from "../StoreProvider";
import { errorText, post } from "./api";
import { OtpCodeInputs } from "./OtpCodeInputs";
import { COUNTRY_CODES, useMsg91Otp, validatePhoneInput } from "./useMsg91Otp";

type Step = "phone" | "otp" | "done";

/** Minimal editorial mobile-number + 4-digit MSG91 OTP login experience. */
export function AuthPanel({ nextPath }: { nextPath?: string }) {
  const router = useRouter();
  const { refresh, toast } = useStore();
  const otp = useMsg91Otp();

  const [step, setStep] = useState<Step>("phone");
  const [countryCode, setCountryCode] = useState("91");
  const [phoneInput, setPhoneInput] = useState("");
  const [verifiedTarget, setVerifiedTarget] = useState<{ identifier: string; masked: string } | null>(null);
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
      setVerifiedTarget({ identifier: check.identifier, masked: check.masked });
      setCode("");
      setStep("otp");
      setMsg({ ok: true, text: `We sent a 4-digit code to ${check.masked}.` });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Could not send OTP. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  async function submitOtpCode(enteredCode: string) {
    if (busy || enteredCode.length !== 4) return;
    setBusy(true);
    setMsg(null);
    try {
      const accessToken = await otp.verifyOtpCode(enteredCode);
      const r = await post<{ ok: boolean; isNewUser?: boolean }>("/api/auth/otp/verify", { accessToken });
      if (!r.ok) {
        setMsg({ ok: false, text: errorText(r.data) });
        return;
      }
      setStep("done");
      setMsg({ ok: true, text: r.data.isNewUser ? "Welcome to RICHCO. Signing you in…" : "Verified. Signing you in…" });
      await refresh();
      toast(r.data.isNewUser ? "Welcome to RICHCO" : "Signed in");
      if (nextPath) router.push(nextPath);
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
    await submitOtpCode(code);
  }

  async function handleResend() {
    if (!verifiedTarget || busy) return;
    setBusy(true);
    setMsg(null);
    try {
      await otp.resendOtp(verifiedTarget.identifier);
      setCode("");
      setMsg({ ok: true, text: `A new 4-digit code was sent to ${verifiedTarget.masked}.` });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Could not resend OTP." });
    } finally {
      setBusy(false);
    }
  }

  function handleEditNumber() {
    otp.resetTimer();
    setCode("");
    setMsg(null);
    setStep("phone");
  }

  return (
    <div className="otpCardWrap">
      <div className="otpCard">
        <div className="otpBrandHead">
          <Img name="richco-wordmark.png" alt="RICHCO" className="otpBrandLogo" priority />
          <div className="otpKicker">YOUR FOOTWEAR, YOUR SPACE</div>
        </div>

        <h1 className="otpHeading">{step === "otp" ? "Verify mobile." : "Good to have you here."}</h1>
        <p className="otpSub">
          {step === "otp" && verifiedTarget
            ? `Enter the 4-digit code sent to ${verifiedTarget.masked}.`
            : "Sign in or create an account with your mobile number."}
        </p>

        {step === "phone" && (
          <form onSubmit={handleSendOtp} noValidate>
            <div className="otpField">
              <label htmlFor="otp-phone">Mobile number</label>
              <div className="otpUnderlineRow">
                <select
                  aria-label="Country code"
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value)}
                  disabled={busy}
                >
                  {COUNTRY_CODES.map((c) => (
                    <option key={c.code} value={c.code}>+{c.code}</option>
                  ))}
                </select>
                <input
                  id="otp-phone"
                  name="phone"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  placeholder={countryCode === "91" ? "Enter 10-digit number" : "Enter mobile number"}
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  disabled={busy}
                  required
                />
              </div>
            </div>

            <button className="btn btnDark otpSubmit" type="submit" disabled={busy}>
              {busy ? "SENDING OTP…" : "SEND OTP →"}
            </button>

            {msg && (
              <p className={`otpMsg ${msg.ok ? "ok" : "err"}`} role={msg.ok ? "status" : "alert"}>
                {msg.text}
              </p>
            )}

            <p className="otpTerms">
              By continuing, you agree to our{" "}
              <Link href="/policies">Privacy Policy</Link>.
            </p>
          </form>
        )}

        {step === "otp" && (
          <form onSubmit={handleVerifySubmit} noValidate>
            <div className="otpEditRow">
              <span>{verifiedTarget?.masked}</span>
              <button type="button" className="otpTextBtn" onClick={handleEditNumber} disabled={busy}>
                Edit number
              </button>
            </div>

            <OtpCodeInputs
              value={code}
              onChange={setCode}
              disabled={busy}
              onComplete={(filled) => { void submitOtpCode(filled); }}
            />

            <button className="btn btnDark otpSubmit" type="submit" disabled={busy || code.length !== 4}>
              {busy ? "VERIFYING…" : "VERIFY & CONTINUE →"}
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

        {step === "done" && (
          <p className="otpMsg ok" role="status">
            {msg?.text ?? "Verified. Signing you in…"}
          </p>
        )}

        <div className="otpSecurityNote">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 3l7 3v5c0 4.6-3 8.8-7 10-4-1.2-7-5.4-7-10V6l7-3z" />
            <path d="M9.5 12l1.8 1.8 3.5-3.6" />
          </svg>
          <span>Your details stay private and secure.</span>
        </div>

        <div className="otpLegacyBox">
          <Link href="/account/link-phone">Have an existing account? Link your mobile number.</Link>
        </div>
      </div>

      <Link href="/shop/all" className="otpBackLink">← BACK TO SHOP</Link>
    </div>
  );
}
