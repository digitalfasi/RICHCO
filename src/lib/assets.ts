/**
 * Image URL resolution. A media reference is either
 *  - an explicit "<bucket>/<path>" (bucket = product-images | site-media), used by all CMS-managed media, or
 *  - a legacy bare V23 filename (the-*.jpg -> product-images, brand marks -> site-media/brand, others -> site-media/editorial).
 * NEXT_PUBLIC_STORAGE_URL (e.g. http://127.0.0.1:55321/storage/v1/object/public) selects Supabase Storage;
 * when unset, legacy names fall back to /public/images/{products,brand,editorial}.
 */
const BRAND = new Set(["richco-wordmark.png", "richco-card-mark.jpg"]);

export function imageUrl(ref: string): string {
  const storage = process.env.NEXT_PUBLIC_STORAGE_URL?.replace(/\/$/, "");
  if (ref.startsWith("product-images/") || ref.startsWith("site-media/")) {
    if (storage) return `${storage}/${ref}`;
    return ref.startsWith("product-images/") ? `/images/products/${ref.slice(15)}` : `/images/${ref.slice(11)}`;
  }
  const kind = ref.startsWith("the-") ? "product" : BRAND.has(ref) ? "brand" : "editorial";
  if (storage) return kind === "product" ? `${storage}/product-images/${ref}` : `${storage}/site-media/${kind}/${ref}`;
  return `/images/${kind === "product" ? "products" : kind}/${ref}`;
}