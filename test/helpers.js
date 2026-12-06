import crypto from 'node:crypto';

/** A made-up bot token for signing test data (the format TelegramApi expects). */
export const TOKEN = '123456:TEST-token-for-mini-app-signatures-00';

/** Mini App init data, signed the way Telegram signs it (see src/webapp.js). */
export function signInitData(fields, token = TOKEN) {
  const entries = Object.entries({ auth_date: Math.floor(Date.now() / 1000), ...fields }).map(([key, value]) => [
    key,
    typeof value === 'object' ? JSON.stringify(value) : String(value),
  ]);
  const checkString = [...entries]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(token).digest();
  const hash = crypto.createHmac('sha256', secret).update(checkString).digest('hex');
  return new URLSearchParams([...entries, ['hash', hash]]).toString();
}
