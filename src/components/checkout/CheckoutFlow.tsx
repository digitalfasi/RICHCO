"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { formatMoney } from "@/lib/format";
import { post } from "../account/api";
import { Img } from "../Img";
import { useStore } from "../StoreProvider";
import { openCheckout, type PaymentParams } from "./razorpay";

interface Addr { id: string; recipient_name: string; phone: string; line1: string; line2: string | null; city: string; state: string; postal_code: string; is_default: boolean }
interface Quote {
  subtotal_paise: number;
  shipping_paise: number;
  total_paise: number;
  cod_eligible?: boolean;
  online_eligible?: boolean;
  shipping_eligible?: boolean;
  online_provider_ready?: boolean;
  issues: { issue: string; sku?: string; product_name?: string; available?: number }[];
}
export function buildCartSignature(items: { variantId: string; quantity: number; unitPaise: number }[]): string {
  return [...items]
    .sort((a, b) => a.variantId.localeCompare(b.variantId))
    .map((i) => `${i.variantId}:${i.quantity}:${i.unitPaise}`)
    .join("|");
}

const KEY = "richco_checkout_key";
const newKey = () => { const k = crypto.randomUUID(); try { sessionStorage.setItem(KEY, k); } catch { /* private mode */ } return k; };
const getKey = () => { try { return sessionStorage.getItem(KEY) ?? newKey(); } catch { return crypto.randomUUID(); } };

const ERR: Record<string, string> = {
  payments_not_configured: "Online payment isn’t available yet. Your bag is saved.", payments_live_mode_blocked: "Online payment isn’t available yet. Your bag is saved.",
  cart_invalid: "Something in your bag changed (stock or availability). Please review your bag.", payment_provider_error: "The payment service is having trouble. Please try again in a moment.",
  payment_provider_unreachable: "The payment service is unreachable. Please try again in a moment.", too_many_requests: "Too many attempts. Please wait a minute.", unauthenticated: "Please sign in to continue.",
  cod_not_eligible: "Cash on Delivery is not available for this bag.", shipping_not_eligible: "One or more items in your bag cannot be shipped.",
  payment_method_conflict: "Your bag has items with conflicting payment rules. Please check out separately.",
  payment_method_ineligible: "Your selected payment method is not eligible for this bag. Please review your selection.",
  payment_in_progress: "A payment for your previous order is already in progress or completed. Please check Your orders.",
};

