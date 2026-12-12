import { describe, expect, it } from "vitest";
import {
  exchangeWindowDays,
  resolveCartEligibility,
  resolveProductPayment,
  resolveProductReturnExchange,
  resolveProductShipping,
  returnWindowDays,
} from "../../src/lib/policy";
import {
  checkoutSignature,
  isTestKey,
  verifyCheckoutSignature,
  verifyWebhookSignature,
  webhookSignature,
} from "../../src/server/payments/crypto";

describe("commerce policy resolution", () => {
  it("keeps global COD and online switches authoritative over product overrides", () => {
    const settings = { "payments.cod_enabled": false, "payments.online_enabled": false };
    expect(resolveProductPayment(settings, "both", true)).toEqual({ cod: false, online: false });
    expect(resolveProductPayment(settings, "cod_only", true)).toEqual({ cod: false, online: false });
    expect(resolveProductPayment(settings, "online_only", true)).toEqual({ cod: false, online: false });
  });

  it("blocks online payment unless gateway is enabled AND verified ready", () => {
    const settings = { "payments.cod_enabled": true, "payments.online_enabled": true };
    expect(resolveProductPayment(settings, "both", false)).toEqual({ cod: true, online: false });
    expect(resolveProductPayment(settings, "both", true)).toEqual({ cod: true, online: true });
  });

  it("computes mixed-cart payment and shipping intersection", () => {
    const settings = { "payments.cod_enabled": true, "payments.online_enabled": true, "shipping.enabled": true };
    const codAndBoth = resolveCartEligibility(settings, [
      { name: "Product A", payment_policy: "both" },
      { name: "Product B", payment_policy: "cod_only" },
    ], true);
    expect(codAndBoth.codEligible).toBe(true);
    expect(codAndBoth.onlineEligible).toBe(false);
    expect(codAndBoth.shippingEligible).toBe(true);

    const conflict = resolveCartEligibility(settings, [
      { name: "Product A", payment_policy: "cod_only" },
      { name: "Product B", payment_policy: "online_only", shipping_policy: "unavailable" },
    ], true);
    expect(conflict.codEligible).toBe(false);
    expect(conflict.onlineEligible).toBe(false);
    expect(conflict.shippingEligible).toBe(false);
    expect(conflict.blockedShippingProducts).toEqual(["Product B"]);
  });

  it("never invents unconfigured return/exchange windows or shipping estimates", () => {
    const settings = {
      "returns.enabled": true,
      "returns.window_days": null,
      "exchanges.enabled": false,
      "exchanges.window_days": null,
      "shipping.enabled": true,
      "shipping.delivery_estimate": null,
      "shipping.service_areas": null,
    };
    const re = resolveProductReturnExchange(settings, null);
    expect(re.returns).toBe(true);
    expect(re.exchanges).toBe(false);
    expect(re.returnsWindowDays).toBeNull();
    expect(re.exchangesWindowDays).toBeNull();

    const ship = resolveProductShipping(settings, null);
    expect(ship.available).toBe(true);
    expect(ship.deliveryEstimate).toBeNull();
    expect(ship.serviceAreas).toBeNull();
  });

  it("enforces global return/exchange switches and product-level restrictions", () => {
    const bothEnabled = { "returns.enabled": true, "exchanges.enabled": true };
    expect(resolveProductReturnExchange(bothEnabled, "returns_only")).toMatchObject({ returns: true, exchanges: false });
    expect(resolveProductReturnExchange(bothEnabled, "exchanges_only")).toMatchObject({ returns: false, exchanges: true });
    expect(resolveProductReturnExchange(bothEnabled, "none")).toMatchObject({ returns: false, exchanges: false });

    const bothDisabled = { "returns.enabled": false, "exchanges.enabled": false };
    expect(resolveProductReturnExchange(bothDisabled, "both")).toMatchObject({ returns: false, exchanges: false });
  });

  it("blocks shipping when global shipping is disabled or product shipping_policy is unavailable", () => {
    expect(resolveProductShipping({ "shipping.enabled": false }, "available").available).toBe(false);
    expect(resolveProductShipping({ "shipping.enabled": true }, "unavailable").available).toBe(false);
    expect(resolveCartEligibility({ "shipping.enabled": true }, [{ name: "Boot", shipping_policy: "unavailable" }], true).shippingEligible).toBe(false);
  });

  it("respects return/exchange window days and global enabled switches", () => {
    const s = {
      "returns.enabled": true,
      "returns.window_days": 14,
      "exchanges.enabled": false,
      "exchanges.window_days": 7,
    };
    expect(returnWindowDays(s)).toBe(14);
    expect(exchangeWindowDays(s)).toBeNull();
    expect(resolveProductReturnExchange(s, "both")).toMatchObject({
      returns: true,
      exchanges: false,
      returnsWindowDays: 14,
      exchangesWindowDays: null,
    });
  });

  it("resolves the full global x product return/exchange matrix and handles missing/invalid settings safely", () => {
    const both = { "returns.enabled": true, "exchanges.enabled": true, "returns.window_days": 7, "exchanges.window_days": 7 };
    const returnsOnly = { "returns.enabled": true, "exchanges.enabled": false, "returns.window_days": 7, "exchanges.window_days": 7 };
    const exchangesOnly = { "returns.enabled": false, "exchanges.enabled": true, "returns.window_days": 7, "exchanges.window_days": 7 };
    const neither = { "returns.enabled": false, "exchanges.enabled": false };

    // 1. Global both + default
    expect(resolveProductReturnExchange(both, null)).toMatchObject({ returns: true, exchanges: true, returnsWindowDays: 7, exchangesWindowDays: 7 });
    // 2. Global both + returns_only
    expect(resolveProductReturnExchange(both, "returns_only")).toMatchObject({ returns: true, exchanges: false, returnsWindowDays: 7, exchangesWindowDays: null });
    // 3. Global both + exchanges_only
    expect(resolveProductReturnExchange(both, "exchanges_only")).toMatchObject({ returns: false, exchanges: true, returnsWindowDays: null, exchangesWindowDays: 7 });
    // 4. Global both + unavailable (none)
    expect(resolveProductReturnExchange(both, "none")).toMatchObject({ returns: false, exchanges: false, returnsWindowDays: null, exchangesWindowDays: null });
    // 5. Global returns_only + exchanges_only override (global switch blocks exchanges)
    expect(resolveProductReturnExchange(returnsOnly, "exchanges_only")).toMatchObject({ returns: false, exchanges: false, returnsWindowDays: null, exchangesWindowDays: null });
    // 6. Global exchanges_only + default
    expect(resolveProductReturnExchange(exchangesOnly, null)).toMatchObject({ returns: false, exchanges: true, returnsWindowDays: null, exchangesWindowDays: 7 });
    // 7. Global neither + default
    expect(resolveProductReturnExchange(neither, null)).toMatchObject({ returns: false, exchanges: false, returnsWindowDays: null, exchangesWindowDays: null });

    // Missing / invalid configuration
    expect(resolveProductReturnExchange({}, null)).toMatchObject({
      returns: true,
      exchanges: false,
      returnsWindowDays: null,
      exchangesWindowDays: null,
      returnsConditions: null,
      exchangesConditions: null,
    });
    expect(
      resolveProductReturnExchange(
        { "returns.enabled": "invalid", "exchanges.enabled": "true", "returns.window_days": "14", "exchanges.window_days": Number.NaN },
        "both",
      ),
    ).toMatchObject({ returns: true, exchanges: false, returnsWindowDays: null, exchangesWindowDays: null });
  });

  it("verifies checkout and webhook signatures and rejects live/missing keys", () => {
    const secret = "unit_test_secret_not_real";
    const orderId = "order_test_123";
    const paymentId = "pay_test_456";
    const sig = checkoutSignature(orderId, paymentId, secret);
    expect(verifyCheckoutSignature(orderId, paymentId, sig, secret)).toBe(true);
    expect(verifyCheckoutSignature(orderId, "pay_tampered", sig, secret)).toBe(false);
    expect(verifyCheckoutSignature(orderId, paymentId, "", secret)).toBe(false);

    const raw = JSON.stringify({ event: "refund.processed", payload: { refund: { entity: { id: "rfnd_1", amount: 5000 } } } });
    const whSig = webhookSignature(raw, secret);
    expect(verifyWebhookSignature(raw, whSig, secret)).toBe(true);
    expect(verifyWebhookSignature(raw + " ", whSig, secret)).toBe(false);
    expect(verifyWebhookSignature(raw, null, secret)).toBe(false);

    expect(isTestKey("rzp_test_AbC123")).toBe(true);
    expect(isTestKey("rzp_live_AbC123")).toBe(false);
    expect(isTestKey(undefined)).toBe(false);
  });
});
