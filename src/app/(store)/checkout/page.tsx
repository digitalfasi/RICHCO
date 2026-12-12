import { CheckoutFlow } from "@/components/checkout/CheckoutFlow";
import { Footer } from "@/components/Footer";

export const metadata = { title: "Checkout — RICHCO", robots: { index: false } };

export default function CheckoutPage() {
  return (
    <>
      <main>
        <section className="shopTitle"><div className="kicker">RICHCO / CHECKOUT</div><h1>Your order.</h1><p>Totals are calculated by our server from current prices and stock.</p></section>
        <section className="section"><CheckoutFlow /></section>
      </main>
      <Footer />
    </>
  );
}