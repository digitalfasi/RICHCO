/** Minimal Resend REST client (no SDK dependency). `fetchImpl` is injectable for tests. */
export interface SendArgs { to: string; subject: string; html: string; text: string; from: string; idempotencyKey?: string }
export interface SendResult { ok: boolean; id?: string; error?: string; retryable?: boolean }

export async function sendViaResend(a: SendArgs, cfg: { apiKey: string; base?: string }, fetchImpl: typeof fetch = fetch): Promise<SendResult> {
  try {
    const res = await fetchImpl(`${(cfg.base ?? "https://api.resend.com").replace(/\/$/, "")}/emails`, {
      method: "POST",
      headers: { authorization: `Bearer ${cfg.apiKey}`, "content-type": "application/json", ...(a.idempotencyKey ? { "idempotency-key": a.idempotencyKey } : {}) },
      body: JSON.stringify({ from: a.from, to: [a.to], subject: a.subject, html: a.html, text: a.text }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok && body.id) return { ok: true, id: body.id };
    return { ok: false, error: `resend_${res.status}:${String(body.message ?? body.name ?? "error").slice(0, 200)}`, retryable: res.status === 429 || res.status >= 500 };
  } catch (e) {
    return { ok: false, error: `resend_network:${e instanceof Error ? e.message : "error"}`, retryable: true };
  }
}