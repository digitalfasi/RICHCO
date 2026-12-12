"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { adminApi } from "./api";

type IconKey =
  | "dashboard"
  | "orders"
  | "payments"
  | "products"
  | "inventory"
  | "collections"
  | "reviews"
  | "homepage"
  | "pages"
  | "journal"
  | "media"
  | "settings"
  | "users"
  | "audit";

function NavIcon({ name }: { name: IconKey }) {
  const p = { width: 16, height: 16, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.75, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true as const };
  switch (name) {
    case "dashboard": return <svg {...p}><rect x="3" y="3" width="7" height="9" rx="1" /><rect x="14" y="3" width="7" height="5" rx="1" /><rect x="14" y="12" width="7" height="9" rx="1" /><rect x="3" y="16" width="7" height="5" rx="1" /></svg>;
    case "orders": return <svg {...p}><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" /><path d="m3.3 7 8.7 5 8.7-5" /><path d="M12 22V12" /></svg>;
    case "payments": return <svg {...p}><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20" /></svg>;
    case "products": return <svg {...p}><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" /><path d="M3 6h18" /><path d="M16 10a4 4 0 0 1-8 0" /></svg>;
    case "inventory": return <svg {...p}><path d="M3 3v18h18" /><path d="M7 16v-5" /><path d="M12 16V8" /><path d="M17 16v-3" /></svg>;
    case "collections": return <svg {...p}><path d="M4 6h16" /><path d="M4 12h16" /><path d="M4 18h10" /></svg>;
    case "reviews": return <svg {...p}><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" /></svg>;
    case "homepage": return <svg {...p}><rect x="3" y="4" width="18" height="14" rx="2" /><path d="M3 10h18" /><path d="M8 20h8" /></svg>;
    case "pages": return <svg {...p}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" /><path d="M14 2v6h6" /><path d="M8 13h8" /><path d="M8 17h5" /></svg>;
    case "journal": return <svg {...p}><path d="M12 20h9" /><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" /></svg>;
    case "media": return <svg {...p}><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="9" cy="9" r="2" /><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" /></svg>;
    case "settings": return <svg {...p}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" /></svg>;
    case "users": return <svg {...p}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>;
    case "audit": return <svg {...p}><path d="M12 8v4l3 3" /><circle cx="12" cy="12" r="9" /></svg>;
  }
}

const NAV: { group?: string; href: string; label: string; icon: IconKey; admin?: boolean }[] = [
  { group: "Overview", href: "/admin", label: "Dashboard", icon: "dashboard" },
  { group: "Selling", href: "/admin/orders", label: "Orders", icon: "orders" },
  { href: "/admin/payments", label: "Payments", icon: "payments", admin: true },
  { href: "/admin/products", label: "Products", icon: "products" },
  { href: "/admin/inventory", label: "Inventory", icon: "inventory" },
  { href: "/admin/collections", label: "Collections", icon: "collections" },
  { href: "/admin/reviews", label: "Reviews", icon: "reviews", admin: true },
  { group: "Storefront", href: "/admin/homepage", label: "Homepage & Banners", icon: "homepage" },
  { href: "/admin/pages", label: "Pages & Menus", icon: "pages" },
  { href: "/admin/journal", label: "Journal", icon: "journal" },
  { href: "/admin/media", label: "Media Library", icon: "media" },
  { group: "Administration", href: "/admin/settings", label: "Settings", icon: "settings" },
  { href: "/admin/users", label: "Team & Roles", icon: "users", admin: true },
  { href: "/admin/audit", label: "Activity Log", icon: "audit", admin: true },
];

export function AdminShell({ role, email, children }: { role: "admin" | "staff"; email: string; children: React.ReactNode }) {
  const path = usePathname(); const router = useRouter(); const [open, setOpen] = useState(false);
  const on = (h: string) => (h === "/admin" ? path === "/admin" : path === h || path.startsWith(h + "/"));
  const current = NAV.find((n) => on(n.href))?.label ?? (path.startsWith("/admin/emails") ? "Email Delivery" : path.startsWith("/admin/navigation") ? "Menus & Links" : "Admin");
  return (
    <div className="adm-shell">
      {open && <div className="adm-scrim" onClick={() => setOpen(false)} />}
      <aside className={`adm-side ${open ? "open" : ""}`} aria-label="Admin navigation">
        <div className="adm-brand">
          <span className="adm-brand-name">RICHCO</span>
          <span className="adm-brand-tag">Store</span>
        </div>
        <nav className="adm-nav">
          {NAV.filter((n) => !n.admin || role === "admin").map((n) => (
            <div key={n.href} style={{ display: "contents" }}>
              {n.group && <div className="grp">{n.group}</div>}
              <Link href={n.href} className={on(n.href) ? "on" : ""} onClick={() => setOpen(false)}>
                <NavIcon name={n.icon} />{n.label}
              </Link>
            </div>
          ))}
        </nav>
        <div className="adm-user">
          <b>{email}</b>
          {role === "admin" ? "Administrator" : "Staff"}
          <div style={{ marginTop: 10 }}>
            <button className="adm-btn sec sm" onClick={async () => { await adminApi("/api/auth/logout", { json: {} }); router.replace("/admin/login"); router.refresh(); }}>
              Sign out
            </button>
          </div>
        </div>
      </aside>
      <div className="adm-main">
        <header className="adm-top">
          <div className="adm-top-l">
            <button className="adm-top-menu" aria-label="Open menu" onClick={() => setOpen(true)}>☰</button>
            <div className="adm-crumb"><span>Workspace</span><span aria-hidden>›</span><b>{current}</b></div>
          </div>
          <div className="adm-top-r">
            <span className="adm-live-pill"><span className="adm-live-dot" aria-hidden />Storefront: Live</span>
            <a className="adm-btn sec sm" href="/" target="_blank" rel="noreferrer">View store ↗</a>
          </div>
        </header>
        <main className="adm-content">{children}</main>
      </div>
    </div>
  );
}
