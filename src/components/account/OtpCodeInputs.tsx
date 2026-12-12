"use client";

import { useEffect, useRef } from "react";

interface OtpCodeInputsProps {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  autoFocus?: boolean;
  onComplete?: (code: string) => void;
}

/** Four separate accessible OTP digit inputs with auto-focus, backspace navigation, and paste support. */
export function OtpCodeInputs({ value, onChange, disabled, autoFocus = true, onComplete }: OtpCodeInputsProps) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: 4 }, (_, i) => value[i] ?? "");

  useEffect(() => {
    if (autoFocus) refs.current[0]?.focus();
  }, [autoFocus]);

  function commit(nextDigits: string[]) {
    const joined = nextDigits.join("").slice(0, 4);
    onChange(joined);
    if (joined.length === 4 && onComplete) onComplete(joined);
  }

  function handleChange(index: number, raw: string) {
    const clean = raw.replace(/\D/g, "");
    if (!clean) {
      const next = [...digits];
      next[index] = "";
      commit(next);
      return;
    }
    if (clean.length > 1) {
      const pasted = clean.slice(0, 4).split("");
      const next = Array.from({ length: 4 }, (_, i) => pasted[i] ?? digits[i] ?? "");
      commit(next);
      refs.current[Math.min(clean.length, 3)]?.focus();
      return;
    }
    const next = [...digits];
    next[index] = clean;
    commit(next);
    if (index < 3) refs.current[index + 1]?.focus();
  }

  function handleKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      e.preventDefault();
      const next = [...digits];
      next[index - 1] = "";
      commit(next);
      refs.current[index - 1]?.focus();
    } else if (e.key === "ArrowLeft" && index > 0) {
      refs.current[index - 1]?.focus();
    } else if (e.key === "ArrowRight" && index < 3) {
      refs.current[index + 1]?.focus();
    }
  }

  function handlePaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 4);
    if (!pasted) return;
    e.preventDefault();
    const next = Array.from({ length: 4 }, (_, i) => pasted[i] ?? "");
    commit(next);
    refs.current[Math.min(pasted.length, 3)]?.focus();
  }

  return (
    <div className="otpDigits" role="group" aria-label="4-digit verification code">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => { refs.current[i] = el; }}
          className="otpDigit"
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          maxLength={4}
          aria-label={`OTP digit ${i + 1} of 4`}
          value={d}
          disabled={disabled}
          onChange={(e) => handleChange(i, e.target.value)}
          onKeyDown={(e) => handleKeyDown(i, e)}
          onPaste={handlePaste}
        />
      ))}
    </div>
  );
}
