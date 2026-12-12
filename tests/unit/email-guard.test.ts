import { describe, expect, it } from "vitest";
import { parseAllowlist, recipientAllowed } from "../../src/server/email/guard";

describe("email recipient allowlist", () => {
  it("empty allowlist allows everyone (no restriction configured)", () => expect(recipientAllowed("a@b.com", [])).toBe(true));
  it("exact addresses, case-insensitive, with display names", () => {
    const l = parseAllowlist(" Owner@Example.com , qa@example.com ");
    expect(recipientAllowed("owner@example.com", l)).toBe(true);
    expect(recipientAllowed("Some One <QA@example.com>", l)).toBe(true);
    expect(recipientAllowed("other@example.com", l)).toBe(false);
  });
  it("@domain entries match the whole domain only (no suffix tricks)", () => {
    const l = parseAllowlist("@richco.in");
    expect(recipientAllowed("x@richco.in", l)).toBe(true);
    expect(recipientAllowed("x@evilrichco.in", l)).toBe(false);
    expect(recipientAllowed("x@richco.in.evil.com", l)).toBe(false);
    expect(recipientAllowed("x@y@richco.in", l)).toBe(false);
  });
});
