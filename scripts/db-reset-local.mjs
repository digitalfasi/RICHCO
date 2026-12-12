// Refuses to reset anything except the local Supabase stack.
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
const env = readFileSync(".env.local", "utf8");
const url = /^NEXT_PUBLIC_SUPABASE_URL=(.*)$/m.exec(env)?.[1]?.trim() ?? "";
const appEnv = /^APP_ENV=(.*)$/m.exec(env)?.[1]?.trim();
if (appEnv !== "local" || !/^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(url)) {
  console.error(`REFUSED: db reset is local-only. APP_ENV=${appEnv}, URL=${url}`);
  process.exit(1);
}
execSync("npx supabase db reset --local", { stdio: "inherit" });
