import { describe, it, expect } from "vitest";
import { publicEnv } from "../../src/lib/env";

describe("env validation", () => {
  it("rejects a missing Supabase URL", () => {
    const old = process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    expect(() => publicEnv()).toThrow();
    process.env.NEXT_PUBLIC_SUPABASE_URL = old;
  });
});
