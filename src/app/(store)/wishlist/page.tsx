import { Footer } from "@/components/Footer";
import { WishlistGrid } from "@/components/WishlistGrid";
import { getProducts } from "@/server/services/catalog";

export const revalidate = 60;
export const metadata = { title: "Saved — RICHCO" };

export default async function WishlistPage() {
  const products = await getProducts();
  return (
    <>
      <main>
        <section className="shopTitle"><div className="kicker">RICHCO / SAVED</div><h1>Pieces worth keeping.</h1><p>Your saved footwear, ready whenever the timing feels right.</p></section>
        <section className="section"><WishlistGrid products={products} /></section>
      </main>
      <Footer />
    </>
  );
}