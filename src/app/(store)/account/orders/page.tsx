import { redirect } from "next/navigation";
import { OrdersList } from "@/components/account/OrdersList";
import { Footer } from "@/components/Footer";
import { getCustomer } from "@/server/customer";
import { getProducts } from "@/server/services/catalog";

export const metadata = { title: "Your orders — RICHCO", robots: { index: false } };

/** Protected (proxy 307 + this check). */
export default async function OrdersPage() {
  if (!(await getCustomer())) redirect("/account");
  const products = await getProducts().catch(() => []);
  const productImages: Record<string, string> = {};
  for (const p of products) {
    if (p.name && p.cardImage && !productImages[p.name]) {
      productImages[p.name] = p.cardImage;
    }
  }
  return (
    <>
      <main>
        <section className="shopTitle">
          <div className="kicker">RICHCO / ACCOUNT</div>
          <h1>Your orders.</h1>
          <p>Review your purchases, track delivery milestones, and manage returns or exchanges.</p>
        </section>
        <section className="section">
          <OrdersList productImages={productImages} />
        </section>
      </main>
      <Footer />
    </>
  );
}
