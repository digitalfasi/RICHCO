import { createServer, type Server } from "node:http";
import { randomBytes } from "node:crypto";

/** Local stand-in for the Razorpay REST API (orders, payments, capture, refunds) + a control channel for tests. */
export interface MockPayment { id: string; order_id: string; amount: number; currency: string; status: "created" | "authorized" | "captured" | "failed" | "refunded"; method?: string; error_code?: string; error_description?: string }
export interface MockState { orders: Map<string, { id: string; amount: number; receipt: string }>; payments: Map<string, MockPayment>; refunds: { id: string; payment_id: string; amount: number }[]; failOrders: boolean; failRefund: boolean; calls: string[] }

export function startRazorpayMock(port = 4010): Promise<{ state: MockState; close: () => Promise<void>; reused: boolean }> {
  const state: MockState = { orders: new Map(), payments: new Map(), refunds: [], failOrders: false, failRefund: false, calls: [] };
  const id = (p: string) => `${p}_${randomBytes(7).toString("hex")}`;
  const server: Server = createServer((req, res) => {
    let raw = ""; req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const url = new URL(req.url ?? "/", "http://x"); const body = raw ? JSON.parse(raw) : {};
      const send = (code: number, o: unknown) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
      state.calls.push(`${req.method} ${url.pathname}`);
      if (url.pathname.startsWith("/__control/")) {
        if (url.pathname === "/__control/payment") { state.payments.set(body.id, { currency: "INR", ...body }); return send(200, { ok: true }); }
        if (url.pathname === "/__control/flags") { Object.assign(state, body); return send(200, { ok: true }); }
        return send(404, {});
      }
      const auth = Buffer.from((req.headers.authorization ?? "").replace(/^Basic /, ""), "base64").toString();
      if (!auth.startsWith("rzp_test_")) return send(401, { error: { code: "BAD_REQUEST_ERROR", description: "Authentication failed" } });
      let m: RegExpMatchArray | null;
      if (req.method === "POST" && url.pathname === "/v1/orders") {
        if (state.failOrders) return send(500, { error: { code: "SERVER_ERROR" } });
        const o = { id: id("order"), amount: body.amount, receipt: body.receipt }; state.orders.set(o.id, o);
        return send(200, { ...o, currency: "INR", status: "created" });
      }
      if (req.method === "GET" && (m = url.pathname.match(/^\/v1\/payments\/([^/]+)$/))) { const p = state.payments.get(m[1]); return p ? send(200, p) : send(400, { error: { code: "BAD_REQUEST_ERROR", description: "not found" } }); }
      if (req.method === "POST" && (m = url.pathname.match(/^\/v1\/payments\/([^/]+)\/capture$/))) { const p = state.payments.get(m[1]); if (!p) return send(400, {}); p.status = "captured"; return send(200, p); }
      if (req.method === "POST" && (m = url.pathname.match(/^\/v1\/payments\/([^/]+)\/refund$/))) {
        if (state.failRefund) return send(500, { error: { code: "SERVER_ERROR" } });
        const p = state.payments.get(m[1]); if (!p) return send(400, {});
        const r = { id: id("rfnd"), payment_id: p.id, amount: body.amount ?? p.amount, status: "processed" }; state.refunds.push(r); return send(200, r);
      }
      send(404, { error: { code: "NOT_FOUND" } });
    });
  });
  return new Promise((resolve) => {
    server.once("error", () => resolve({ state, close: async () => undefined, reused: true }));   // already running (e.g. started by another test file)
    server.listen(port, "127.0.0.1", () => resolve({ state, reused: false, close: () => new Promise<void>((r) => server.close(() => r())) }));
  });
}

/** Control helpers talk to whichever mock instance is listening (so separate test processes can share it). */
export const mockUrl = process.env.RAZORPAY_MOCK_URL ?? "http://127.0.0.1:4010";
export const registerPayment = (p: Omit<MockPayment, "currency">) => fetch(`${mockUrl}/__control/payment`, { method: "POST", body: JSON.stringify(p) });
export const setMockFlags = (f: { failOrders?: boolean; failRefund?: boolean }) => fetch(`${mockUrl}/__control/flags`, { method: "POST", body: JSON.stringify(f) });