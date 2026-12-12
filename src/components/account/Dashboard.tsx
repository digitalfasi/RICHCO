"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useStore } from "../StoreProvider";
import { errorText, post } from "./api";
import { OtpCodeInputs } from "./OtpCodeInputs";
import { COUNTRY_CODES, useMsg91Otp, validatePhoneInput } from "./useMsg91Otp";

export interface AddressRow { id: string; label: string | null; recipient_name: string; phone: string; line1: string; line2: string | null; city: string; state: string; postal_code: string; is_default: boolean }
interface Profile { full_name: string | null; phone: string | null; phone_e164?: string | null; phone_verified_at?: string | null; marketing_opt_in: boolean }

export function Dashboard({ email, profile, addresses: initial }: { email: string | null; profile: Profile; addresses: AddressRow[] }) {
  const router = useRouter();
  const { refresh, toast } = useStore();
  const otp = useMsg91Otp();
  const [addresses, setAddresses] = useState(initial);
  const [editing, setEditing] = useState<AddressRow | "new" | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [verifiedPhone, setVerifiedPhone] = useState<string | null>(profile.phone_verified_at ? (profile.phone_e164 ?? profile.phone) : null);
  const [phoneStep, setPhoneStep] = useState<"idle" | "input" | "otp">("idle");
  const [countryCode, setCountryCode] = useState("91");
  const [newPhone, setNewPhone] = useState("");
  const [target, setTarget] = useState<{ identifier: string; masked: string } | null>(null);
  const [code, setCode] = useState("");
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [phoneMsg, setPhoneMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const reload = async () => { const r = await fetch("/api/account/addresses", { cache: "no-store" }); if (r.ok) setAddresses((await r.json()).addresses); };

  async function saveProfile(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const r = await post("/api/account/profile", { full_name: f.get("full_name"), marketing_opt_in: f.get("marketing_opt_in") === "on" }, "PUT");
    toast(r.ok ? "Profile saved" : errorText(r.data));
  }

  async function sendPhoneOtp(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const check = validatePhoneInput(countryCode, newPhone);
    if (!check.ok) { setPhoneMsg({ ok: false, text: check.error }); return; }
    setPhoneBusy(true); setPhoneMsg(null);
    try {
      await otp.sendOtp(check.identifier);
      setTarget({ identifier: check.identifier, masked: check.masked });
      setCode("");
      setPhoneStep("otp");
      setPhoneMsg({ ok: true, text: `We sent a 4-digit code to ${check.masked}.` });
    } catch (error) {
      setPhoneMsg({ ok: false, text: error instanceof Error ? error.message : "Could not send OTP." });
    } finally { setPhoneBusy(false); }
  }

  async function verifyPhoneLink(enteredCode: string) {
    if (phoneBusy || enteredCode.length !== 4) return;
    setPhoneBusy(true); setPhoneMsg(null);
    try {
      const accessToken = await otp.verifyOtpCode(enteredCode);
      const r = await post<{ ok: boolean; phone?: string }>("/api/account/phone/link", { accessToken });
      if (!r.ok) { setPhoneMsg({ ok: false, text: errorText(r.data) }); return; }
      setVerifiedPhone(r.data.phone ?? null);
      setPhoneStep("idle");
      setNewPhone("");
      setCode("");
      otp.resetTimer();
      setPhoneMsg({ ok: true, text: "Mobile number verified and linked." });
      toast("Mobile number verified");
      router.refresh();
    } catch (error) {
      setPhoneMsg({ ok: false, text: error instanceof Error ? error.message : "Verification failed." });
    } finally { setPhoneBusy(false); }
  }

  async function saveAddress(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body = { label: f.get("label") || null, recipient_name: f.get("recipient_name"), phone: f.get("phone"), line1: f.get("line1"), line2: f.get("line2") || null, city: f.get("city"), state: f.get("state"), postal_code: f.get("postal_code"), is_default: f.get("is_default") === "on" };
    const r = editing === "new" ? await post("/api/account/addresses", body) : await post(`/api/account/addresses/${(editing as AddressRow).id}`, body, "PUT");
    if (!r.ok) return setErr(r.status === 422 && r.data.error === "constraint_violation" ? "Please check the phone number and 6-digit PIN code." : errorText(r.data));
    setErr(null); setEditing(null); await reload(); toast("Address saved");
  }

  async function remove(id: string) {
    const r = await post(`/api/account/addresses/${id}`, undefined, "DELETE");
    if (r.ok) { await reload(); toast("Address removed"); } else toast(errorText(r.data));
  }

  async function logout() {
    await post("/api/auth/logout", {});
    await refresh(); router.push("/account"); router.refresh();
  }

  const cur = editing && editing !== "new" ? editing : null;
  return (
    <section className="acctContainer">
      <div className="acctHeader">
        <div>
          <div className="kicker">RICHCO / ACCOUNT</div>
          <h1 className="acctTitle">{profile.full_name || "Your RICHCO"}</h1>
          <p className="acctIdentity">{email ?? verifiedPhone ?? "Mobile account"}</p>
        </div>
        <div className="acctHeaderActions">
          <nav className="acctQuickNav" aria-label="Account shortcuts">
            <Link className="acctPillLink" href="/account/orders" prefetch={false}>Order history →</Link>
            <Link className="acctPillLink" href="/wishlist">Saved footwear →</Link>
            <Link className="acctPillLink" href="/shop/all">Continue shopping →</Link>
          </nav>
          <button className="btn acctSignOut" onClick={logout}>SIGN OUT</button>
        </div>
      </div>

      <div className="acctGrid">
        <div className="acctCard">
          <div className="acctCardHead">
            <div>
              <div className="kicker">PROFILE</div>
              <h2>Your details.</h2>
            </div>
          </div>

          <form className="acctForm" onSubmit={saveProfile}>
            <div className="otpField" style={{ marginBottom: 12 }}>
              <label htmlFor="pf-name">Full name</label>
              <input id="pf-name" name="full_name" className="acctInput" required defaultValue={profile.full_name ?? ""} placeholder="Enter your full name" />
            </div>
            <label className="check" style={{ margin: "4px 0 14px" }}>
              <input type="checkbox" name="marketing_opt_in" defaultChecked={profile.marketing_opt_in} />
              <span>Send me offers and updates</span>
            </label>
            <button className="btn acctBtnDark" type="submit">SAVE PROFILE</button>
          </form>

          <div className="otpVerifiedCard" style={{ marginTop: 20 }}>
            <div className="otpVerifiedTop">
              <div>
                <div className="kicker">VERIFIED MOBILE</div>
                <div style={{ fontSize: 14, fontWeight: 600, marginTop: 4 }}>{verifiedPhone ?? "No verified mobile linked"}</div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span className={`otpBadge ${verifiedPhone ? "ok" : ""}`}>{verifiedPhone ? "Verified" : "Unverified"}</span>
                {phoneStep === "idle" && (
                  <button
                    type="button"
                    className="acctGhostBtn"
                    onClick={() => { setPhoneMsg(null); setPhoneStep("input"); }}
                  >
                    {verifiedPhone ? "Change mobile" : "Link mobile"}
                  </button>
                )}
              </div>
            </div>

            {phoneStep === "input" && (
              <form onSubmit={sendPhoneOtp} style={{ marginTop: 14 }} noValidate>
                <div className="otpField" style={{ marginBottom: 12 }}>
                  <label htmlFor="pf-new-phone">New mobile number</label>
                  <div className="otpPhoneRow">
                    <select aria-label="Country code" value={countryCode} onChange={(e) => setCountryCode(e.target.value)} disabled={phoneBusy}>
                      {COUNTRY_CODES.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
                    </select>
                    <input
                      id="pf-new-phone"
                      type="tel"
                      inputMode="numeric"
                      placeholder={countryCode === "91" ? "98765 43210" : "Mobile number"}
                      value={newPhone}
                      onChange={(e) => setNewPhone(e.target.value)}
                      disabled={phoneBusy}
                      required
                    />
                  </div>
                </div>
                <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                  <button className="btn acctBtnDark" type="submit" disabled={phoneBusy}>{phoneBusy ? "SENDING…" : "SEND OTP"}</button>
                  <button className="acctGhostBtn" type="button" onClick={() => { setPhoneStep("idle"); setPhoneMsg(null); }} disabled={phoneBusy}>Cancel</button>
                </div>
              </form>
            )}

            {phoneStep === "otp" && (
              <form onSubmit={(e) => { e.preventDefault(); void verifyPhoneLink(code); }} style={{ marginTop: 14 }} noValidate>
                <div className="otpEditRow">
                  <span>{target?.masked}</span>
                  <button type="button" className="otpTextBtn" onClick={() => { otp.resetTimer(); setCode(""); setPhoneStep("input"); }} disabled={phoneBusy}>Edit number</button>
                </div>
                <OtpCodeInputs value={code} onChange={setCode} disabled={phoneBusy} onComplete={(c) => { void verifyPhoneLink(c); }} />
                <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                  <button className="btn acctBtnDark" type="submit" disabled={phoneBusy || code.length !== 4}>{phoneBusy ? "VERIFYING…" : "VERIFY & SAVE"}</button>
                  <button className="acctGhostBtn" type="button" onClick={() => { otp.resetTimer(); setPhoneStep("idle"); setPhoneMsg(null); }} disabled={phoneBusy}>Cancel</button>
                </div>
              </form>
            )}

            {phoneMsg && (
              <p className={`otpMsg ${phoneMsg.ok ? "ok" : "err"}`} role={phoneMsg.ok ? "status" : "alert"}>
                {phoneMsg.text}
              </p>
            )}
          </div>
        </div>

        <div className="acctCard">
          <div className="acctCardHead">
            <div>
              <div className="kicker">DELIVERY ADDRESSES</div>
              <h2>Where we deliver.</h2>
            </div>
            {editing === null && (
              <button className="btn acctBtnDark" onClick={() => { setErr(null); setEditing("new"); }} disabled={addresses.length >= 10}>ADD ADDRESS</button>
            )}
          </div>

          {addresses.length === 0 && editing === null && (
            <p className="acctEmpty">No saved addresses yet. Add a delivery address for faster checkout.</p>
          )}

          {editing === null && addresses.length > 0 && (
            <div className="acctAddrList">
              {addresses.map((a) => (
                <div className="acctAddrCard" key={a.id}>
                  <div className="acctAddrTop">
                    <strong>{a.recipient_name}{a.label ? ` · ${a.label}` : ""}</strong>
                    {a.is_default && <span className="otpBadge ok">Default</span>}
                  </div>
                  <p>{a.line1}{a.line2 ? `, ${a.line2}` : ""}, {a.city}, {a.state} {a.postal_code}<br />{a.phone}</p>
                  <div className="acctAddrActions">
                    <button className="otpTextBtn" onClick={() => { setErr(null); setEditing(a); }}>Edit</button>
                    <button className="otpTextBtn" onClick={() => remove(a.id)} aria-label={`Delete address for ${a.recipient_name}`}>Delete</button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {editing !== null && (
            <form className="acctAddrForm" onSubmit={saveAddress} key={cur?.id ?? "new"}>
              <div className="acctAddrFormGrid">
                {[["recipient_name", "Recipient name", true], ["phone", "Phone", true], ["line1", "Address line 1", true], ["line2", "Address line 2", false], ["city", "City", true], ["state", "State", true], ["postal_code", "PIN code", true], ["label", "Label (Home, Office…)", false]].map(([n, l, req]) => (
                  <div className={`otpField ${n === "line1" || n === "line2" ? "span2" : ""}`} key={n as string} style={{ marginBottom: 0 }}>
                    <label htmlFor={`ad-${n}`}>{l as string}</label>
                    <input id={`ad-${n}`} name={n as string} className="acctInput" required={req as boolean} defaultValue={(cur?.[n as keyof AddressRow] as string | null) ?? ""} />
                  </div>
                ))}
              </div>
              <label className="check" style={{ margin: "12px 0 14px" }}>
                <input type="checkbox" name="is_default" defaultChecked={cur?.is_default ?? false} />
                <span>Make this my default address</span>
              </label>
              {err && <p className="otpMsg err" role="alert" style={{ marginBottom: 12 }}>{err}</p>}
              <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                <button className="btn acctBtnDark" type="submit">SAVE ADDRESS</button>
                <button className="acctGhostBtn" type="button" onClick={() => setEditing(null)}>Cancel</button>
              </div>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}