/** Transactional email templates. Pure functions: all dynamic values are HTML-escaped. */
export interface OrderMail {
  orderNumber: string; customerName: string; totalPaise: number; shippingPaise: number; items: { name: string; size: string; quantity: number; unitPaise: number }[];
  address: Record<string, string>; trackingCarrier?: string | null; trackingNumber?: string | null; reason?: string | null; refundPaise?: number | null; siteUrl: string;
  itemName?: string | null; itemSize?: string | null; itemQuantity?: number | null; returnExchangeNote?: string | null; preferredSize?: string | null;
}
export const esc = (s: unknown): string => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const inr = (p: number) => "₹ " + Math.round(p / 100).toLocaleString("en-IN");

const shell = (title: string, body: string) =>
  `<!doctype html><html><body style="margin:0;background:#faf9f7;font-family:Arial,sans-serif;color:#1b1917"><div style="max-width:560px;margin:0 auto;padding:28px"><div style="font:22px Georgia,serif;letter-spacing:.2em">RICHCO</div><h2 style="font:500 22px Georgia,serif">${esc(title)}</h2>${body}<p style="color:#7d756e;font-size:12px;margin-top:28px">RICHCO · Premium leather footwear</p></div></body></html>`;
const lines = (d: OrderMail) => d.items.map((i) => `<tr><td>${esc(i.name)} · size ${esc(i.size)} × ${i.quantity}</td><td style="text-align:right">${inr(i.unitPaise * i.quantity)}</td></tr>`).join("");
const table = (d: OrderMail) => `<table style="width:100%;border-collapse:collapse;font-size:14px">${lines(d)}${d.shippingPaise ? `<tr><td>Shipping</td><td style="text-align:right">${inr(d.shippingPaise)}</td></tr>` : ""}<tr><td><b>Total</b></td><td style="text-align:right"><b>${inr(d.totalPaise)}</b></td></tr></table>`;
const textLines = (d: OrderMail) => d.items.map((i) => `- ${i.name} (size ${i.size}) x ${i.quantity}: ${inr(i.unitPaise * i.quantity)}`).join("\n") + `\nTotal: ${inr(d.totalPaise)}`;
const addr = (d: OrderMail) => [d.address.recipient_name, d.address.line1, d.address.line2, `${d.address.city ?? ""} ${d.address.postal_code ?? ""}`, d.address.state].filter(Boolean).map(esc).join("<br>");
const link = (d: OrderMail) => `<p><a href="${esc(d.siteUrl)}/account/orders" style="color:#1b1917">View your order</a></p>`;

const reItem = (d: OrderMail) =>
  d.itemName
    ? `${d.itemName}${d.itemSize ? ` (size ${d.itemSize})` : ""}${d.itemQuantity && d.itemQuantity > 1 ? ` × ${d.itemQuantity}` : ""}`
    : `order ${d.orderNumber}`;
const rePrefSize = (d: OrderMail): string | null => {
  if (d.preferredSize?.trim()) return d.preferredSize.trim();
  const m = /(?:^|\|\s*)Preferred size:\s*([^|\n]+)/i.exec(d.returnExchangeNote ?? "");
  return m?.[1]?.trim() || null;
};
const reMetaHtml = (d: OrderMail, includePrefSize = false) => {
  const pref = includePrefSize ? rePrefSize(d) : null;
  return (
    (pref ? `<p><b>Preferred replacement size:</b> ${esc(pref)}</p>` : "") +
    (d.returnExchangeNote ? `<p><b>Note:</b> ${esc(d.returnExchangeNote)}</p>` : "")
  );
};
const reMetaText = (d: OrderMail, includePrefSize = false) => {
  const pref = includePrefSize ? rePrefSize(d) : null;
  return (
    (pref ? `\nPreferred replacement size: ${pref}` : "") +
    (d.returnExchangeNote ? `\nNote: ${d.returnExchangeNote}` : "")
  );
};

export type Template =
  | "order_confirmation"
  | "payment_confirmation"
  | "order_processing"
  | "order_shipped"
  | "order_delivered"
  | "order_cancelled"
  | "refund_issued"
  | "welcome"
  | "return_requested"
  | "return_approved"
  | "return_rejected"
  | "exchange_requested"
  | "exchange_approved"
  | "exchange_rejected"
  | "exchange_completed";
export interface Rendered { subject: string; html: string; text: string }

