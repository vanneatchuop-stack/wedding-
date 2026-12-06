/**
 * Telegram Mini App sign-in. When a guest opens the Mini App, Telegram hands the page "init data"
 * signed with the bot's token, so the server knows which Telegram account is reading without any
 * password or code: https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 */
import { Buffer } from 'node:buffer';
import crypto from 'node:crypto';

/** Telegram signs init data when the Mini App opens; older data is refused (reopening gives fresh data). */
export const WEBAPP_MAX_AGE_SECONDS = 24 * 3600;

/**
 * Returns { user, startParam } when Telegram signed this init data with this bot's token and it is
 * recent, otherwise null. startParam is the "startapp" value of a t.me link (an invite code).
 */
export function verifyWebAppData(initData, token, { maxAgeSeconds = WEBAPP_MAX_AGE_SECONDS, now = Date.now() } = {}) {
  if (typeof initData !== 'string' || !initData || initData.length > 10_000 || !token) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash') || '';
  if (!/^[0-9a-f]{64}$/.test(hash)) return null;

  // Every field except the hash, sorted by name, as key=value lines.
  const fields = [...params.entries()].filter(([key]) => key !== 'hash');
  fields.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const checkString = fields.map(([key, value]) => `${key}=${value}`).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(token).digest();
  const expected = crypto.createHmac('sha256', secret).update(checkString).digest();
  if (!crypto.timingSafeEqual(expected, Buffer.from(hash, 'hex'))) return null;

  const authDate = Number(params.get('auth_date'));
  if (!Number.isFinite(authDate) || now / 1000 - authDate > maxAgeSeconds) return null;
  let user;
  try {
    user = JSON.parse(params.get('user') || '');
  } catch {
    return null;
  }
  if (!user || !Number.isSafeInteger(user.id)) return null;
  return { user, startParam: params.get('start_param') || '' };
}
