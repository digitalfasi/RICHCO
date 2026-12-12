import { formatMoney } from "./format";
import type { PublicSettings } from "./types";

/** All business-policy copy derives from the `settings` table. Unset (null) values never produce a claim. */
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const bool = (v: unknown, fallback: boolean): boolean => (typeof v === "boolean" ? v : fallback);

export type PaymentPolicyOverride = "both" | "cod_only" | "online_only" | "none" | null | undefined;
export type ReturnExchangeOverride = "both" | "returns_only" | "exchanges_only" | "none" | null | undefined;
export type ShippingPolicyOverride = "available" | "unavailable" | null | undefined;

export const freeShippingThresholdPaise = (s: PublicSettings) => num(s["shipping.free_threshold_paise"]);
export const flatShippingFeePaise = (s: PublicSettings) => num(s["shipping.flat_fee_paise"]);
export const returnWindowDays = (s: PublicSettings) => (s["returns.enabled"] === false ? null : num(s["returns.window_days"]));
export const exchangeWindowDays = (s: PublicSettings) => (s["exchanges.enabled"] === true ? num(s["exchanges.window_days"]) : null);
export const pricesIncludeTax = (s: PublicSettings) => s["tax.prices_include_tax"] === true;

export function topbarOffer(s: PublicSettings): string | null {
  const t = freeShippingThresholdPaise(s);
  return t === null ? null : `Complimentary shipping on orders above ${formatMoney(t)}`;
}

export function shippingLabel(s: PublicSettings, subtotalPaise: number): string {
  const t = freeShippingThresholdPaise(s);
  return t !== null && subtotalPaise >= t ? "Complimentary" : "At checkout";
}

export function resolveProductPayment(s: PublicSettings, override: PaymentPolicyOverride, onlineGatewayReady = false) {
  const globalCod = bool(s["payments.cod_enabled"], true);
  const globalOnline = bool(s["payments.online_enabled"], false) && onlineGatewayReady;
  const itemCod = override === "both" || override === "cod_only" ? true : override === "online_only" || override === "none" ? false : true;
  const itemOnline = override === "both" || override === "online_only" ? true : override === "cod_only" || override === "none" ? false : true;
  return { cod: globalCod && itemCod, online: globalOnline && itemOnline };
}

export function resolveProductReturnExchange(s: PublicSettings, override: ReturnExchangeOverride) {
  const globalRet = bool(s["returns.enabled"], true);
  const globalExc = bool(s["exchanges.enabled"], false);
  const itemRet = override === "both" || override === "returns_only" ? true : override === "exchanges_only" || override === "none" ? false : true;
  const itemExc = override === "both" || override === "exchanges_only" ? true : override === "returns_only" || override === "none" ? false : true;
  const returns = globalRet && itemRet;
  const exchanges = globalExc && itemExc;
  return {
    returns,
    exchanges,
    returnsWindowDays: returns ? num(s["returns.window_days"]) : null,
    exchangesWindowDays: exchanges ? num(s["exchanges.window_days"]) : null,
    returnsConditions: returns ? str(s["returns.conditions"]) : null,
    exchangesConditions: exchanges ? str(s["exchanges.conditions"]) : null,
  };
}

export function resolveProductShipping(s: PublicSettings, override: ShippingPolicyOverride) {
  const globalShip = bool(s["shipping.enabled"], true);
  const available = globalShip && (override === "unavailable" ? false : true);
  return {
    available,
    flatFeePaise: available ? flatShippingFeePaise(s) : null,
    freeThresholdPaise: available ? freeShippingThresholdPaise(s) : null,
    deliveryEstimate: available ? str(s["shipping.delivery_estimate"]) : null,
    serviceAreas: available ? str(s["shipping.service_areas"]) : null,
    instructions: available ? str(s["shipping.instructions"]) : null,
  };
}

export function resolveCartEligibility(
  s: PublicSettings,
  items: { name: string; payment_policy?: PaymentPolicyOverride; shipping_policy?: ShippingPolicyOverride }[],
  onlineGatewayReady = false,
) {
  let codEligible = items.length > 0;
  let onlineEligible = items.length > 0;
  let shippingEligible = items.length > 0;
  const blockedShippingProducts: string[] = [];

  for (const it of items) {
    const pay = resolveProductPayment(s, it.payment_policy, onlineGatewayReady);
    const ship = resolveProductShipping(s, it.shipping_policy);
    if (!pay.cod) codEligible = false;
    if (!pay.online) onlineEligible = false;
    if (!ship.available) {
      shippingEligible = false;
      blockedShippingProducts.push(it.name);
    }
  }
  return { codEligible, onlineEligible, shippingEligible, blockedShippingProducts };
}
