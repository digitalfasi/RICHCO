// Simple load generator: node scripts/perf/load.mjs [baseUrl]. Reports p50/p95/p99, throughput, errors per endpoint at two concurrency levels.
const BASE = process.argv[2] ?? "http://localhost:3000";
const SB = "http://127.0.0.1:55321";
const env = Object.fromEntries((await import("node:fs")).readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
const pct = (a, p) => a[Math.min(a.length - 1, Math.floor((p / 100) * a.length))];
async function token(email) { const r = await fetch(`${SB}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY, "content-type": "application/json" }, body: JSON.stringify({ email, password: "Local-Test-Passw0rd!" }) }); return (await r.json()).access_token; }
const adminTok = await token("admin@richco.test");
const cookies = await (async () => { const r = await fetch(`${BASE}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json", origin: BASE }, body: JSON.stringify({ email: "customer@richco.test", password: "Local-Test-Passw0rd!" }) }); return r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; "); })();
const targets = [
  ["GET /", "/"], ["GET /shop/all (up to 500 products)", "/shop/all"], ["GET /product/perf-1500", "/product/perf-1500"],
  ["GET /api/products?pageSize=24", "/api/products?pageSize=24&gender=men"], ["GET /api/products?q=shoe 17", "/api/products?q=shoe%2017"], ["GET /api/health", "/api/health"], ["GET /api/cart (guest)", "/api/cart"],
  ["GET /api/account/orders (customer)", "/api/account/orders", { cookie: cookies }],
  ["GET /api/admin/products?pageSize=25", "/api/admin/products?pageSize=25", { authorization: `Bearer ${adminTok}` }],
  ["GET /api/admin/orders?q=perf-u1", "/api/admin/orders?q=perf-u1", { authorization: `Bearer ${adminTok}` }],
  ["GET /api/admin/inventory?q=PERF150", "/api/admin/inventory?q=PERF150", { authorization: `Bearer ${adminTok}` }],
];
async function run(path, headers, conc, total) {
  const lat = []; let errors = 0, next = 0, bytes = 0; const t0 = performance.now();
  await Promise.all(Array.from({ length: conc }, async () => { while (next++ < total) { const s = performance.now(); try { const r = await fetch(BASE + path, { headers }); const b = await r.arrayBuffer(); bytes = b.byteLength; if (r.status >= 400) errors++; } catch { errors++; } lat.push(performance.now() - s); } }));
  lat.sort((a, b) => a - b); const sec = (performance.now() - t0) / 1000;
  return { p50: pct(lat, 50), p95: pct(lat, 95), p99: pct(lat, 99), rps: total / sec, errors, kb: bytes / 1024 };
}
console.log(`base ${BASE}\n${"endpoint".padEnd(42)} ${"conc".padStart(4)} ${"p50ms".padStart(7)} ${"p95ms".padStart(7)} ${"p99ms".padStart(7)} ${"req/s".padStart(7)} ${"err".padStart(4)} ${"KB".padStart(6)}`);
for (const [name, path, headers = {}] of targets) { await run(path, headers, 2, 4); for (const conc of [10, 50]) { const r = await run(path, headers, conc, conc === 10 ? 200 : 500); console.log(`${name.padEnd(42)} ${String(conc).padStart(4)} ${r.p50.toFixed(1).padStart(7)} ${r.p95.toFixed(1).padStart(7)} ${r.p99.toFixed(1).padStart(7)} ${r.rps.toFixed(0).padStart(7)} ${String(r.errors).padStart(4)} ${r.kb.toFixed(0).padStart(6)}`); } }
