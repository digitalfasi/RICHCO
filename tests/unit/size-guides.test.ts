import { describe, expect, it } from "vitest";
import {
  DEFAULT_SIZE_GUIDE_TEMPLATE,
  cloneSizeGuideConfig,
  sizeGuideInputSchema,
} from "../../src/lib/size-guides";

describe("sizeGuideInputSchema & cloning", () => {
  it("validates enabled UK and EU size guides with custom columns and units", () => {
    const uk = sizeGuideInputSchema.safeParse({
      ...DEFAULT_SIZE_GUIDE_TEMPLATE,
      isEnabled: true,
    });
    expect(uk.success).toBe(true);

    const eu = sizeGuideInputSchema.safeParse({
      isEnabled: true,
      title: "European Formal Fit",
      description: "Measured in inches.",
      sizeSystem: "EU",
      measurementUnit: "inches",
      columns: ["EU Size", "Foot Length (in)", "Last Width"],
      rows: [
        ["40", "9.8", "Standard"],
        ["41", "10.1", "Standard"],
      ],
      fitRecommendation: "True to EU sizing.",
      instructions: null,
    });
    expect(eu.success).toBe(true);
  });

  it("requires at least one row when enabled, and enforces matching column counts", () => {
    expect(
      sizeGuideInputSchema.safeParse({
        ...DEFAULT_SIZE_GUIDE_TEMPLATE,
        isEnabled: true,
        rows: [],
      }).success,
    ).toBe(false);

    expect(
      sizeGuideInputSchema.safeParse({
        ...DEFAULT_SIZE_GUIDE_TEMPLATE,
        isEnabled: false,
        rows: [],
      }).success,
    ).toBe(true);

    expect(
      sizeGuideInputSchema.safeParse({
        ...DEFAULT_SIZE_GUIDE_TEMPLATE,
        rows: [["8"]], // 1 cell instead of 2 columns
      }).success,
    ).toBe(false);
  });

  it("clones guide configuration without sharing mutable references", () => {
    const original = cloneSizeGuideConfig(DEFAULT_SIZE_GUIDE_TEMPLATE);
    const copy = cloneSizeGuideConfig(original);
    copy.sizeSystem = "US";
    copy.columns[0] = "US Size";
    copy.rows.push(["12", "28.4–29.0 cm"]);

    expect(original.sizeSystem).toBe("UK");
    expect(original.columns[0]).toBe("UK Size");
    expect(original.rows).toHaveLength(DEFAULT_SIZE_GUIDE_TEMPLATE.rows.length);
  });
});
