import { NextResponse } from "next/server";
import { z } from "zod";
import { handleError, json } from "@/server/http";
import { rateLimit } from "@/server/limits";
import { getProductsPage } from "@/server/services/catalog";

const list = () => z.string().max(300).optional().transform((v) => (v ? v.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 20) : undefined));
const query = z.object({
  q: z.string().trim().max(60).optional(),
  gender: z.enum(["men", "women", "unisex"]).optional(),
  collection: z.string().regex(/^[a-z0-9-]+$/).max(60).optional(),
  genders: list(), collections: list(), styles: list(), colors: list(),
  max: z.coerce.number().int().min(0).max(100_000_000).optional(),
  sort: z.enum(["featured", "low", "high"]).optional(),
  isNew: z.enum(["1"]).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(60).default(24),
});

/** Public, paginated catalogue API (published products only; filtering happens in the database). */
export async function GET(req: Request) {
  const limited = await rateLimit(req, "products", 240);
  if (limited) return limited;
  try {
    const sp = Object.fromEntries(new URL(req.url).searchParams);
    const { q, gender, collection, genders, collections, styles, colors, max, sort, isNew, page, pageSize } = query.parse(sp);
    const { products, total } = await getProductsPage({ gender, collection, genders, collections, styles, colors, maxPaise: max, sort, newOnly: isNew === "1", limit: q ? 500 : pageSize, offset: q ? 0 : (page - 1) * pageSize });
    // public catalogue pages are safe to cache at a CDN briefly (published data only)
    if (!q) return NextResponse.json({ products, total, page, pageSize }, { headers: { "cache-control": "public, s-maxage=30, stale-while-revalidate=120" } });
    const needle = q.toLowerCase();
    const hits = products.filter((p) => [p.name, p.gender, p.style, p.color].join(" ").toLowerCase().includes(needle));
    return json({ products: hits.slice(0, 24), total: hits.length, page: 1, pageSize: 24 });
  } catch (e) {
    return handleError(e);
  }
}