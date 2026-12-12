// Creates a LOCAL user with an optional role. Refuses non-local targets. The password is typed at a hidden prompt: it is never a command-line argument.
//   node scripts/create-user.mjs <email> [admin|staff|customer]            create (refuses if the email already exists)
//   node scripts/create-user.mjs <email> [role] --update-existing           also allow changing an EXISTING user's password and role
//   node scripts/create-user.mjs <email> [role] --dry-run                   checks target/args/whether the user exists; no prompt, nothing written
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { MIN_PASSWORD_LENGTH, passwordProblems, validEmail } from "./lib/password.mjs";

// No process.exit() after network calls (it can crash Node on Windows with a libuv assertion): stop by throwing, then set the exit code.
try {

const flags = process.argv.slice(2).filter((a) => a.startsWith("--")), pos = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const [email, role = "customer", extra] = pos;
const stop = (code) => Object.assign(new Error("stop"), { stop: true, code });
const fail = (m, code = 1) => { console.error(m); throw stop(code); };
if (extra !== undefined || !["admin", "staff", "customer"].includes(role) || !validEmail(email))
  fail("usage: create-user.mjs <email> [admin|staff|customer] [--dry-run] [--update-existing]\nThe password is NOT an argument: you will be asked for it with hidden input.");
const dryRun = flags.includes("--dry-run"), allowUpdate = flags.includes("--update-existing");
if (flags.some((f) => !["--dry-run", "--update-existing"].includes(f))) fail("unknown option");

const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(env.NEXT_PUBLIC_SUPABASE_URL)) fail("REFUSED: not a local Supabase URL");
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const list = await db.auth.admin.listUsers({ perPage: 1000 });
if (list.error) fail("could not reach local Supabase: " + list.error.message);
const existing = list.data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
if (dryRun) { console.log(`DRY RUN: target ${new URL(env.NEXT_PUBLIC_SUPABASE_URL).host} (local); ${email} ${existing ? "ALREADY EXISTS" : "does not exist"}; role would be ${role}. Nothing was written.`); throw stop(0); }
if (existing && !allowUpdate) fail(`REFUSED: ${email} already exists. Nothing was changed. (Use --update-existing only if you really want to replace its password and role.)`);

/** Hidden prompt: raw mode, nothing echoed, supports paste and backspace, Ctrl+C aborts. */
function ask(label) {
  return new Promise((resolve) => {
    const { stdin, stdout } = process; let s = "";
    stdout.write(label); stdin.setRawMode(true); stdin.resume(); stdin.setEncoding("utf8");
    const on = (chunk) => {
      for (const c of chunk) {
        if (c === "\r" || c === "\n") { stdin.off("data", on); stdin.setRawMode(false); stdin.pause(); stdout.write("\n"); return resolve(s); }
        if (c === "\u0003") { stdout.write("\n"); process.exit(130); }
        if (c === "\u007f" || c === "\b") s = s.slice(0, -1); else if (c >= " ") s += c;
      }
    };
    stdin.on("data", on);
  });
}
if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== "function") fail("REFUSED: run this in an interactive terminal so the password can be typed hidden (it is never read from arguments, files or pipes).");

let password;
for (let tries = 0; ; tries++) {
  password = await ask(`Password for ${email} (hidden, min ${MIN_PASSWORD_LENGTH} chars, upper + lower + digit): `);
  const problems = passwordProblems(password);
  if (problems.length) { console.error(`Too weak — needs ${problems.join(", ")}.`); if (tries >= 2) fail("Giving up."); continue; }
  if (password !== (await ask("Repeat the password: "))) { console.error("The two entries do not match."); if (tries >= 2) fail("Giving up."); continue; }
  break;
}

let id;
if (existing) { id = existing.id; const u = await db.auth.admin.updateUserById(id, { password, email_confirm: true }); if (u.error) fail(u.error.message); }
else { const c = await db.auth.admin.createUser({ email, password, email_confirm: true }); if (c.error) fail(c.error.message); id = c.data.user.id; }
password = "";
await db.from("user_roles").delete().eq("user_id", id);
if (role !== "customer") { const r = await db.from("user_roles").insert({ user_id: id, role }); if (r.error) fail(r.error.message); }
console.log(`${email} -> ${role} (${id}) [${existing ? "updated" : "created"}, local Supabase]`);
} catch (e) {
  if (e?.stop) process.exitCode = e.code; else { console.error(e instanceof Error ? e.message : "unexpected error"); process.exitCode = 1; }
}
