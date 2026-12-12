"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { imageUrl } from "@/lib/assets";
import { formatMoney } from "@/lib/format";
import { shippingLabel } from "@/lib/policy";
import { safeHref } from "@/lib/cms/sections";
import type { NavItem, ProductCardData, PublicSettings } from "@/lib/types";
import { Img } from "./Img";
import { ProductCard } from "./ProductCard";
import { useStore } from "./StoreProvider";


export function SiteHeader({ topbarLeft, topbarRight, nav }: { topbarLeft: string | null; topbarRight: string | null; nav: NavItem[] }) {
  const { cart, openPanel } = useStore();
  const router = useRouter();
  const cartCount = cart.items.reduce((n, i) => n + i.quantity, 0);
  return (
    <>
      <div className="topbar" role="region" aria-label="Announcements"><span>{topbarLeft ?? ""}</span><span className="desktopTop">{topbarRight ?? ""}</span></div>
      <header className="header"><div className="nav">
        <button className="tool mobileMenuBtn" aria-label="Open menu" onClick={() => openPanel("menu")}>☰</button>
        <Link className="brand" href="/"><Img name="richco-wordmark.png" alt="RICHCO" className="logo" priority /></Link>
        <nav className="navlinks">
          {nav.map((n) => <Link key={n.href + n.label} href={safeHref(n.href)}>{n.label}</Link>)}
        </nav>
        <div className="tools">
          <button className="tool" aria-label="Search" onClick={() => openPanel("search")}>
            <svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.8" /><path d="M16 16l5 5" /></svg>
          </button>
          <button className="tool account" aria-label="Account" onClick={() => router.push("/account")}>
            <svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.2" /><path d="M5.3 20c.9-3.4 3.2-5.1 6.7-5.1s5.7 1.7 6.7 5.1" /></svg>
          </button>
          <button className="tool" aria-label="Wishlist" onClick={() => router.push("/wishlist")}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.4 8.6c0 5.2-8.4 10-8.4 10s-8.4-4.8-8.4-10A4.4 4.4 0 0 1 12 6a4.4 4.4 0 0 1 8.4 2.6z" /></svg>
            <span className="count">{cart.wishlist.length || ""}</span>
          </button>
          <button className="tool" aria-label="Shopping bag" onClick={() => openPanel("cart")}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.2 8.7h13.6l-1.1 12H6.3z" /><path d="M9 8.7V6.3a3 3 0 0 1 6 0v2.4" /></svg>
            <span className="count">{cartCount || ""}</span>
          </button>
        </div>
      </div></header>
    </>
  );
}

export function CartDrawer({ settings }: { settings: PublicSettings }) {
  const { cart, panel, closePanel, setQuantity, loaded } = useStore();
  const open = panel === "cart";
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") closePanel(); };
    window.addEventListener("keydown", k);
    document.querySelector<HTMLButtonElement>(".drawer .close")?.focus();
    return () => window.removeEventListener("keydown", k);
  }, [open, closePanel]);
  return (
    <>
      <div className={`drawerOverlay ${open ? "open" : ""}`} onClick={closePanel} />
      <aside className={`drawer ${open ? "open" : ""}`} inert={!open} aria-label="Shopping bag" role="dialog" aria-modal={open}>
        <div className="drawerHead"><h3>Your Bag</h3><button className="close" aria-label="Close bag" onClick={closePanel}>✕</button></div>
        <div className="drawerBody">
          {!loaded ? <div className="empty"><p>Loading your bag…</p></div>
            : cart.items.length === 0 ? <div className="empty"><h2>Your bag is quiet.</h2><p>Save a pair while browsing.</p></div>
            : cart.items.map((i) => (
              <div className="cartItem" key={i.variantId}>
                <Img name={i.image} alt={i.name} />
                <div>
                  <b>{i.name}</b><span>{i.color} · Size {i.size}</span>
                  <div className="qty">
                    <button aria-label="Decrease quantity" onClick={() => void setQuantity(i.variantId, i.quantity - 1)}>−</button>
                    <span>{i.quantity}</span>
                    <button aria-label="Increase quantity" onClick={() => void setQuantity(i.variantId, i.quantity + 1)}>+</button>
                  </div>
                </div>
                <div><b>{formatMoney(i.unitPaise * i.quantity)}</b><button className="close" aria-label={`Remove ${i.name}`} onClick={() => void setQuantity(i.variantId, 0)}>✕</button></div>
              </div>
            ))}
        </div>
        <div className="drawerFoot">
          {cart.items.length === 0 ? (
            <Link className="btn btnDark" style={{ width: "100%" }} href="/shop/all" onClick={closePanel}>Explore footwear</Link>
          ) : (
            <>
              <div className="line"><span>Subtotal</span><span>{formatMoney(cart.subtotalPaise)}</span></div>
              <div className="line"><span>Shipping</span><span>{shippingLabel(settings, cart.subtotalPaise)}</span></div>
              <div className="line grand"><span>Total</span><span>{formatMoney(cart.subtotalPaise)}</span></div>
              <Link className="buy primary" style={{ width: "100%", marginTop: 8, display: "grid", placeItems: "center" }} href="/checkout" onClick={closePanel}>PROCEED TO CHECKOUT</Link>
            </>
          )}
        </div>
      </aside>
    </>
  );
}