export function CheckoutFlow() {
  const router = useRouter();
  const { cart, loaded, refresh, toast } = useStore();
  const [auth, setAuth] = useState<"loading" | "guest" | "customer">("loading");
  const [addrs, setAddrs] = useState<Addr[]>([]); const [sel, setSel] = useState<string>(""); const [adding, setAdding] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null); const [note, setNote] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"online" | "cod">("online");
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<string | null>(null);
  const [retryOrder, setRetryOrder] = useState<string | null>(null);
  const [retryCartSig, setRetryCartSig] = useState<string | null>(null);
  const [cancelConflict, setCancelConflict] = useState(false);

  const cartSignature = useMemo(() => buildCartSignature(cart.items), [cart.items]);

  const loadQuote = useCallback(async () => {
    const q = await fetch("/api/checkout/quote", { credentials: "same-origin", cache: "no-store" });
    if (q.ok) {
      const qData: Quote = await q.json();
      setQuote(qData);
      if (qData.online_eligible === false && qData.cod_eligible) setPaymentMethod("cod");
      else if (qData.online_eligible) setPaymentMethod("online");
    }
  }, []);

  useEffect(() => {
    (async () => {
      const r = await fetch("/api/account/addresses", { credentials: "same-origin", cache: "no-store" });
      if (!r.ok) return setAuth("guest");
      const list: Addr[] = (await r.json()).addresses;
      setAddrs(list);
      setSel((prev) => prev || (list.find((a) => a.is_default)?.id ?? list[0]?.id ?? ""));
      setAdding(list.length === 0);
      setAuth("customer");
    })().catch(() => setAuth("guest"));
  }, []);

  useEffect(() => {
    if (auth !== "customer") return;
    let cancelled = false;
    (async () => {
      const q = await fetch("/api/checkout/quote", { credentials: "same-origin", cache: "no-store" });
      if (!q.ok || cancelled) return;
      const qData: Quote = await q.json();
      if (cancelled) return;
      setQuote(qData);
      if (qData.online_eligible === false && qData.cod_eligible) setPaymentMethod("cod");
      else if (qData.online_eligible) setPaymentMethod("online");
    })().catch(() => undefined);
    return () => { cancelled = true; };
  }, [auth, cartSignature]);

  useEffect(() => {
    if (auth !== "customer") return;
    const sync = () => {
      if (busy) return;
      void refresh();
      if (!retryOrder) void loadQuote();
    };
    const onVis = () => {
      if (document.visibilityState === "visible") sync();
    };
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [auth, busy, retryOrder, refresh, loadQuote]);

  if (!loaded || auth === "loading") return <div className="empty"><p>Loading your order…</p></div>;
  if (!cart.items.length && !retryOrder) return <div className="empty"><h2>Your bag is quiet.</h2><p>Add a pair to continue.</p><Link className="btn btnDark" href="/shop/all">Explore footwear</Link></div>;
  if (auth === "guest") return (
    <div style={{ maxWidth: 560, margin: "0 auto", textAlign: "center" }}>
      <h2 style={{ fontFamily: "var(--serif)", fontWeight: 500 }}>Sign in to place your order</h2>
      <p style={{ color: "var(--muted)", margin: "10px 0 20px" }}>Your bag is kept when you sign in or create an account.</p>
      <Link className="btn btnDark" href="/account">Sign in or create account</Link>
    </div>
  );

  const total = quote?.total_paise ?? cart.subtotalPaise;
  const blocked = quote?.issues?.length ? quote.issues : [];
  const hasShippingBlock = quote ? quote.shipping_eligible === false : false;
  const noPaymentMethod = quote ? !quote.online_eligible && !quote.cod_eligible : false;
  const activeMethod = retryOrder ? "online" : paymentMethod === "cod" && quote?.cod_eligible ? "cod" : quote?.online_eligible ? "online" : quote?.cod_eligible ? "cod" : paymentMethod;
  const canPlaceOrder = !busy && !!sel && blocked.length === 0 && !hasShippingBlock && !noPaymentMethod && (retryOrder ? true : activeMethod === "cod" ? !!quote?.cod_eligible : !!quote?.online_eligible);

  async function saveAddress(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const r = await post("/api/account/addresses", { recipient_name: f.get("recipient_name"), phone: f.get("phone"), line1: f.get("line1"), line2: f.get("line2") || null, city: f.get("city"), state: f.get("state"), postal_code: f.get("postal_code"), is_default: addrs.length === 0 });
    if (!r.ok) return setMsg("Please check the address (valid phone and a 6-digit PIN code).");
    const a = r.data as unknown as Addr; setAddrs([...addrs, a]); setSel(a.id); setAdding(false); setMsg(null);
  }

  const retryCartChanged = !!retryOrder && retryCartSig !== null && cartSignature !== retryCartSig;

  async function cancelRetryOrder() {
    if (!retryOrder) return;
    setBusy(true); setMsg(null); setCancelConflict(false);
    try {
      const r = await post(`/api/account/orders/${retryOrder}/cancel`, { reason: "Editing checkout details" });
      if (r.ok && (r.data as unknown as { status?: string }).status === "cancelled") {
        setRetryOrder(null);
        setRetryCartSig(null);
        setCancelConflict(false);
        newKey();
        await refresh();
        await loadQuote();
        return;
      }
      if (r.status === 409 && ["payment_in_progress", "not_cancellable", "cancellation_not_allowed"].includes(r.data.error ?? "")) {
        setCancelConflict(true);
        setMsg(ERR.payment_in_progress);
      } else {
        setMsg("We couldn’t cancel the pending order right now. You can retry payment or check Your orders.");
      }
    } catch {
      setMsg("We couldn’t cancel the pending order right now. You can retry payment or check Your orders.");
    } finally {
      setBusy(false);
    }
  }

  async function payNow() {
    setBusy(true); setMsg(null); setCancelConflict(false);
    try {
      if (!retryOrder && activeMethod === "cod") {
        const r = await post("/api/checkout", { addressId: sel, idempotencyKey: getKey(), note: note || undefined, paymentMethod: "cod" });
        if (!r.ok) throw new Error(r.data.error);
        const orderNum = (r.data as unknown as { order?: { order_number?: string } }).order?.order_number;
        try { sessionStorage.removeItem(KEY); } catch { /* ignore */ }
        await refresh();
        router.push(`/checkout/success?order=${encodeURIComponent(orderNum ?? "")}`);
        return;
      }
      let params: PaymentParams;
      if (retryOrder) {
        const r = await post(`/api/account/orders/${retryOrder}/pay`, {});
        if (!r.ok) throw new Error(r.data.error);
        params = (r.data as unknown as { payment: PaymentParams }).payment;
      } else {
        const sigAtCheckout = cartSignature;
        const r = await post("/api/checkout", { addressId: sel, idempotencyKey: getKey(), note: note || undefined, paymentMethod: "online" });
        if (!r.ok) throw new Error(r.data.error);
        params = (r.data as unknown as { payment: PaymentParams }).payment;
        setRetryOrder(params.orderId);
        setRetryCartSig(sigAtCheckout);
      }
      const out = await openCheckout(params);
      if (out.kind === "paid" || out.kind === "pending") { try { sessionStorage.removeItem(KEY); } catch { /* ignore */ } await refresh(); router.push(`/checkout/success?order=${encodeURIComponent(out.orderNumber)}`); return; }
      if (out.kind === "failed" || out.kind === "error") setMsg(out.message);
      if (out.kind === "dismissed") toast("Payment window closed — you can try again.");
    } catch (e) {
      const code = (e as Error).message;
      setMsg(ERR[code] ?? "We couldn’t place your order. Please try again.");
      if (code === "cart_invalid" || code === "payment_method_ineligible") { await refresh(); await loadQuote(); }
    } finally { setBusy(false); }
  }

  return (
    <div className="checkoutWrap" style={{ maxWidth: 1100, margin: "0 auto" }}>
      <div>
        <h2 style={{ fontFamily: "var(--serif)", fontWeight: 500, marginBottom: 12 }}>Delivery address</h2>
        {addrs.map((a) => (
          <label key={a.id} className="check" style={{ display: "block", border: "1px solid var(--line)", padding: 12, marginBottom: 8, cursor: retryOrder || busy ? "not-allowed" : "pointer", opacity: retryOrder ? 0.75 : 1, background: sel === a.id ? "#f6f2ec" : "#fff" }}>
            <input type="radio" name="addr" disabled={!!retryOrder || busy} checked={sel === a.id} onChange={() => setSel(a.id)} /> <b>{a.recipient_name}</b><br /><span style={{ fontSize: 13, color: "var(--muted)" }}>{a.line1}{a.line2 ? `, ${a.line2}` : ""}, {a.city}, {a.state} {a.postal_code} · {a.phone}</span>
          </label>
        ))}
        {!retryOrder && (adding ? (
          <form className="formCard" onSubmit={saveAddress} style={{ marginTop: 10 }}>
            {[["recipient_name", "Recipient name"], ["phone", "Phone"], ["line1", "Address line 1"], ["line2", "Address line 2 (optional)"], ["city", "City"], ["state", "State"], ["postal_code", "PIN code"]].map(([n, l]) => (
              <div className="field" key={n}><label htmlFor={`ck-${n}`}>{l}</label><input id={`ck-${n}`} name={n} required={n !== "line2"} /></div>))}
            <button className="btn btnDark" type="submit">SAVE ADDRESS</button>
          </form>
        ) : <button className="sort" onClick={() => setAdding(true)}>+ Add a new address</button>)}
        <div className="field" style={{ marginTop: 18 }}><label htmlFor="ck-note">Order note (optional)</label><textarea id="ck-note" disabled={!!retryOrder || busy} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} /></div>
      </div>
      <aside>
        <h2 style={{ fontFamily: "var(--serif)", fontWeight: 500, marginBottom: 12 }}>Order summary</h2>
        {cart.items.map((i) => (
          <div className="cartItem" key={i.variantId}><Img name={i.image} alt={i.name} /><div><b>{i.name}</b><span>{i.color} · Size {i.size} · Qty {i.quantity}</span></div><div><b>{formatMoney(i.unitPaise * i.quantity)}</b></div></div>))}
        <div className="line" style={{ marginTop: 12 }}><span>Subtotal</span><span>{formatMoney(quote?.subtotal_paise ?? cart.subtotalPaise)}</span></div>
        <div className="line"><span>Shipping</span><span>{quote ? (quote.shipping_paise === 0 ? "Complimentary" : formatMoney(quote.shipping_paise)) : "—"}</span></div>
        <div className="line grand"><span>Total</span><span>{formatMoney(total)}</span></div>
        {!retryOrder && quote && (
          <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--line)" }}>
            <div style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: ".06em", color: "var(--muted)", marginBottom: 8 }}>Payment method</div>
            <label className="check" style={{ display: "block", border: "1px solid var(--line)", padding: 10, marginBottom: 8, opacity: quote.online_eligible ? 1 : 0.55, cursor: quote.online_eligible ? "pointer" : "not-allowed", background: activeMethod === "online" && quote.online_eligible ? "#f6f2ec" : "#fff" }}>
              <input type="radio" name="payMethod" disabled={!quote.online_eligible} checked={activeMethod === "online"} onChange={() => setPaymentMethod("online")} /> <b>Pay online</b>
              <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>{quote.online_eligible ? "UPI, cards, netbanking" : "Unavailable for this bag or not configured"}</div>
            </label>
            <label className="check" style={{ display: "block", border: "1px solid var(--line)", padding: 10, opacity: quote.cod_eligible ? 1 : 0.55, cursor: quote.cod_eligible ? "pointer" : "not-allowed", background: activeMethod === "cod" && quote.cod_eligible ? "#f6f2ec" : "#fff" }}>
              <input type="radio" name="payMethod" disabled={!quote.cod_eligible} checked={activeMethod === "cod"} onChange={() => setPaymentMethod("cod")} /> <b>Cash on Delivery</b>
              <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>{quote.cod_eligible ? "Pay in cash when your order is delivered" : "Unavailable for this bag"}</div>
            </label>
          </div>
        )}
        {blocked.length > 0 && <p role="alert" style={{ color: "#b3261e", fontSize: 13, marginTop: 10 }}>{blocked.some((b) => b.issue === "insufficient_stock") ? "Some items are no longer available in the quantity you chose. Please adjust your bag." : blocked.some((b) => b.issue === "shipping_unavailable") ? "One or more items in your bag cannot be shipped." : "Some items in your bag are unavailable."}</p>}
        {hasShippingBlock && blocked.length === 0 && <p role="alert" style={{ color: "#b3261e", fontSize: 13, marginTop: 10 }}>One or more items in your bag cannot be shipped. Remove them to continue.</p>}
        {noPaymentMethod && blocked.length === 0 && !hasShippingBlock && <p role="alert" style={{ color: "#b3261e", fontSize: 13, marginTop: 10 }}>No payment method works for all items in your bag (e.g. online-only and COD-only items cannot be combined). Please adjust your bag.</p>}
        {retryCartChanged && (
          <div role="status" style={{ border: "1px solid #8a5a00", background: "#fffaf0", padding: 10, fontSize: 13, marginTop: 10, lineHeight: 1.5 }}>
            Your bag changed after this order was created. Pay for the original order or cancel it to check out with your updated bag.
          </div>
        )}
        {msg && (
          <p role="alert" style={{ color: "#b3261e", fontSize: 13, marginTop: 10 }}>
            {msg}{" "}
            {cancelConflict && retryOrder && (
              <Link href={`/account/orders/${retryOrder}`} style={{ textDecoration: "underline", color: "inherit" }}>View order</Link>
            )}
          </p>
        )}
        <button className="buy primary" style={{ width: "100%", marginTop: 14 }} disabled={!canPlaceOrder} onClick={payNow}>
          {busy ? "PLEASE WAIT…" : retryOrder ? `RETRY PAYMENT · ${formatMoney(total)}` : activeMethod === "cod" ? `PLACE COD ORDER · ${formatMoney(total)}` : `PAY SECURELY · ${formatMoney(total)}`}
        </button>
        {retryOrder && (
          <button className="btn btnOutline" style={{ width: "100%", marginTop: 8, borderColor: "#171513", color: "#171513" }} disabled={busy} onClick={cancelRetryOrder}>
            {retryCartChanged ? "Cancel & update order" : "Edit address or note"}
          </button>
        )}
        <p style={{ fontSize: 11, color: "var(--muted)", marginTop: 10, lineHeight: 1.5 }}>{activeMethod === "cod" && !retryOrder ? "Cash on Delivery orders are confirmed on our server and paid upon delivery." : "Amounts are calculated on our server from current prices."}</p>
      </aside>
    </div>
  );
}