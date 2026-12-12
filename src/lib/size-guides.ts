import { z } from "zod";

export const SIZE_GUIDE_MIN_COLS = 2;
export const SIZE_GUIDE_MAX_COLS = 6;
export const SIZE_GUIDE_MAX_ROWS = 50;

export interface ProductSizeGuide {
  productId: string;
  isEnabled: boolean;
  title: string;
  description: string | null;
  sizeSystem: string;
  measurementUnit: string;
  columns: string[];
  rows: string[][];
  fitRecommendation: string | null;
  instructions: string | null;
  updatedAt?: string;
}

export interface CopyableSizeGuideItem {
  productId: string;
  productName: string;
  productSlug: string;
  sizeSystem: string;
  measurementUnit: string;
  rowCount: number;
  guide: Omit<ProductSizeGuide, "productId" | "updatedAt">;
}

const cleanText = (v: string) => v.replace(/[<>]/g, "").trim();
const optText = (max: number) =>
  z
    .string()
    .nullish()
    .transform((v) => {
      if (!v) return null;
      const c = cleanText(v);
      return c.length > 0 ? c : null;
    })
    .refine((v) => v === null || v.length <= max, `Must be ${max} characters or fewer.`);

export const sizeGuideInputSchema = z
  .object({
    isEnabled: z.boolean(),
    title: z
      .string()
      .transform(cleanText)
      .refine((v) => v.length >= 1 && v.length <= 120, "Title must be 1–120 characters."),
    description: optText(500),
    sizeSystem: z
      .string()
      .transform(cleanText)
      .refine((v) => v.length >= 1 && v.length <= 32, "Size system is required (max 32 chars)."),
    measurementUnit: z
      .string()
      .transform(cleanText)
      .refine((v) => v.length >= 1 && v.length <= 24, "Measurement unit is required (max 24 chars)."),
    columns: z
      .array(
        z
          .string()
          .transform(cleanText)
          .refine((v) => v.length >= 1 && v.length <= 60, "Column heading must be 1–60 characters."),
      )
      .min(SIZE_GUIDE_MIN_COLS, `At least ${SIZE_GUIDE_MIN_COLS} columns are required.`)
      .max(SIZE_GUIDE_MAX_COLS, `Maximum ${SIZE_GUIDE_MAX_COLS} columns allowed.`),
    rows: z
      .array(
        z.array(
          z
            .string()
            .transform(cleanText)
            .refine((v) => v.length <= 80, "Cell value must be 80 characters or fewer."),
        ),
      )
      .max(SIZE_GUIDE_MAX_ROWS, `Maximum ${SIZE_GUIDE_MAX_ROWS} rows allowed.`),
    fitRecommendation: optText(400),
    instructions: optText(800),
  })
  .superRefine((val, ctx) => {
    const colLen = val.columns.length;
    if (val.isEnabled && val.rows.length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["rows"],
        message: "Add at least one size row before enabling the Size Guide.",
      });
    }
    for (let i = 0; i < val.rows.length; i++) {
      if (val.rows[i].length !== colLen) {
        ctx.addIssue({
          code: "custom",
          path: ["rows", i],
          message: `Row ${i + 1} must have ${colLen} cells.`,
        });
      } else if (!val.rows[i][0]) {
        ctx.addIssue({
          code: "custom",
          path: ["rows", i, 0],
          message: `Row ${i + 1} requires a size value in the first column.`,
        });
      }
    }
  });

export const DEFAULT_SIZE_GUIDE_TEMPLATE: Omit<ProductSizeGuide, "productId" | "updatedAt"> = {
  isEnabled: true,
  title: "Measure, compare, choose.",
  description: "Measure your longest foot from heel to toe while standing and match to the closest length below.",
  sizeSystem: "UK",
  measurementUnit: "cm",
  columns: ["UK Size", "Suggested Foot Length"],
  rows: [
    ["6", "24.2–24.8 cm"],
    ["7", "24.9–25.5 cm"],
    ["8", "25.6–26.2 cm"],
    ["9", "26.3–26.9 cm"],
    ["10", "27.0–27.6 cm"],
    ["11", "27.7–28.3 cm"],
  ],
  fitRecommendation: "True to UK footwear sizing. If between sizes, choose the larger size.",
  instructions: "Place a sheet of paper against a wall, stand with your heel lightly touching the wall, mark the longest toe, and measure in centimetres.",
};

/** Clones a guide configuration cleanly so copying never shares references across products. */
export function cloneSizeGuideConfig(
  source: Omit<ProductSizeGuide, "productId" | "updatedAt">,
): Omit<ProductSizeGuide, "productId" | "updatedAt"> {
  return {
    isEnabled: source.isEnabled,
    title: source.title,
    description: source.description,
    sizeSystem: source.sizeSystem,
    measurementUnit: source.measurementUnit,
    columns: [...source.columns],
    rows: source.rows.map((r) => [...r]),
    fitRecommendation: source.fitRecommendation,
    instructions: source.instructions,
  };
}
