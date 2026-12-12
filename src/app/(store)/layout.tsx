import type { Metadata, Viewport } from "next";
import "@/styles/richco.css";
import { CartDrawer, MobileMenu, SearchOverlay, SiteHeader, Toast } from "@/components/Shell";
import { StoreProvider } from "@/components/StoreProvider";
import { topbarOffer } from "@/lib/policy";
import { getPublicSettings } from "@/server/services/catalog";
import { getBanners, getNavigation } from "@/server/services/content";

export const revalidate = 60; // CMS data refreshes at most once a minute, or immediately via on-demand revalidation

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: "RICHCO — Premium Leather Footwear",
  description: "RICHCO premium leather footwear for men and women. Formal and casual silhouettes.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [settings, nav, banners] = await Promise.all([getPublicSettings(), getNavigation(), getBanners()]);
  return (
    <html lang="en">
      <body>
        <StoreProvider>
          <a className="skipLink" href="#app">Skip to content</a>
          <SiteHeader topbarLeft={banners.topbar_left ?? topbarOffer(settings)} topbarRight={banners.topbar_right ?? null} nav={nav.header} />
          <div id="app" tabIndex={-1}>{children}</div>
          <CartDrawer settings={settings} />
          <SearchOverlay />
          <MobileMenu nav={nav.mobile} />
          <Toast />
        </StoreProvider>
      </body>
    </html>
  );
}