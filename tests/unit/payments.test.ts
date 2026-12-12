import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkoutSignature, isTestKey, verifyCheckoutSignature, verifyWebhookSignature, webhookSignature } from "../../src/server/payments/crypto";
import { esc, render, type OrderMail } from "../../src/server/email/templates";
import { sendViaResend } from "../../src/server/email/resend";

const { sendOrderEmailMock, rpcMock, fromMock } = vi.hoisted(() => ({
  sendOrderEmailMock: vi.fn(),
  rpcMock: vi.fn(),
  fromMock: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("../../src/server/email/outbox", () => ({
  sendOrderEmail: sendOrderEmailMock,
  processOutbox: vi.fn(async () => ({ attempted: 0, sent: 0 })),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: rpcMock,
    from: fromMock,
  }),
}));

import { requestReturnExchange, updateReturnExchangeStatus } from "../../src/server/services/orders";

const mail: OrderMail = { orderNumber: "RC-10001", customerName: `<script>alert(1)</script>`, totalPaise: 1799800, shippingPaise: 0, items: [{ name: `The <b>Oxford</b>`, size: "8", quantity: 2, unitPaise: 899900 }],
  address: { recipient_name: "A", line1: "1 St", city: "Pune", state: "MH", postal_code: "411001" }, siteUrl: "http://localhost:3000" };

describe("razorpay signatures", () => {
  it("checkout signature: valid, wrong secret, tampered ids", () => {
    const sig = checkoutSignature("order_A", "pay_B", "secret-1");
    expect(verifyCheckoutSignature("order_A", "pay_B", sig, "secret-1")).toBe(true);
    expect(verifyCheckoutSignature("order_A", "pay_B", sig, "secret-2")).toBe(false);
    expect(verifyCheckoutSignature("order_A", "pay_C", sig, "secret-1")).toBe(false);
    expect(verifyCheckoutSignature("order_X", "pay_B", sig, "secret-1")).toBe(false);
    expect(verifyCheckoutSignature("order_A", "pay_B", "", "secret-1")).toBe(false);
    expect(verifyCheckoutSignature("order_A", "pay_B", sig.slice(0, -1), "secret-1")).toBe(false);
  });
  it("webhook signature is over the RAW body (any byte change breaks it)", () => {
    const raw = '{"event":"payment.captured","payload":{}}';
    const sig = webhookSignature(raw, "whsec-12345678");
    expect(verifyWebhookSignature(raw, sig, "whsec-12345678")).toBe(true);
    expect(verifyWebhookSignature(raw + " ", sig, "whsec-12345678")).toBe(false);
    expect(verifyWebhookSignature(JSON.stringify(JSON.parse(raw), null, 1), sig, "whsec-12345678")).toBe(false);
    expect(verifyWebhookSignature(raw, null, "whsec-12345678")).toBe(false);
    expect(verifyWebhookSignature(raw, sig, "")).toBe(false);
  });
  it("only TEST keys are accepted", () => {
    expect(isTestKey("rzp_test_AbC123xyz")).toBe(true);
    expect(isTestKey("rzp_live_AbC123xyz")).toBe(false);
    expect(isTestKey("")).toBe(false); expect(isTestKey(undefined)).toBe(false); expect(isTestKey("rzp_test_")).toBe(false);
  });
});

describe("email templates", () => {
  it("escape customer-controlled values (no HTML injection)", () => {
    for (const t of ["order_confirmation", "payment_confirmation", "order_shipped", "order_cancelled", "refund_issued"] as const) {
      const r = render(t, { ...mail, trackingNumber: "<img src=x onerror=1>", reason: "<script>x</script>" });
      expect(r.html).not.toContain("<script>"); expect(r.html).not.toContain("<img src=x"); expect(r.html).not.toContain("<b>Oxford</b>");
      expect(r.subject).toContain("RC-10001"); expect(r.text.length).toBeGreaterThan(10);
    }
    expect(esc(`"'&<>`)).toBe("&quot;&#39;&amp;&lt;&gt;");
  });
  it("shows money in INR and the tracking number when shipped", () => {
    expect(render("order_confirmation", mail).html).toContain("₹ 17,998");
    expect(render("order_shipped", { ...mail, trackingCarrier: "DTDC", trackingNumber: "AB123" }).text).toContain("AB123");
  });
  it("renders all seven return/exchange templates with HTML escaping, stock verification note, and preferred size", () => {
    const returnTemplates = ["return_requested", "return_approved", "return_rejected"] as const;
    const exchangeTemplates = ["exchange_requested", "exchange_approved", "exchange_rejected", "exchange_completed"] as const;
    const xssNote = `Reason: Size too small | Preferred size: <img src=x onerror=1> UK 9 | Details: <script>alert(2)</script>`;

    for (const t of returnTemplates) {
      const r = render(t, { ...mail, itemName: "The <b>Sport</b>", itemSize: "8", itemQuantity: 1, returnExchangeNote: xssNote });
      expect(r.subject).toContain("RC-10001");
      expect(r.html).toContain("return");
      expect(r.html).not.toContain("<b>Sport</b>");
      expect(r.html).not.toContain("<script>");
      expect(r.html).not.toContain("<img src=x");
      expect(r.text).toContain("The <b>Sport</b> (size 8)");
      expect(r.text).toContain("Note:");
    }

    for (const t of exchangeTemplates) {
      const r = render(t, { ...mail, itemName: "The <b>Sport</b>", itemSize: "8", itemQuantity: 1, returnExchangeNote: xssNote });
      expect(r.subject).toContain("RC-10001");
      expect(r.html.toLowerCase()).toContain("exchange");
      expect(r.html).toContain("Preferred replacement size:");
      expect(r.html).toContain("UK 9");
      expect(r.html).not.toContain("<script>");
      expect(r.html).not.toContain("<img src=x");
      expect(r.text).toContain("Preferred replacement size:");
      expect(r.text).toContain("UK 9");
    }

    expect(render("exchange_requested", { ...mail, itemName: "The Sport", itemSize: "8" }).html).toContain("stock verification");
    expect(render("exchange_approved", { ...mail, itemName: "The Sport", itemSize: "8", preferredSize: "UK 10" }).text).toContain("UK 10");
  });
});

describe("return and exchange email notifications", () => {
  beforeEach(() => {
    sendOrderEmailMock.mockReset();
    rpcMock.mockReset();
    fromMock.mockReset();
    fromMock.mockImplementation((table: string) => {
      if (table === "order_items") {
        const chain = {
          select: () => chain,
          eq: () => chain,
          maybeSingle: async () => ({
            data: { product_name: "The Sport", size_label: "8", quantity: 1, return_exchange_note: "Reason: Size too small | Preferred size: UK 9" },
            error: null,
          }),
        };
        return chain;
      }
      if (table === "orders") {
        const chain = {
          select: () => chain,
          eq: () => chain,
          single: async () => ({
            data: {
              order_number: "RC-10001",
              user_id: "u1",
              email: "customer@example.com",
              total_paise: 629900,
              shipping_paise: 0,
              shipping_address: { recipient_name: "Zak" },
              items: [{ product_name: "The Sport", size_label: "8", quantity: 1, unit_price_paise: 629900 }],
              tracking_carrier: null,
              tracking_number: null,
              cancel_reason: null,
            },
            error: null,
          }),
        };
        return chain;
      }
      const chain = { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: { full_name: "Zak" }, error: null }) };
      return chain;
    });
  });

  it("queues notifications for valid return/exchange transitions", async () => {
    rpcMock.mockResolvedValueOnce({ data: { order_id: "o1", order_item_id: "i1", return_exchange_status: "return_requested" }, error: null });
    await requestReturnExchange("o1", "i1", "return", "u1", "Reason: Fit or comfort issue");
    expect(sendOrderEmailMock).toHaveBeenCalledTimes(1);
    expect(sendOrderEmailMock).toHaveBeenCalledWith("o1", "customer@example.com", "return_requested", expect.objectContaining({ itemName: "The Sport", itemSize: "8" }));

    sendOrderEmailMock.mockClear();
    rpcMock.mockResolvedValueOnce({ data: { order_id: "o1", order_item_id: "i1", return_exchange_status: "exchange_approved" }, error: null });
    await updateReturnExchangeStatus("o1", "i1", "exchange_approved", "admin1", "Stock verified");
    expect(sendOrderEmailMock).toHaveBeenCalledTimes(1);
    expect(sendOrderEmailMock).toHaveBeenCalledWith("o1", "customer@example.com", "exchange_approved", expect.objectContaining({ returnExchangeNote: "Stock verified" }));
  });

  it("does not queue notifications when a transition fails or is duplicated", async () => {
    rpcMock.mockResolvedValueOnce({ data: null, error: { message: "request_already_exists", code: "22023" } });
    await expect(requestReturnExchange("o1", "i1", "exchange", "u1", "Duplicate")).rejects.toThrow();
    expect(sendOrderEmailMock).not.toHaveBeenCalled();

    rpcMock.mockResolvedValueOnce({ data: null, error: { message: "invalid_return_exchange_transition:return_requested -> exchange_approved", code: "22023" } });
    await expect(updateReturnExchangeStatus("o1", "i1", "exchange_approved", "admin1", null)).rejects.toThrow();
    expect(sendOrderEmailMock).not.toHaveBeenCalled();
  });
});

