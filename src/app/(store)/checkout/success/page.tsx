import { Footer } from "@/components/Footer";
import { OrderStatusPoller } from "@/components/checkout/OrderStatusPoller";

export const metadata = { title: "Order confirmed — RICHCO", robots: { index: false } };

export default async function Success({ searchParams }: { searchParams: Promise<{ order?: string }> }) {
  const order = (await searchParams).order ?? "";
  return (
    <>
      <main>
        <section className="shopTitle"><div className="kicker">RICHCO / ORDER</div><h1>Thank you.</h1></section>
        <section className="section"><OrderStatusPoller orderNumber={order} /></section>
      </main>
      <Footer />
    </>
  );
}