export function SearchOverlay() {
  const { panel, closePanel } = useStore();
  const open = panel === "search";
  const [q, setQ] = useState("");
  const [results, setResults] = useState<ProductCardData[]>([]);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setState("loading");
      try {
        const res = await fetch(`/api/products?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
        if (!res.ok) throw new Error("search");
        setResults((await res.json()).products);
        setState("idle");
      } catch (e) { if ((e as Error).name !== "AbortError") setState("error"); }
    }, q ? 200 : 0);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [q, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closePanel(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, closePanel]);

  return (
    <div className={`searchOverlay ${open ? "open" : ""}`} role="dialog" aria-label="Search" inert={!open}>
      <div className="searchInner">
        <button className="close" style={{ float: "right" }} aria-label="Close search" onClick={closePanel}>✕</button>
        <input ref={input} className="searchInput" value={q} onChange={(e) => setQ(e.target.value)}
          style={{ width: "100%", border: 0, borderBottom: "1px solid var(--line)", outline: 0, fontFamily: "var(--serif)", fontSize: 38, padding: "10px 0" }}
          placeholder="Search RICHCO…" />
        <div>
          <div className="kicker" style={{ padding: "20px 0" }}>
            {state === "error" ? "Search is unavailable right now" : state === "loading" ? "Searching…" : q ? `${results.length} results` : "Popular now"}
          </div>
          <div className="productRail" onClick={(e) => { if ((e.target as HTMLElement).closest("a,.productMedia")) closePanel(); }}>
            {results.map((p) => <ProductCard key={p.id} p={p} />)}
          </div>
        </div>
      </div>
    </div>
  );
}

export function MobileMenu({ nav }: { nav: NavItem[] }) {
  const { panel, closePanel } = useStore();
  useEffect(() => {
    if (panel !== "menu") return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") closePanel(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [panel, closePanel]);
  if (panel !== "menu") return <div className="mobilePanel" />;
  return (
    <div className="mobilePanel" style={{ display: "block" }}>
      <div className="mobileMenuShell">
        <div className="mobileMenuHead">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={imageUrl("richco-wordmark.png")} alt="RICHCO" />
          <button className="mobileMenuClose" aria-label="Close menu" onClick={closePanel}>×</button>
        </div>
        <div className="mobileMenuKicker">RICHCO / COLLECTION</div>
        <nav className="mobileMenuNav">
          {nav.map((n, i) => (
            <Link key={n.href + n.label} className="mobileMenuLink" href={safeHref(n.href)} onClick={closePanel}>
              <span className="mobileMenuNum">{String(i + 1).padStart(2, "0")}</span><span>{n.label}</span><span className="mobileMenuArrow">↗</span>
            </Link>
          ))}
        </nav>
        <div className="mobileMenuFoot"><span>Premium leather footwear</span><span>RICHCO · 2026</span></div>
      </div>
    </div>
  );
}

export function Toast() {
  const { toastMessage, toastVisible } = useStore();
  return <div className={`toast ${toastVisible ? "show" : ""}`} role="status" aria-live="polite">{toastMessage}</div>;
}