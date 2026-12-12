"use client";

import { useState } from "react";
import { formatMoney } from "@/lib/format";

export function PdpDeliveryCheck({
  shippingAvailable,
  deliveryEstimate,
  serviceAreas,
  flatFeePaise,
  freeThresholdPaise,
  codAvailable,
  onlineAvailable,
}: {
  shippingAvailable: boolean;
  deliveryEstimate: string | null;
  serviceAreas: string | null;
  flatFeePaise: number | null;
  freeThresholdPaise: number | null;
  codAvailable: boolean;
  onlineAvailable: boolean;
}) {
  const [pin, setPin] = useState("");
  const [checkedPin, setCheckedPin] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const clean = pin.trim();
    if (!/^[1-9]\d{5}$/.test(clean)) {
      setErr("Enter a valid 6-digit PIN code.");
      setCheckedPin(null);
      return;
    }
    setErr(null);
    setCheckedPin(clean);
  }

  return (
    <div className="pdpPinBox">
      <div className="pdpPinHead">Delivery check</div>
      <form className="pdpPinForm" onSubmit={submit}>
        <input
          type="text"
          inputMode="numeric"
          maxLength={6}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
          placeholder="Enter 6-digit pincode"
          aria-label="Enter 6-digit delivery pincode"
        />
        <button type="submit">Check →</button>
      </form>
      {err && <p className="pdpPinErr" role="alert">{err}</p>}
      {checkedPin && (
        <div className="pdpPinResult" role="status">
          {!shippingAvailable ? (
            <span>Shipping is currently unavailable for this product.</span>
          ) : (
            <>
              <div>
                <b>PIN {checkedPin}:</b>{" "}
                {deliveryEstimate ?? (serviceAreas ? `Serviceable (${serviceAreas})` : "Eligible for standard delivery")}
              </div>
              <div className="pdpPinMeta">
                {freeThresholdPaise !== null && flatFeePaise !== null
                  ? `Shipping ${formatMoney(flatFeePaise)} · Complimentary above ${formatMoney(freeThresholdPaise)}`
                  : freeThresholdPaise !== null
                    ? `Complimentary shipping above ${formatMoney(freeThresholdPaise)}`
                    : flatFeePaise !== null
                      ? `Shipping ${formatMoney(flatFeePaise)}`
                      : "Shipping charges confirmed at checkout"}
                {codAvailable || onlineAvailable
                  ? ` · ${[codAvailable ? "COD" : null, onlineAvailable ? "Online payment" : null].filter(Boolean).join(" & ")} available`
                  : ""}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
