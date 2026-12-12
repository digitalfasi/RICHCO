import { describe, expect, it } from "vitest";
import { allowMemory as allow } from "../../src/server/ratelimit";
import { decodePending, encodePending } from "../../src/server/guest-token";

const SECRET = "unit-test-secret-0123456789";
const ID = "11111111-2222-3333-4444-555555555555";

describe("rate limiter", () => {
  it("allows up to the limit inside the window, then blocks, then recovers", () => {
    const t0 = 1_000_000;
    for (let i = 0; i < 3; i++) expect(allow("k1", 3, 60_000, t0 + i)).toBe(true);
    expect(allow("k1", 3, 60_000, t0 + 10)).toBe(false);
    expect(allow("k1", 3, 60_000, t0 + 61_000)).toBe(true);
  });
  it("keeps separate buckets per key", () => {
    expect(allow("a", 1, 1000, 5)).toBe(true);
    expect(allow("b", 1, 1000, 5)).toBe(true);
    expect(allow("a", 1, 1000, 6)).toBe(false);
  });
});

describe("pending-merge cookie", () => {
  it("round-trips a signed guest id", () => { expect(decodePending(SECRET, encodePending(SECRET, ID))).toBe(ID); });
  it("rejects a forged signature, a different secret, tampered id, expiry and garbage", () => {
    const v = encodePending(SECRET, ID, 1_000_000);
    expect(decodePending("another-secret-0123456789", v, 1_000_000)).toBeNull();
    expect(decodePending(SECRET, v.replace(ID, "99999999-2222-3333-4444-555555555555"), 1_000_000)).toBeNull();
    expect(decodePending(SECRET, v.slice(0, -2) + "xx", 1_000_000)).toBeNull();
    expect(decodePending(SECRET, v, 1_000_000 + 25 * 3600 * 1000)).toBeNull();   // expired
    expect(decodePending(SECRET, "not-a-cookie")).toBeNull();
    expect(decodePending(SECRET, undefined)).toBeNull();
  });
});