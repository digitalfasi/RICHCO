"use client";

import Link from "next/link";
import { useState } from "react";
import { errorText, post } from "./api";

export function ResetPasswordForm({ hasSession }: { hasSession: boolean }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  if (!hasSession) return <p>This reset link is invalid or has expired. <Link href="/account" style={{ textDecoration: "underline" }}>Request a new one</Link>.</p>;
  return (
    <form className="formCard" style={{ maxWidth: 460, margin: "0 auto" }} onSubmit={async (e) => {
      e.preventDefault(); setBusy(true);
      const f = new FormData(e.currentTarget);
      if (f.get("password") !== f.get("confirm")) { setBusy(false); return setMsg({ ok: false, text: "The passwords don’t match." }); }
      const r = await post("/api/auth/reset-password", { password: f.get("password") });
      setBusy(false);
      setMsg(r.ok ? { ok: true, text: "Password updated. You are signed in on this device only; other devices were signed out." } : { ok: false, text: errorText(r.data) });
    }}>
      <div className="field"><label htmlFor="rp-pass">New password</label><input id="rp-pass" name="password" type="password" required minLength={10} autoComplete="new-password" placeholder="10+ characters, upper, lower, digit" /></div>
      <div className="field"><label htmlFor="rp-conf">Confirm password</label><input id="rp-conf" name="confirm" type="password" required minLength={10} autoComplete="new-password" /></div>
      <button className="btn btnDark" type="submit" disabled={busy}>{busy ? "PLEASE WAIT…" : "UPDATE PASSWORD"}</button>
      {msg && <p role="status" style={{ marginTop: 12, fontSize: 13, color: msg.ok ? "#1d6b3a" : "#b3261e" }}>{msg.text} {msg.ok && <Link href="/account" style={{ textDecoration: "underline" }}>Go to your account</Link>}</p>}
    </form>
  );
}