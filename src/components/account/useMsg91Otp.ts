"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const MSG91_SCRIPT_SRC = "https://verify.msg91.com/otp-provider.js";
const DEFAULT_WIDGET_ID = "366c64653771313731303933";
export const OTP_LENGTH = 4;
export const RESEND_COOLDOWN_SEC = 10;
export const MAX_RESENDS = 2;

export const COUNTRY_CODES = [
  { code: "91", label: "+91 (IN)" },
  { code: "1", label: "+1 (US/CA)" },
  { code: "44", label: "+44 (UK)" },
  { code: "971", label: "+971 (UAE)" },
  { code: "65", label: "+65 (SG)" },
  { code: "61", label: "+61 (AU)" },
] as const;

type Msg91Cb = (data: unknown) => void;
declare global {
  interface Window {
    initSendOTP?: (config: Record<string, unknown>) => void;
    sendOtp?: (identifier: string, success?: Msg91Cb, failure?: Msg91Cb) => void;
    verifyOtp?: (otp: number | string, success?: Msg91Cb, failure?: Msg91Cb) => void;
    retryOtp?: (channel: string | null, success?: Msg91Cb, failure?: Msg91Cb) => void;
  }
}

export function extractMsg91Token(data: unknown): string | null {
  if (typeof data === "string" && data.trim().length >= 10) return data.trim();
  if (!data || typeof data !== "object") return null;
  const r = data as Record<string, unknown>;
  const nested = r.data && typeof r.data === "object" ? (r.data as Record<string, unknown>) : null;
  const candidates = [r["access-token"], r.access_token, nested?.["access-token"], nested?.access_token, r.message];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim().length >= 10 && !/\s/.test(c.trim())) return c.trim();
  }
  return null;
}

export function mapMsg91Error(err: unknown, fallback: string): string {
  const raw = typeof err === "string" ? err : err && typeof err === "object" ? String((err as Record<string, unknown>).message ?? (err as Record<string, unknown>).error ?? "") : "";
  const lower = raw.toLowerCase();
  if (lower.includes("expired")) return "That OTP has expired. Please request a new code.";
  if (lower.includes("invalid") || lower.includes("wrong") || lower.includes("not match") || lower.includes("incorrect")) {
    return "The 4-digit code is incorrect. Please check and try again.";
  }
  if (lower.includes("limit") || lower.includes("retry") || lower.includes("too many")) {
    return "Maximum OTP attempts reached. Please wait a moment or edit your number.";
  }
  if (lower.includes("network") || lower.includes("failed to fetch")) {
    return "Network error while contacting the verification service. Please try again.";
  }
  return raw && raw.length < 140 ? raw : fallback;
}

export function validatePhoneInput(countryCode: string, localNumber: string): { ok: true; identifier: string; e164: string; masked: string } | { ok: false; error: string } {
  const cc = countryCode.replace(/\D/g, "");
  const digits = localNumber.replace(/\D/g, "");
  if (!cc) return { ok: false, error: "Please select a country code." };
  if (cc === "91") {
    if (!/^[6-9]\d{9}$/.test(digits)) return { ok: false, error: "Enter a valid 10-digit Indian mobile number." };
  } else if (digits.length < 7 || digits.length > 13) {
    return { ok: false, error: "Enter a valid mobile number." };
  }
  const identifier = `${cc}${digits}`;
  const masked = `+${cc} ${"•".repeat(Math.max(digits.length - 4, 2))}${digits.slice(-4)}`;
  return { ok: true, identifier, e164: `+${identifier}`, masked };
}

let scriptPromise: Promise<void> | null = null;

