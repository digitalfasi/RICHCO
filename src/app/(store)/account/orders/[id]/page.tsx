import { redirect } from "next/navigation";
import { OrderDetail } from "@/components/account/OrderDetail";
import { Footer } from "@/components/Footer";
import { getCustomer } from "@/server/customer";

export const metadata = { title: "Order — RICHCO", robots: { index: false } };

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await getCustomer())) redirect("/account");
  return (
    <>
      <main>
        <section className="shopTitle"><div className="kicker">RICHCO / ORDER</div><h1>Order details.</h1></section>
        <section className="section"><OrderDetail id={(await params).id} /></section>
      </main>
      <Footer />
    </>
  );
}