import { AuthPanel } from "@/components/account/AuthPanel";
import { Dashboard } from "@/components/account/Dashboard";
import { Footer } from "@/components/Footer";
import { getCustomer } from "@/server/customer";
import { getProfile, listAddresses } from "@/server/services/account";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your RICHCO", robots: { index: false } };

const NOTICES: Record<string, string> = {
  verified: "Your email is confirmed. Welcome to RICHCO.",
  invalid_link: "That link is invalid or has expired. Please request a new one.",
  review_auth: "Please sign in with a verified account to submit a product review.",
};
const safeNext = (n?: string) => (n && /^\/(?!\/)[A-Za-z0-9/_\-?=&#.%]*$/.test(n) ? n : undefined);

/** Signed-out: minimal editorial mobile OTP login. Signed-in: compact above-the-fold customer dashboard. */
export default async function AccountPage({ searchParams }: { searchParams: Promise<{ verified?: string; error?: string; notice?: string; next?: string }> }) {
  const c = await getCustomer();
  const sp = await searchParams;
  const nextPath = safeNext(sp.next);
  const notice = sp.verified ? NOTICES.verified : sp.notice ? NOTICES[sp.notice] : sp.error ? NOTICES[sp.error] : null;
  if (!c) {
    return (
      <>
        <main className="otpPage">
          <div style={{ width: "100%", maxWidth: 420, display: "flex", flexDirection: "column", gap: 12 }}>
            {notice && <p className="otpMsg ok" role="status" style={{ margin: 0 }}>{notice}</p>}
            <AuthPanel nextPath={nextPath} />
          </div>
        </main>
        <Footer />
      </>
    );
  }
  const [profile, addresses] = await Promise.all([getProfile(c.db, c.userId), listAddresses(c.db)]);
  return (
    <>
      <main className="acctPage">
        {notice && <p className="otpMsg ok" role="status" style={{ maxWidth: 1120, margin: "0 auto 16px" }}>{notice}</p>}
        <Dashboard email={c.email} profile={profile ?? { full_name: null, phone: null, phone_e164: null, phone_verified_at: null, marketing_opt_in: false }} addresses={addresses as never} />
      </main>
      <Footer />
    </>
  );
}