// Uploads public/images/* to Supabase Storage (idempotent upsert). LOCAL ONLY unless ALLOW_REMOTE_UPLOAD=1.
//   products/*  -> bucket product-images/<file>
//   brand/*     -> bucket site-media/brand/<file>
//   editorial/* -> bucket site-media/editorial/<file>
import { createClient } from "@supabase/supabase-js";
import { readFileSync, readdirSync } from "node:fs";

const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
const url = env.NEXT_PUBLIC_SUPABASE_URL;
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(url) && process.env.ALLOW_REMOTE_UPLOAD !== "1") {
  console.error(`REFUSED: ${url} is not local.`); process.exit(1);
}
const db = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const mime = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
const plan = [["products", "product-images", ""], ["brand", "site-media", "brand/"], ["editorial", "site-media", "editorial/"]];
let n = 0;
for (const [dir, bucket, prefix] of plan) {
  for (const f of readdirSync(`public/images/${dir}`)) {
    const { error } = await db.storage.from(bucket).upload(prefix + f, readFileSync(`public/images/${dir}/${f}`), { contentType: mime[f.split(".").pop().toLowerCase()], upsert: true });
    if (error) { console.error(`FAILED ${bucket}/${prefix}${f}: ${error.message}`); process.exitCode = 1; } else n++;
  }
}
console.log(`uploaded ${n} files`);