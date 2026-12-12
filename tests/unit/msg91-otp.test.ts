import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  consumeOtpToken,
  extractVerifiedPhone,
  hashOtpToken,
  internalPhoneEmail,
  isInternalPhoneEmail,
  maskInternalEmail,
  normalizeMsg91Phone,
  verifyMsg91AccessToken,
} from "../../src/server/services/msg91";

describe("MSG91 phone normalization and internal email masking", () => {
  it("normalizes valid MSG91 phone formats to strict E.164", () => {
    expect(normalizeMsg91Phone("919876543210")).toBe("+919876543210");
    expect(normalizeMsg91Phone("+91 98765 43210")).toBe("+919876543210");
    expect(normalizeMsg91Phone("0091-98765-43210")).toBe("+919876543210");
    expect(normalizeMsg91Phone("012345")).toBeNull();
    expect(normalizeMsg91Phone("not-a-phone")).toBeNull();
  });

  it("extracts verified phone only from successful MSG91 payloads", () => {
    expect(extractVerifiedPhone({ type: "success", message: "919876543210" })).toBe("+919876543210");
    expect(extractVerifiedPhone({ type: "success", data: { mobile: "+919876543210" } })).toBe("+919876543210");
    expect(extractVerifiedPhone({ type: "success", message: "Token verified" })).toBeNull();
    expect(extractVerifiedPhone({ type: "error", message: "919876543210" })).toBeNull();
  });

  it("masks internal @phone.richco.invalid aliases while preserving real emails", () => {
    const alias = internalPhoneEmail("abc");
    expect(alias).toBe("phone+abc@phone.richco.invalid");
    expect(isInternalPhoneEmail(alias)).toBe(true);
    expect(maskInternalEmail(alias)).toBeNull();
    expect(maskInternalEmail("customer@example.com")).toBe("customer@example.com");
    expect(maskInternalEmail(null)).toBeNull();
  });
});

describe("MSG91 verifyAccessToken & replay protection", () => {
  it("verifies valid token via MSG91 endpoint and returns trusted E.164 phone", async () => {
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ type: "success", message: "919876543210" }), { status: 200 }));
    const phone = await verifyMsg91AccessToken("valid-jwt-access-token", { authKey: "test-key", fetchFn: fetchFn as unknown as typeof fetch });
    expect(phone).toBe("+919876543210");
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("rejects invalid or expired tokens with 401 and provider outages with 502", async () => {
    const invalidFetch = vi.fn(async () => new Response(JSON.stringify({ type: "error", message: "expired" }), { status: 401 }));
    await expect(verifyMsg91AccessToken("bad-token", { authKey: "test-key", fetchFn: invalidFetch as unknown as typeof fetch })).rejects.toMatchObject({ status: 401, message: "invalid_or_expired_otp_token" });

    const downFetch = vi.fn(async () => new Response("bad gateway", { status: 503 }));
    await expect(verifyMsg91AccessToken("token", { authKey: "test-key", fetchFn: downFetch as unknown as typeof fetch })).rejects.toMatchObject({ status: 502, message: "otp_verification_unavailable" });
  });

  it("rejects replayed OTP tokens when otp_consumed_tokens returns unique violation (23505)", async () => {
    const insert = vi
      .fn()
      .mockResolvedValueOnce({ error: null })
      .mockResolvedValueOnce({ error: { code: "23505", message: "duplicate key" } });
    const admin = { from: () => ({ insert }) } as unknown as Parameters<typeof consumeOtpToken>[0];

    await expect(consumeOtpToken(admin, "tok-1234567890", "+919876543210", 1_000_000)).resolves.toBeUndefined();
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({
      token_hash: hashOtpToken("tok-1234567890"),
      phone_e164: "+919876543210",
    }));

    await expect(consumeOtpToken(admin, "tok-1234567890", "+919876543210", 1_000_000)).rejects.toMatchObject({
      status: 401,
      message: "otp_token_already_used",
    });
  });
});
