"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { adminApi } from "./api";

export function LoginForm({ denied }: { denied: boolean }) {
  const router = useRouter(); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(denied ? "This account does not have admin access." : null);
  return (
    <main><form className="adm-login" style={{ textAlign: "left" }} onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setErr(null);
      const f = new FormData(e.currentTarget);
      const r = await adminApi("/api/auth/login", { json: { email: f.get("email"), password: f.get("password") } });
      if (!r.ok) { setBusy(false); return setErr(r.status === 429 ? "Too many attempts. Wait a minute." : r.data?.error === "email_not_confirmed" ? "Please confirm your email first." : "Email or password is incorrect."); }
      router.replace("/admin"); router.refresh();
    }}>
      <div className="adm-brand" style={{ padding: 0, color: "#171513", marginBottom: 18 }}>RICHCO<small>ADMIN CONSOLE</small></div>
      <h1>Sign in</h1><p style={{ color: "var(--a-muted)", marginTop: 2 }}>Staff and administrators only.</p>
      {err && <div className="adm-box bad" role="alert" style={{ marginTop: 14 }}>{err}</div>}
      <div className="adm-field" style={{ marginTop: 16 }}><label htmlFor="e">Email</label><input id="e" name="email" type="email" required autoComplete="username" /></div>
      <div className="adm-field"><label htmlFor="p">Password</label><input id="p" name="password" type="password" required autoComplete="current-password" /></div>
      <button className="adm-btn" style={{ width: "100%" }} disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
    </form></main>
  );
}