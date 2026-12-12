import { createHmac, timingSafeEqual } from "node:crypto";

/** Pure sign/verify for the "pending guest merge" cookie value: `<guestId>.<expiryEpochSeconds>.<hmac>`. */
export const TTL_SECONDS = 24 * 3600;
const sign = (secret: string, id: string, exp: number) => createHmac("sha256", secret).update(`${id}.${exp}`).digest("base64url");

export function encodePending(secret: string, guestId: string, now = Date.now()): string {
  const exp = Math.floor(now / 1000) + TTL_SECONDS;
  return `${guestId}.${exp}.${sign(secret, guestId, exp)}`;
}

export function decodePending(secret: string, value: string | undefined, now = Date.now()): string | null {
  const m = /^([0-9a-f-]{36})\.(\d+)\.([A-Za-z0-9_-]+)$/.exec(value ?? "");
  if (!m) return null;
  const [, id, exp, sig] = m;
  if (Number(exp) < Math.floor(now / 1000)) return null;
  const good = Buffer.from(sign(secret, id, Number(exp))), got = Buffer.from(sig);
  return good.length === got.length && timingSafeEqual(good, got) ? id : null;
}