function ensureMsg91Script(widgetId: string, tokenAuth: string): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("browser_only"));
  if (window.sendOtp && window.verifyOtp) return Promise.resolve();

  const init = () => {
    if (!window.initSendOTP) throw new Error("widget_init_missing");
    const cfg: Record<string, unknown> = {
      widgetId,
      exposeMethods: true,
      success: () => undefined,
      failure: () => undefined,
    };
    if (tokenAuth) cfg.tokenAuth = tokenAuth;
    window.initSendOTP(cfg);
  };

  if (window.initSendOTP) {
    init();
    return Promise.resolve();
  }

  if (!scriptPromise) {
    scriptPromise = new Promise<void>((resolve, reject) => {
      const s = document.createElement("script");
      s.src = MSG91_SCRIPT_SRC;
      s.async = true;
      s.onload = () => {
        try {
          init();
          resolve();
        } catch (e) {
          scriptPromise = null;
          reject(e);
        }
      };
      s.onerror = () => {
        scriptPromise = null;
        reject(new Error("network_script_load_failed"));
      };
      document.body.appendChild(s);
    });
  }
  return scriptPromise;
}

export function useMsg91Otp() {
  const [cooldown, setCooldown] = useState(0);
  const [resendsUsed, setResendsUsed] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const widgetId = process.env.NEXT_PUBLIC_MSG91_WIDGET_ID?.trim() || DEFAULT_WIDGET_ID;
  const tokenAuth = process.env.NEXT_PUBLIC_MSG91_TOKEN_AUTH?.trim() || "";

  useEffect(() => {
    if (cooldown <= 0) {
      if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
      return;
    }
    if (!timerRef.current) {
      timerRef.current = setInterval(() => {
        setCooldown((c) => (c <= 1 ? 0 : c - 1));
      }, 1000);
    }
    return () => {
      if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
    };
  }, [cooldown]);

  const sendOtp = useCallback(async (identifier: string): Promise<void> => {
    await ensureMsg91Script(widgetId, tokenAuth);
    await new Promise<void>((resolve, reject) => {
      if (!window.sendOtp) return reject(new Error("OTP service unavailable."));
      window.sendOtp(
        identifier,
        () => resolve(),
        (err) => reject(new Error(mapMsg91Error(err, "Could not send OTP. Please check your number and try again."))),
      );
    });
    setResendsUsed(0);
    setCooldown(RESEND_COOLDOWN_SEC);
  }, [widgetId, tokenAuth]);

  const resendOtp = useCallback(async (identifier: string): Promise<void> => {
    if (resendsUsed >= MAX_RESENDS) throw new Error("Maximum resend attempts reached. Please edit your number to try again.");
    if (cooldown > 0) throw new Error(`Please wait ${cooldown}s before requesting another OTP.`);
    await ensureMsg91Script(widgetId, tokenAuth);
    await new Promise<void>((resolve, reject) => {
      if (window.retryOtp) {
        window.retryOtp(
          null,
          () => resolve(),
          (err) => reject(new Error(mapMsg91Error(err, "Could not resend OTP. Please try again."))),
        );
      } else if (window.sendOtp) {
        window.sendOtp(
          identifier,
          () => resolve(),
          (err) => reject(new Error(mapMsg91Error(err, "Could not resend OTP. Please try again."))),
        );
      } else {
        reject(new Error("OTP service unavailable."));
      }
    });
    setResendsUsed((n) => n + 1);
    setCooldown(RESEND_COOLDOWN_SEC);
  }, [cooldown, resendsUsed, tokenAuth, widgetId]);

  const verifyOtpCode = useCallback(async (code: string): Promise<string> => {
    await ensureMsg91Script(widgetId, tokenAuth);
    return new Promise<string>((resolve, reject) => {
      if (!window.verifyOtp) return reject(new Error("OTP verification unavailable."));
      window.verifyOtp(
        code,
        (data) => {
          const token = extractMsg91Token(data);
          if (!token) return reject(new Error("Verification did not return a valid token. Please try again."));
          resolve(token);
        },
        (err) => reject(new Error(mapMsg91Error(err, "Invalid or expired OTP. Please try again."))),
      );
    });
  }, [tokenAuth, widgetId]);

  const resetTimer = useCallback(() => {
    setCooldown(0);
    setResendsUsed(0);
  }, []);

  return {
    cooldown,
    resendsUsed,
    resendsRemaining: Math.max(0, MAX_RESENDS - resendsUsed),
    sendOtp,
    resendOtp,
    verifyOtpCode,
    resetTimer,
  };
}
