import type { Metadata, Viewport } from "next";
import "@/styles/admin.css";

export const metadata: Metadata = { title: "RICHCO Admin", robots: { index: false, follow: false } };
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export const dynamic = "force-dynamic";   // per-request nonce CSP (src/proxy.ts) requires dynamic rendering

/** Separate root layout: the admin never inherits the storefront header, cart or V23 styles. */
export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body className="adm">{children}</body></html>;
}