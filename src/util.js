import crypto from 'node:crypto';

export const pad = (n) => String(n).padStart(2, '0');
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export const newId = () => crypto.randomBytes(6).toString('hex');

// 32 symbols without look-alikes (no 0/O, 1/I), so codes are easy to type from a printed card.
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function randomCode(length = 8) {
  let code = '';
  for (const byte of crypto.randomBytes(length)) code += CODE_ALPHABET[byte % CODE_ALPHABET.length];
  return code;
}

/** Trim, strip control characters and cap the length (by characters, so emoji stay intact). */
export function cleanText(value, max = 200, { multiline = false } = {}) {
  let text = String(value ?? '');
  if (multiline) {
    text = text
      .replace(/\r\n?/g, '\n')
      .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
      .replace(/\n{3,}/g, '\n\n');
  } else {
    text = text.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s{2,}/g, ' ');
  }
  text = text.trim();
  const chars = Array.from(text);
  return chars.length > max ? chars.slice(0, max).join('').trim() : text;
}

/** Split a list given as an array or as text, clean each entry and drop duplicates. */
export function toList(value, { maxItems = 20, maxLength = 80, separator = /\n/ } = {}) {
  const items = Array.isArray(value) ? value : String(value ?? '').split(separator);
  const out = [];
  for (const item of items) {
    if (out.length >= maxItems) break;
    const clean = cleanText(item, maxLength);
    if (clean && !out.includes(clean)) out.push(clean);
  }
  return out;
}

export function clampInt(value, min, max, fallback = min) {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function toMoney(value) {
  const n = Number.parseFloat(String(value ?? '').replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
}

export function parseLocalDate(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? ''));
  if (!m) return null;
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return date.getMonth() === Number(m[2]) - 1 && date.getDate() === Number(m[3]) ? date : null;
}

export const isDateString = (value) => parseLocalDate(value) !== null;
export const isTimeString = (value) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value ?? ''));

export function todayString(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Whole days from today to a YYYY-MM-DD date (negative once it has passed), or null. */
export function daysUntil(value, now = new Date()) {
  const date = parseLocalDate(value);
  if (!date) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((date - today) / 86_400_000);
}

const KM_MONTHS = ['មករា', 'កុម្ភៈ', 'មីនា', 'មេសា', 'ឧសភា', 'មិថុនា', 'កក្កដា', 'សីហា', 'កញ្ញា', 'តុលា', 'វិច្ឆិកា', 'ធ្នូ'];
const KM_DAYS = ['អាទិត្យ', 'ច័ន្ទ', 'អង្គារ', 'ពុធ', 'ព្រហស្បតិ៍', 'សុក្រ', 'សៅរ៍'];

/** 2027 → ២០២៧. Guests read numbers the way a printed Khmer invitation writes them. */
export const khmerDigits = (value) => String(value).replace(/\d/g, (d) => '០១២៣៤៥៦៧៨៩'[d]);

/** Khmer numerals typed by a guest (១២) → 12. */
export const latinDigits = (value) => String(value).replace(/[០-៩]/g, (d) => String(d.charCodeAt(0) - 0x17e0));

/**
 * full: ថ្ងៃអង្គារ ទី១៣ ខែមេសា ឆ្នាំ២០២៧ · dayMonth: ទី១៣ ខែមេសា
 */
export function formatDate(value, style = 'full') {
  const date = parseLocalDate(value);
  if (!date) return '';
  const dayMonth = `ទី${khmerDigits(pad(date.getDate()))} ខែ${KM_MONTHS[date.getMonth()]}`;
  if (style === 'dayMonth') return dayMonth;
  return `ថ្ងៃ${KM_DAYS[date.getDay()]} ${dayMonth} ឆ្នាំ${khmerDigits(date.getFullYear())}`;
}

const dayPeriod = (hour) =>
  hour < 5 ? 'យប់' : hour < 12 ? 'ព្រឹក' : hour < 13 ? 'ថ្ងៃត្រង់' : hour < 17 ? 'រសៀល' : hour < 19 ? 'ល្ងាច' : 'យប់';

/** 16:00 → ៤:០០ រសៀល */
export function formatTime(value) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(value ?? ''));
  if (!m) return String(value ?? '');
  const hour = Number(m[1]);
  return `${khmerDigits(`${hour % 12 || 12}:${m[2]}`)} ${dayPeriod(hour)}`;
}

/** Returns the URL if it is a valid http(s) link, otherwise an empty string. */
export function safeUrl(value) {
  try {
    const url = new URL(String(value ?? '').trim());
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}
