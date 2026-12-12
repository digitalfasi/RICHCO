import "server-only";
import { HttpError } from "../http";
import { errInfo, log } from "../log";
import { createAdminClient } from "@/lib/supabase/admin";
import { render, type OrderMail, type Template } from "./templates";
import { sendViaResend } from "./resend";
import { parseAllowlist, recipientAllowed, replayBacklog } from "./guard";

/**
 * Transactional email: every message is written to `email_outbox` first, then delivered by the configured provider.
 * EMAIL_MODE=outbox (default): NOTHING is sent; rows are marked `not_sent` (never reported as sent).
 * EMAIL_MODE=resend + RESEND_API_KEY: sent via Resend with retry/backoff (max 5 attempts).
 */
const MAX_ATTEMPTS = 5;
export function emailConfig() {
  const mode = process.env.EMAIL_MODE === "resend" ? "resend" : "outbox";
  const apiKey = process.env.RESEND_API_KEY;
  return { mode, apiKey, from: process.env.EMAIL_FROM || "RICHCO <orders@example.invalid>", base: process.env.RESEND_API_BASE, live: mode === "resend" && !!apiKey };
}

type Row = { id: string; to_email: string; subject: string; html: string; text_body: string; attempts: number };

async function attempt(row: Row): Promise<"sent" | "failed" | "not_sent"> {
  const db = createAdminClient(); const cfg = emailConfig();
  if (!cfg.live) {
    await db.from("email_outbox").update({ status: "not_sent", last_error: cfg.mode === "resend" ? "resend_api_key_missing" : "email_mode_outbox" }).eq("id", row.id);
    return "not_sent";
  }
  if (!recipientAllowed(row.to_email, parseAllowlist(process.env.EMAIL_ALLOWLIST))) {   // controlled-test guard: never mail anyone outside the allowlist
    await db.from("email_outbox").update({ status: "not_sent", last_error: "recipient_not_allowlisted" }).eq("id", row.id);
    return "not_sent";
  }
  const r = await sendViaResend({ to: row.to_email, subject: row.subject, html: row.html, from: cfg.from, text: row.text_body, idempotencyKey: row.id }, { apiKey: cfg.apiKey!, base: cfg.base });
  if (r.ok) { await db.from("email_outbox").update({ status: "sent", provider_id: r.id, sent_at: new Date().toISOString(), attempts: row.attempts + 1, last_error: null }).eq("id", row.id); return "sent"; }
  const attempts = row.attempts + 1;
  await db.from("email_outbox").update({ status: "failed", attempts, last_error: r.error, next_attempt_at: new Date(Date.now() + 2 ** attempts * 60_000).toISOString() }).eq("id", row.id);
  return "failed";
}

/** Queue + try once; never throws (a mail problem must never break an order). */
export async function sendOrderEmail(orderId: string | null, to: string | null | undefined, template: Template, data: OrderMail): Promise<void> {
  if (!to) return;
  try {
    const r = render(template, data);
    const ins = await createAdminClient().from("email_outbox").insert({ order_id: orderId, to_email: to, template, subject: r.subject, html: r.html, text_body: r.text }).select("id, to_email, subject, html, text_body, attempts").single();
    if (ins.data) await attempt(ins.data);
  } catch (e) { log("error", "email_enqueue_failed", errInfo(e)); }
}

/** Retries due `pending`/`failed` rows (and old `not_sent` rows only when EMAIL_REPLAY_BACKLOG=true; see guard.ts). */
export async function processOutbox(limit = 20): Promise<{ attempted: number; sent: number }> {
  const db = createAdminClient(); const live = emailConfig().live;
  const statuses = live && replayBacklog() ? ["pending", "failed", "not_sent"] : ["pending", "failed"];
  const { data } = await db.from("email_outbox").select("id, to_email, subject, html, text_body, attempts").in("status", statuses).lt("attempts", MAX_ATTEMPTS).lte("next_attempt_at", new Date().toISOString()).order("created_at").limit(limit);
  let sent = 0;
  for (const row of data ?? []) if ((await attempt(row)) === "sent") sent++;
  return { attempted: data?.length ?? 0, sent };
}
export async function retryEmail(id: string): Promise<"sent" | "failed" | "not_sent"> {
  const { data } = await createAdminClient().from("email_outbox").select("id, to_email, subject, html, text_body, attempts").eq("id", id).single();
  if (!data) throw new HttpError(404, "not_found");
  return attempt(data);
}