describe("Resend client", () => {
  const args = { to: "a@b.c", subject: "s", html: "<p>x</p>", text: "x", from: "R <r@x.y>" };
  it("sends with bearer auth + idempotency key and returns the provider id", async () => {
    let seen: { url: string; init: RequestInit } | null = null;
    const f = (async (url: string, init: RequestInit) => { seen = { url, init }; return new Response(JSON.stringify({ id: "em_1" }), { status: 200 }); }) as unknown as typeof fetch;
    expect(await sendViaResend({ ...args, idempotencyKey: "k1" }, { apiKey: "re_test", base: "http://mock" }, f)).toEqual({ ok: true, id: "em_1" });
    expect(seen!.url).toBe("http://mock/emails");
    expect((seen!.init.headers as Record<string, string>).authorization).toBe("Bearer re_test");
    expect((seen!.init.headers as Record<string, string>)["idempotency-key"]).toBe("k1");
  });
  it("marks 429/5xx/network errors retryable and 4xx not", async () => {
    const mk = (status: number) => (async () => new Response(JSON.stringify({ message: "x" }), { status })) as unknown as typeof fetch;
    expect((await sendViaResend(args, { apiKey: "k" }, mk(429))).retryable).toBe(true);
    expect((await sendViaResend(args, { apiKey: "k" }, mk(503))).retryable).toBe(true);
    expect((await sendViaResend(args, { apiKey: "k" }, mk(422))).retryable).toBe(false);
    expect((await sendViaResend(args, { apiKey: "k" }, (async () => { throw new Error("down"); }) as unknown as typeof fetch)).retryable).toBe(true);
  });
});