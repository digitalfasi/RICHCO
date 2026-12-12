import { LegacyLinkPanel } from "@/components/account/LegacyLinkPanel";
import { Footer } from "@/components/Footer";
import { getCustomer } from "@/server/customer";

export const dynamic = "force-dynamic";
export const metadata = { title: "Link Mobile Number — RICHCO", robots: { index: false } };

/** Mobile-only OTP verification & linking page (binds to current session if signed in, or signs in via OTP). */
export default async function LinkPhonePage() {
  const c = await getCustomer();
  return (
    <>
      <main className="otpPage">
        <div className="otpCard">
          <LegacyLinkPanel authenticated={Boolean(c)} />
        </div>
      </main>
      <Footer />
    </>
  );
}
