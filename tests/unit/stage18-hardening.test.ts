import { describe, expect, it } from "vitest";
import robots from "../../src/app/robots";

describe("robots.ts", () => {
  it("disallows admin, account, api, checkout, and wishlist while allowing public storefront", () => {
    const out = robots();
    const rules = Array.isArray(out.rules) ? out.rules[0] : out.rules;
    expect(rules.allow).toBe("/");
    expect(rules.disallow).toEqual(["/api/", "/admin", "/account", "/checkout", "/wishlist"]);
    expect(out.sitemap).toMatch(/\/sitemap\.xml$/);
  });
});
