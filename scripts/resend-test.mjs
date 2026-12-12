// Controlled Resend test. Usage: node scripts/resend-test.mjs --to you@example.com [--send]
// Default is a DRY RUN (sends nothing, makes no network call). A real send needs --send AND a RESEND_API_KEY AND the recipient in EMAIL_ALLOWLIST.
// Sends exactly one fixed test message. See docs/RESEND_TEST_PROCEDURE.md.
import { readFileSync, existsSync } from "node:fs";

if (existsSync(".env.local")) {
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/\s+#.*$/, "").replace(/^["']|["']$/g, "");
  }
}
const arg = (n) => { const i = process.argv.indexOf(n); return i > -1 ? process.argv[i + 1] : undefined; };
const to = arg("--to"), send = process.argv.includes("--send");
const fail = (m) => { console.error("✗ " + m); process.exit(1); };

if (!to || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) fail("pass a single valid recipient: --to you@example.com");
const allow = (process.env.EMAIL_ALLOWLIST ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
const addr = to.toLowerCase();
const allowed = allow.length > 0 && allow.some((a) => (a.startsWith("@") ? addr.endsWith(a) && addr.split("@").length === 2 : addr === a));
const from = process.env.EMAIL_FROM || "RICHCO <onboarding@resend.dev>";
const payload = { from, to: [to], subject: "RICHCO email integration test", text: "This is a one-off test message from the RICHCO integration check. No action needed.", html: "<p>This is a one-off test message from the RICHCO integration check. No action needed.</p>" };

console.log("Mode      :", send ? "SEND" : "DRY RUN (nothing will be sent)");
console.log("From      :", from);
console.log("To        :", to, allowed ? "(allowlisted)" : "(NOT in EMAIL_ALLOWLIST)");
console.log("API key   :", process.env.RESEND_API_KEY ? "present (not printed)" : "missing");
console.log("Request   :", JSON.stringify({ ...payload, html: "<…>" }));
if (!send) { console.log("\nDry run complete. Re-run with --send to deliver this one message."); process.exit(0); }
if (!process.env.RESEND_API_KEY) fail("RESEND_API_KEY is not set");
if (!allowed) fail("recipient is not in EMAIL_ALLOWLIST; refusing to send");

const res = await fetch("https://api.resend.com/emails", {
  method: "POST",
  headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json", "idempotency-key": `richco-test-${addr}-${new Date().toISOString().slice(0, 13)}` },
  body: JSON.stringify(payload),
});
const body = await res.json().catch(() => ({}));
if (!res.ok) fail(`Resend responded ${res.status}: ${body.message ?? body.name ?? "error"}`);
console.log("✓ Accepted by Resend, id:", body.id);
