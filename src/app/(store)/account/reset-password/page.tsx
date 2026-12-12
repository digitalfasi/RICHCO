import { ResetPasswordForm } from "@/components/account/ResetPasswordForm";
import { Footer } from "@/components/Footer";
import { getCustomer } from "@/server/customer";

export const metadata = { title: "Reset password — RICHCO", robots: { index: false } };

export default async function ResetPasswordPage() {
  const hasSession = !!(await getCustomer());
  return (
    <>
      <main>
        <section className="shopTitle"><div className="kicker">RICHCO / ACCOUNT</div><h1>Choose a new password.</h1></section>
        <section className="section"><ResetPasswordForm hasSession={hasSession} /></section>
      </main>
      <Footer />
    </>
  );
}