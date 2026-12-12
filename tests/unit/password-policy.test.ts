import { describe, expect, it } from "vitest";
import { passwordProblems, validEmail } from "../../scripts/lib/password.mjs";

describe("create-user password policy (mirrors supabase/config.toml)", () => {
  it("accepts a strong password", () => expect(passwordProblems("Abcdefghi1")).toEqual([]));
  it("rejects short / missing classes and never echoes the password", () => {
    expect(passwordProblems("Ab1")).toContain("at least 10 characters");
    expect(passwordProblems("abcdefghij1")).toContain("an uppercase letter");
    expect(passwordProblems("ABCDEFGHIJ1")).toContain("a lowercase letter");
    expect(passwordProblems("Abcdefghijk")).toContain("a digit");
    expect(passwordProblems("x".repeat(80) + "A1")).toContain("at most 72 characters");
    expect(JSON.stringify(passwordProblems("SecretPass"))).not.toContain("SecretPass");
  });
  it("validates emails", () => { expect(validEmail("a@b.co")).toBe(true); expect(validEmail("nope")).toBe(false); expect(validEmail(undefined)).toBe(false); });
});
