import { randomUUID } from "node:crypto";
import { z } from "zod";
import { adminRoute } from "@/server/admin-route";
import { HttpError, json } from "@/server/http";
import { listMedia, refreshStorefront } from "@/server/services/admin";

const LIMITS = { "product-images": 5 * 1024 * 1024, "site-media": 25 * 1024 * 1024 } as const;
const meta = z.object({ bucket: z.enum(["product-images", "site-media"]), alt: z.string().max(300).optional() });

function sniffImage(b: Uint8Array): { mime: string; ext: string } | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (b.length >= 4 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { mime: "image/png", ext: "png" };
  if (b.length >= 12 && String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP") return { mime: "image/webp", ext: "webp" };
  return null;
}

function sniffVideo(b: Uint8Array): { mime: string; ext: string } | null {
  if (b.length >= 8 && String.fromCharCode(...b.slice(4, 8)) === "ftyp") return { mime: "video/mp4", ext: "mp4" };
  if (b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return { mime: "video/webm", ext: "webm" };
  return null;
}

/** Validated image/video upload (type by file signature, size cap, server-generated name). Runs as the staff user, so Storage RLS applies. */
export const POST = adminRoute({ multipart: true, limit: 30 }, async (a, req) => {
  const form = await req.formData();
  const { bucket, alt } = meta.parse({ bucket: form.get("bucket"), alt: form.get("alt") ?? undefined });
  const file = form.get("file");
  if (!(file instanceof File)) throw new HttpError(422, "file_required");
  if (file.size === 0 || file.size > LIMITS[bucket]) throw new HttpError(413, "file_too_large_or_empty");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniffImage(bytes) ?? (bucket === "site-media" ? sniffVideo(bytes) : null);
  if (!kind) throw new HttpError(415, bucket === "site-media" ? "unsupported_media_type" : "unsupported_image_type");
  const path = bucket === "site-media" ? `cms/${randomUUID()}.${kind.ext}` : `${randomUUID()}.${kind.ext}`;
  const up = await a.db.storage.from(bucket).upload(path, bytes, { contentType: kind.mime, upsert: false });
  if (up.error) throw new HttpError(up.error.message.includes("row-level security") ? 403 : 500, "upload_failed");
  const ins = await a.db.from("media_assets").insert({ bucket, path, alt_text: alt ?? null, mime_type: kind.mime, bytes: file.size, created_by: a.userId }).select("id").single();
  if (ins.error) throw new HttpError(500, "media_record_failed");
  refreshStorefront();
  return json({ id: ins.data.id, bucket, path, ref: `${bucket}/${path}`, mime_type: kind.mime }, 201);
});

const q = z.object({ bucket: z.enum(["product-images", "site-media"]).optional(), q: z.string().max(100).optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(24) });
export const GET = adminRoute({}, async (a, req) => listMedia(a.db, q.parse(Object.fromEntries(new URL(req.url).searchParams))));
