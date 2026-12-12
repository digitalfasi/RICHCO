import "server-only";
import { revalidatePath, revalidateTag } from "next/cache";
import { after } from "next/server";
import type { Json } from "@/lib/database.types";
import {
  sizeGuideInputSchema,
  type CopyableSizeGuideItem,
  type ProductSizeGuide,
} from "@/lib/size-guides";
import { CMS_TAG, createPublicClient } from "@/lib/supabase/public";
import { HttpError, dbError } from "../http";
import type { Db } from "../repositories/db";

function toGuideModel(row: {
  product_id: string;
  is_enabled: boolean;
  title: string;
  description: string | null;
  size_system: string;
  measurement_unit: string;
  columns: Json;
  rows: Json;
  fit_recommendation: string | null;
  instructions: string | null;
  updated_at?: string;
}): ProductSizeGuide {
  const cols = Array.isArray(row.columns) ? row.columns.map((c) => String(c)) : ["Size", "Measurement"];
  const rowArr = Array.isArray(row.rows)
    ? row.rows.map((r) => (Array.isArray(r) ? r.map((cell) => String(cell ?? "")) : []))
    : [];
  return {
    productId: row.product_id,
    isEnabled: row.is_enabled,
    title: row.title,
    description: row.description,
    sizeSystem: row.size_system,
    measurementUnit: row.measurement_unit,
    columns: cols,
    rows: rowArr,
    fitRecommendation: row.fit_recommendation,
    instructions: row.instructions,
    updatedAt: row.updated_at,
  };
}

function purgeProductSizeGuideCache(slug?: string | null): void {
  revalidateTag(CMS_TAG, { expire: 0 });
  if (slug) revalidatePath(`/product/${slug}`);
  revalidatePath("/", "layout");
  after(() => {
    revalidateTag(CMS_TAG, { expire: 0 });
    if (slug) revalidatePath(`/product/${slug}`);
    revalidatePath("/", "layout");
  });
}

/** Public storefront read: returns the enabled size guide for a specific published product, or null. */
export async function getPublicProductSizeGuide(productId: string): Promise<ProductSizeGuide | null> {
  const db = createPublicClient();
  const { data, error } = await db
    .from("product_size_guides")
    .select("product_id, is_enabled, title, description, size_system, measurement_unit, columns, rows, fit_recommendation, instructions, updated_at")
    .eq("product_id", productId)
    .eq("is_enabled", true)
    .maybeSingle();
  if (error) throw dbError(error);
  return data ? toGuideModel(data) : null;
}

/** Staff/Admin read for the Product Editor Size Guide tab. */
export async function adminGetProductSizeGuide(db: Db, productId: string): Promise<ProductSizeGuide | null> {
  const { data, error } = await db
    .from("product_size_guides")
    .select("product_id, is_enabled, title, description, size_system, measurement_unit, columns, rows, fit_recommendation, instructions, updated_at")
    .eq("product_id", productId)
    .maybeSingle();
  if (error) throw dbError(error);
  return data ? toGuideModel(data) : null;
}

/** Admin-only upsert of an independent product-specific Size Guide + immediate cache revalidation. */
export async function adminUpsertProductSizeGuide(
  db: Db,
  actorId: string,
  productId: string,
  rawInput: unknown,
): Promise<ProductSizeGuide> {
  const input = sizeGuideInputSchema.parse(rawInput);

  const prodRes = await db.from("products").select("id, slug").eq("id", productId).maybeSingle();
  if (prodRes.error) throw dbError(prodRes.error);
  if (!prodRes.data) throw new HttpError(404, "product_not_found");

  const { data, error } = await db
    .from("product_size_guides")
    .upsert(
      {
        product_id: productId,
        is_enabled: input.isEnabled,
        title: input.title,
        description: input.description,
        size_system: input.sizeSystem,
        measurement_unit: input.measurementUnit,
        columns: input.columns as unknown as NonNullable<Json>,
        rows: input.rows as unknown as NonNullable<Json>,
        fit_recommendation: input.fitRecommendation,
        instructions: input.instructions,
        updated_by: actorId,
      },
      { onConflict: "product_id" },
    )
    .select("product_id, is_enabled, title, description, size_system, measurement_unit, columns, rows, fit_recommendation, instructions, updated_at")
    .single();
  if (error) throw dbError(error);

  purgeProductSizeGuideCache(prodRes.data.slug);
  return toGuideModel(data);
}

/** Admin-only removal of a product's Size Guide. */
export async function adminDeleteProductSizeGuide(db: Db, productId: string): Promise<{ ok: true }> {
  const prodRes = await db.from("products").select("id, slug").eq("id", productId).maybeSingle();
  if (prodRes.error) throw dbError(prodRes.error);
  if (!prodRes.data) throw new HttpError(404, "product_not_found");

  const { error } = await db.from("product_size_guides").delete().eq("product_id", productId);
  if (error) throw dbError(error);

  purgeProductSizeGuideCache(prodRes.data.slug);
  return { ok: true };
}

/** Lists existing product size guides so Admin can copy one as an independent starting point. */
export async function adminListCopyableSizeGuides(db: Db, excludeProductId?: string): Promise<CopyableSizeGuideItem[]> {
  let req = db
    .from("product_size_guides")
    .select(
      "product_id, is_enabled, title, description, size_system, measurement_unit, columns, rows, fit_recommendation, instructions, products(id, name, slug)",
    )
    .order("updated_at", { ascending: false });

  if (excludeProductId) req = req.neq("product_id", excludeProductId);
  const { data, error } = await req;
  if (error) throw dbError(error);

  return (data ?? []).map((row) => {
    const prod = (row.products ?? null) as { id?: string; name?: string; slug?: string } | null;
    const model = toGuideModel(row);
    return {
      productId: row.product_id,
      productName: prod?.name ?? "Unknown product",
      productSlug: prod?.slug ?? "",
      sizeSystem: model.sizeSystem,
      measurementUnit: model.measurementUnit,
      rowCount: model.rows.length,
      guide: {
        isEnabled: model.isEnabled,
        title: model.title,
        description: model.description,
        sizeSystem: model.sizeSystem,
        measurementUnit: model.measurementUnit,
        columns: model.columns,
        rows: model.rows,
        fitRecommendation: model.fitRecommendation,
        instructions: model.instructions,
      },
    };
  });
}