export function render(t: Template, d: OrderMail): Rendered {
  const hi = `<p>Hi ${esc(d.customerName)},</p>`, n = d.orderNumber;
  switch (t) {
    case "order_confirmation": return { subject: `Order ${n} confirmed`, html: shell(`Thank you — order ${n}`, `${hi}<p>We’ve received your order.</p>${table(d)}<p><b>Delivering to</b><br>${addr(d)}</p>${link(d)}`), text: `Hi ${d.customerName},\nThank you — order ${n} is confirmed.\n${textLines(d)}\n${d.siteUrl}/account/orders` };
    case "payment_confirmation": return { subject: `Payment received for ${n}`, html: shell("Payment received", `${hi}<p>We’ve received your payment of <b>${inr(d.totalPaise)}</b> for order ${esc(n)}.</p>${link(d)}`), text: `Hi ${d.customerName},\nPayment of ${inr(d.totalPaise)} received for order ${n}.` };
    case "order_processing": return { subject: `We’re preparing order ${n}`, html: shell("We’re preparing your order", `${hi}<p>Order ${esc(n)} is being prepared.</p>${link(d)}`), text: `Hi ${d.customerName},\nOrder ${n} is being prepared.` };
    case "order_shipped": return { subject: `Order ${n} has shipped`, html: shell("Your order is on its way", `${hi}<p>Order ${esc(n)} has shipped.</p>${d.trackingNumber ? `<p>Carrier: ${esc(d.trackingCarrier ?? "—")}<br>Tracking: <b>${esc(d.trackingNumber)}</b></p>` : ""}${link(d)}`), text: `Hi ${d.customerName},\nOrder ${n} has shipped.${d.trackingNumber ? `\nTracking: ${d.trackingCarrier ?? ""} ${d.trackingNumber}` : ""}` };
    case "order_delivered": return { subject: `Order ${n} delivered`, html: shell("Delivered", `${hi}<p>Order ${esc(n)} has been delivered. We hope you love it.</p>${link(d)}`), text: `Hi ${d.customerName},\nOrder ${n} has been delivered.` };
    case "order_cancelled": return { subject: `Order ${n} cancelled`, html: shell("Order cancelled", `${hi}<p>Order ${esc(n)} has been cancelled.${d.reason ? ` Reason: ${esc(d.reason)}.` : ""}</p>${link(d)}`), text: `Hi ${d.customerName},\nOrder ${n} has been cancelled.${d.reason ? ` Reason: ${d.reason}.` : ""}` };
    case "refund_issued": return { subject: `Refund for order ${n}`, html: shell("Refund issued", `${hi}<p>We’ve refunded <b>${inr(d.refundPaise ?? d.totalPaise)}</b> for order ${esc(n)}. It may take a few business days to reach your account.</p>${link(d)}`), text: `Hi ${d.customerName},\nWe've refunded ${inr(d.refundPaise ?? d.totalPaise)} for order ${n}.` };
    case "welcome": return { subject: "Welcome to RICHCO", html: shell("Welcome to RICHCO", `${hi}<p>Your account is ready.</p><p><a href="${esc(d.siteUrl)}/shop/all">Explore footwear</a></p>`), text: `Hi ${d.customerName},\nWelcome to RICHCO.\n${d.siteUrl}/shop/all` };
    case "return_requested": {
      const it = reItem(d);
      return {
        subject: `Return requested for ${n}`,
        html: shell("Return request received", `${hi}<p>We’ve received your return request for <b>${esc(it)}</b> on order ${esc(n)}. Our team will review it shortly.</p>${reMetaHtml(d)}${link(d)}`),
        text: `Hi ${d.customerName},\nWe've received your return request for ${it} on order ${n}. Our team will review it shortly.${reMetaText(d)}\n${d.siteUrl}/account/orders`,
      };
    }
    case "return_approved": {
      const it = reItem(d);
      return {
        subject: `Return approved for ${n}`,
        html: shell("Return approved", `${hi}<p>Your return request for <b>${esc(it)}</b> on order ${esc(n)} has been approved. Our team will follow up with next steps.</p>${reMetaHtml(d)}${link(d)}`),
        text: `Hi ${d.customerName},\nYour return request for ${it} on order ${n} has been approved. Our team will follow up with next steps.${reMetaText(d)}\n${d.siteUrl}/account/orders`,
      };
    }
    case "return_rejected": {
      const it = reItem(d);
      return {
        subject: `Return update for ${n}`,
        html: shell("Return request declined", `${hi}<p>Your return request for <b>${esc(it)}</b> on order ${esc(n)} could not be approved.</p>${reMetaHtml(d)}${link(d)}`),
        text: `Hi ${d.customerName},\nYour return request for ${it} on order ${n} could not be approved.${reMetaText(d)}\n${d.siteUrl}/account/orders`,
      };
    }
    case "exchange_requested": {
      const it = reItem(d);
      return {
        subject: `Exchange requested for ${n}`,
        html: shell("Exchange request received", `${hi}<p>We’ve received your exchange request for <b>${esc(it)}</b> on order ${esc(n)}. Exchange approval is subject to stock verification by our team.</p>${reMetaHtml(d, true)}${link(d)}`),
        text: `Hi ${d.customerName},\nWe've received your exchange request for ${it} on order ${n}. Exchange approval is subject to stock verification by our team.${reMetaText(d, true)}\n${d.siteUrl}/account/orders`,
      };
    }
    case "exchange_approved": {
      const it = reItem(d);
      return {
        subject: `Exchange approved for ${n}`,
        html: shell("Exchange approved", `${hi}<p>Your exchange request for <b>${esc(it)}</b> on order ${esc(n)} has been approved following stock verification. Our team will follow up with next steps.</p>${reMetaHtml(d, true)}${link(d)}`),
        text: `Hi ${d.customerName},\nYour exchange request for ${it} on order ${n} has been approved following stock verification. Our team will follow up with next steps.${reMetaText(d, true)}\n${d.siteUrl}/account/orders`,
      };
    }
    case "exchange_rejected": {
      const it = reItem(d);
      return {
        subject: `Exchange update for ${n}`,
        html: shell("Exchange request declined", `${hi}<p>Your exchange request for <b>${esc(it)}</b> on order ${esc(n)} could not be approved.</p>${reMetaHtml(d, true)}${link(d)}`),
        text: `Hi ${d.customerName},\nYour exchange request for ${it} on order ${n} could not be approved.${reMetaText(d, true)}\n${d.siteUrl}/account/orders`,
      };
    }
    case "exchange_completed": {
      const it = reItem(d);
      return {
        subject: `Exchange completed for ${n}`,
        html: shell("Exchange completed", `${hi}<p>Your exchange for <b>${esc(it)}</b> on order ${esc(n)} has been completed.</p>${reMetaHtml(d, true)}${link(d)}`),
        text: `Hi ${d.customerName},\nYour exchange for ${it} on order ${n} has been completed.${reMetaText(d, true)}\n${d.siteUrl}/account/orders`,
      };
    }
  }
}