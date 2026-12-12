/**
 * Safety guards for real email delivery (pure functions, unit-tested).
 *  - EMAIL_ALLOWLIST: comma-separated addresses and/or "@domain.com" entries. When set, ONLY matching recipients are ever sent a real email;
 *    everything else is recorded as not_sent (reason recipient_not_allowlisted). Use it for the first controlled Resend test.
 *  - EMAIL_REPLAY_BACKLOG: rows created while sending was off (status not_sent) are NOT sent when a provider is enabled, unless this is "true".
 *    This prevents a switch-on from mailing months of old local/demo/test messages to real addresses.
 */
export function parseAllowlist(raw: string | undefined): string[] {
  return (raw ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
}

export function recipientAllowed(to: string, allowlist: string[]): boolean {
  if (allowlist.length === 0) return true;
  const addr = (/<([^>]+)>/.exec(to)?.[1] ?? to).trim().toLowerCase();
  return allowlist.some((a) => (a.startsWith("@") ? addr.endsWith(a) && addr.split("@").length === 2 : addr === a));
}

export const replayBacklog = (): boolean => process.env.EMAIL_REPLAY_BACKLOG === "true";
