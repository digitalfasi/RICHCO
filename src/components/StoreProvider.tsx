"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { CartState } from "@/lib/types";

type Panel = "cart" | "search" | "menu" | null;

interface Store {
  cart: CartState;
  loaded: boolean;
  panel: Panel;
  toastMessage: string;
  toastVisible: boolean;
  openPanel: (p: Exclude<Panel, null>) => void;
  closePanel: () => void;
  toast: (m: string) => void;
  addToCart: (variantId: string, opts?: { openDrawer?: boolean }) => Promise<boolean>;
  setQuantity: (variantId: string, quantity: number) => Promise<void>;
  toggleWish: (productId: string) => Promise<void>;
  refresh: () => Promise<void>;
  isWished: (productId: string) => boolean;
}

const EMPTY: CartState = { items: [], subtotalPaise: 0, wishlist: [] };
const Ctx = createContext<Store | null>(null);

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore outside StoreProvider");
  return s;
}

async function api(path: string, body?: unknown): Promise<{ ok: boolean; status: number; data: CartState & { error?: string } }> {
  const res = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: "same-origin",
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({ error: "bad_response" }));
  return { ok: res.ok, status: res.status, data };
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [cart, setCart] = useState<CartState>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [toastMessage, setToastMessage] = useState("");
  const [toastVisible, setToastVisible] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const toast = useCallback((m: string) => {
    setToastMessage(m);
    setToastVisible(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setToastVisible(false), 1600);
  }, []);

  useEffect(() => {
    api("/api/cart")
      .then((r) => { if (r.ok) setCart(r.data); })
      .catch(() => toast("Could not load your bag"))
      .finally(() => setLoaded(true));
  }, [toast]);

  useEffect(() => {
    document.body.classList.toggle("lock", panel === "cart" || panel === "menu");
    return () => document.body.classList.remove("lock");
  }, [panel]);

  const addToCart = useCallback(async (variantId: string, opts?: { openDrawer?: boolean }) => {
    try {
      const r = await api("/api/cart/items", { variantId, quantity: 1, mode: "add" });
      if (!r.ok) {
        toast(r.data.error?.startsWith("insufficient_stock") ? "Not enough stock for that size" : "That size is unavailable");
        return false;
      }
      setCart(r.data);
      toast("Added to bag");
      if (opts?.openDrawer) setPanel("cart");
      return true;
    } catch {
      toast("Something went wrong. Please try again.");
      return false;
    }
  }, [toast]);

  const setQuantity = useCallback(async (variantId: string, quantity: number) => {
    try {
      const r = await api("/api/cart/items", { variantId, quantity, mode: "set" });
      if (!r.ok) { toast(r.status === 409 ? "Not enough stock" : "Could not update your bag"); return; }
      setCart(r.data);
    } catch { toast("Something went wrong. Please try again."); }
  }, [toast]);

  const toggleWish = useCallback(async (productId: string) => {
    const saved = !cart.wishlist.includes(productId);
    setCart((c) => ({ ...c, wishlist: saved ? [...c.wishlist, productId] : c.wishlist.filter((x) => x !== productId) })); // optimistic
    try {
      const r = await api("/api/wishlist", { productId, saved });
      if (!r.ok) throw new Error("wishlist");
      setCart(r.data);
    } catch {
      setCart((c) => ({ ...c, wishlist: saved ? c.wishlist.filter((x) => x !== productId) : [...c.wishlist, productId] }));
      toast("Could not update saved items");
    }
  }, [cart.wishlist, toast]);

  const refresh = useCallback(async () => {
    try { const r = await api("/api/cart"); if (r.ok) setCart(r.data); } catch { /* keep current state */ }
  }, []);

  const value = useMemo<Store>(() => ({
    cart, loaded, panel, toastMessage, toastVisible, toast, addToCart, setQuantity, toggleWish, refresh,
    openPanel: setPanel, closePanel: () => setPanel(null), isWished: (id) => cart.wishlist.includes(id),
  }), [cart, loaded, panel, toastMessage, toastVisible, toast, addToCart, setQuantity, toggleWish, refresh]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}