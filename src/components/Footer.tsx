import Link from "next/link";
import { safeHref } from "@/lib/cms/sections";
import { getNavigation } from "@/server/services/content";
import { getPublicSettings } from "@/server/services/catalog";
import { Img } from "./Img";

const str = (v: unknown, fallback = "") => (typeof v === "string" ? v : fallback);

export async function Footer() {
  const [nav, settings] = await Promise.all([getNavigation(), getPublicSettings()]);
  return (
    <footer className="footer">
      <div className="footGrid">
        <div><Img name="richco-wordmark.png" alt={str(settings["brand.name"], "RICHCO")} className="footLogo" /><p>{str(settings["footer.about"])}</p></div>
        {nav.footer.map((g) => (
          <div key={g.label}><h4>{g.label}</h4>{g.items.map((i) => <Link key={i.href} href={safeHref(i.href)}>{i.label}</Link>)}</div>
        ))}
      </div>
      <div className="footBottom"><span>{str(settings["footer.copyright"])}</span><span /></div>
    </footer>
  );
}