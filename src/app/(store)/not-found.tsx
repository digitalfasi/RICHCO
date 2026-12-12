import Link from "next/link";
import { Footer } from "@/components/Footer";

export default function NotFound() {
  return (<><main><div className="empty" style={{ padding: "120px 20px" }}><h2>We couldn’t find that page.</h2><p>It may have moved or no longer exists.</p><Link className="btn btnDark" href="/shop/all">Explore footwear</Link></div></main><Footer /></>);
}