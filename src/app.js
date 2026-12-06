/**
 * The dashboard's JSON API, independent of the runtime: the Node server (server.js) and the
 * Cloudflare Worker (worker.js) both pass requests in as plain objects and send back what
 * handle() returns.
 */
import crypto from 'node:crypto';
import {
  AUDIENCES,
  STATUSES,
  STATUS_LABELS,
  addActivity,
  audienceGuests,
  computeStats,
  createGuest,
  findGuest,
  inviteInfo,
  inviteLink,
  uniqueInviteCode,
} from './model.js';
import { TIMEFRAMES, migrateData } from './defaults.js';
import {
  clampInt,
  cleanText,
  isDateString,
  isTimeString,
  newId,
  randomCode,
  safeUrl,
  toList,
  toMoney,
  todayString,
} from './util.js';

const SESSION_MS = 7 * 24 * 3600 * 1000;
const APP_SESSION_MS = 12 * 3600 * 1000; // the dashboard opened inside Telegram (Mini App)
const COOKIE = 'wsid';
export const MAX_BODY_BYTES = 5_000_000;

export const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; " +
    "connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
};

/** The Mini App page (/app) runs inside Telegram, and Telegram Web shows it in a frame. */
export const MINIAPP_HEADERS = {
  ...Object.fromEntries(Object.entries(SECURITY_HEADERS).filter(([name]) => name !== 'X-Frame-Options')),
  'Content-Security-Policy': SECURITY_HEADERS['Content-Security-Policy'].replace(
    "frame-ancestors 'none'",
    'frame-ancestors https://web.telegram.org',
  ),
};

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, message) => {
  throw new HttpError(status, message);
};
const sha256 = (text) => crypto.createHash('sha256').update(String(text)).digest();
const json = (status, body, headers = {}) => ({
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  body: JSON.stringify(body),
});

function readJson(req) {
  if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) fail(415, 'សំណើត្រូវតែជា JSON');
  if ((req.body || '').length > MAX_BODY_BYTES) fail(413, 'សំណើធំពេក');
  try {
    const value = JSON.parse(req.body || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    fail(400, 'JSON មិនត្រឹមត្រូវ');
  }
}

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0) out[part.slice(0, eq).trim()] = part.slice(eq + 1).trim();
  }
  return out;
}

/** The address the dashboard was opened at (behind a proxy too), for links in exports. */
function siteOrigin(req) {
  const first = (value) => String(value || '').split(',')[0].trim();
  const host = first(req.headers['x-forwarded-host'] || req.headers.host);
  if (!/^[\w.-]+(:\d+)?$/.test(host)) return '';
  return `${first(req.headers['x-forwarded-proto']) === 'https' ? 'https' : 'http'}://${host}`;
}

function csvCell(value) {
  let text = value == null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`; // stop spreadsheets from running cell formulas
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

// ---------- Input sanitizers (whitelist every field the dashboard may change) ----------

function guestFields(b) {
  const out = {};
  const text = (key, max, multiline = false) => {
    if (key in b) out[key] = cleanText(b[key], max, { multiline });
  };
  text('name', 80);
  text('phone', 30);
  text('side', 40);
  text('group', 40);
  text('table', 20);
  text('dietary', 300);
  text('notes', 1000, true);
  text('message', 1000, true);
  if ('maxPartySize' in b) {
    out.maxPartySize = b.maxPartySize === '' || b.maxPartySize == null ? null : clampInt(b.maxPartySize, 1, 20, null);
  }
  if ('status' in b) {
    if (!STATUSES.includes(b.status)) fail(400, 'ស្ថានភាពឆ្លើយតបមិនត្រឹមត្រូវ');
    out.status = b.status;
  }
  if ('partySize' in b) out.partySize = b.partySize === '' || b.partySize == null ? null : clampInt(b.partySize, 0, 20, 0);
  if ('companions' in b) out.companions = toList(b.companions, { maxItems: 19, maxLength: 80 });
  if ('meals' in b) {
    // One entry per person, so repeats are kept (two guests can both choose the same meal).
    out.meals = (Array.isArray(b.meals) ? b.meals : String(b.meals ?? '').split(','))
      .map((meal) => cleanText(meal, 40))
      .filter(Boolean)
      .slice(0, 20);
  }
  return out;
}

/** Keep party size and reply time consistent with the RSVP status. */
function settleGuest(guest, previousStatus) {
  if (guest.status === 'attending' && !(guest.partySize >= 1)) guest.partySize = 1;
  if (guest.status === 'declined') guest.partySize = 0;
  if (guest.status === 'pending') guest.partySize = null;
  if (guest.status !== 'pending' && previousStatus === 'pending' && !guest.respondedAt) {
    guest.respondedAt = new Date().toISOString();
  }
  guest.updatedAt = new Date().toISOString();
}

function settingsFields(b) {
  const out = {};
  const text = (key, max, multiline = false) => {
    if (key in b) out[key] = cleanText(b[key], max, { multiline });
  };
  text('coupleNames', 100);
  text('venueName', 120);
  text('venueAddress', 300, true);
  text('dressCode', 200);
  text('giftNote', 500, true);
  text('contactInfo', 500, true);
  text('extraInfo', 1000, true);
  text('welcomeMessage', 1000, true);
  text('inviteText', 1500, true);
  text('currency', 5);
  for (const key of ['weddingDate', 'rsvpDeadline']) {
    if (!(key in b)) continue;
    if (b[key] && !isDateString(b[key])) fail(400, 'សូមបញ្ចូលកាលបរិច្ឆេទឱ្យបានត្រឹមត្រូវ');
    out[key] = b[key] || '';
  }
  if ('ceremonyTime' in b) {
    if (b.ceremonyTime && !isTimeString(b.ceremonyTime)) fail(400, 'សូមបញ្ចូលម៉ោងពិធីឱ្យបានត្រឹមត្រូវ');
    out.ceremonyTime = b.ceremonyTime || '';
  }
  if ('mapUrl' in b) {
    const url = b.mapUrl ? safeUrl(b.mapUrl) : '';
    if (b.mapUrl && !url) fail(400, 'តំណផែនទីត្រូវចាប់ផ្តើមដោយ http:// ឬ https://');
    out.mapUrl = url;
  }
  for (const [key, limit] of [
    ['latitude', 90],
    ['longitude', 180],
  ]) {
    if (!(key in b)) continue;
    if (b[key] === '' || b[key] == null) {
      out[key] = null;
      continue;
    }
    const n = Number(b[key]);
    if (!Number.isFinite(n) || Math.abs(n) > limit) {
      fail(400, `${key === 'latitude' ? 'រយៈទទឹង' : 'រយៈបណ្តោយ'}ត្រូវនៅចន្លោះ -${limit} និង ${limit}`);
    }
    out[key] = n;
  }
  for (const key of ['rsvpOpen', 'inviteOnly', 'askMeal', 'askPhone']) if (key in b) out[key] = Boolean(b[key]);
  if ('maxPartySize' in b) out.maxPartySize = clampInt(b.maxPartySize, 1, 20, 4);
  if ('mealOptions' in b) out.mealOptions = toList(b.mealOptions, { maxItems: 10, maxLength: 40 });
  if ('sides' in b) {
    const sides = toList(b.sides, { maxItems: 2, maxLength: 30 });
    out.sides = [sides[0] || 'ខាងកូនក្រមុំ', sides[1] || 'ខាងកូនកំលោះ'];
  }
  if ('totalBudget' in b) out.totalBudget = toMoney(b.totalBudget);
  return out;
}

function taskFields(b, isNew) {
  const out = {};
  if (isNew || 'title' in b) {
    out.title = cleanText(b.title, 200);
    if (!out.title) fail(400, 'សូមដាក់ចំណងជើងការងារ');
  }
  if (isNew || 'timeframe' in b) out.timeframe = cleanText(b.timeframe, 40) || 'ផ្សេងៗ';
  if (isNew || 'due' in b) {
    if (b.due && !isDateString(b.due)) fail(400, 'សូមបញ្ចូលថ្ងៃកំណត់ឱ្យបានត្រឹមត្រូវ');
    out.due = b.due || '';
  }
  if (isNew || 'done' in b) out.done = Boolean(b.done);
  if (isNew || 'notes' in b) out.notes = cleanText(b.notes, 500, { multiline: true });
  return out;
}

function budgetFields(b, isNew) {
  const out = {};
  for (const [key, max] of [
    ['category', 60],
    ['item', 120],
    ['vendor', 120],
  ]) {
    if (isNew || key in b) out[key] = cleanText(b[key], max);
  }
  if (isNew && !out.category && !out.item) fail(400, 'សូមបញ្ចូលប្រភេទ ឬមុខចំណាយ');
  if (isNew && !out.category) out.category = 'ផ្សេងៗ';
  for (const key of ['estimated', 'actual', 'paid']) if (isNew || key in b) out[key] = toMoney(b[key]);
  if (isNew || 'notes' in b) out.notes = cleanText(b.notes, 500, { multiline: true });
  return out;
}

function scheduleFields(b, isNew) {
  const out = {};
  if (isNew || 'time' in b) {
    if (b.time && !isTimeString(b.time)) fail(400, 'សូមបញ្ចូលម៉ោងឱ្យបានត្រឹមត្រូវ');
    out.time = b.time || '';
  }
  if (isNew || 'title' in b) {
    out.title = cleanText(b.title, 120);
    if (!out.title) fail(400, 'សូមដាក់ឈ្មោះកម្មវិធី');
  }
  if (isNew || 'description' in b) out.description = cleanText(b.description, 300);
  return out;
}

// ---------- The app ----------

export function createApp({ store, bot = null, password, secureCookies = false, logger = console }) {
  if (!password) throw new Error('ត្រូវការពាក្យសម្ងាត់សម្រាប់ផ្ទាំងគ្រប់គ្រង (ADMIN_PASSWORD)');
  const passwordHash = sha256(password);
  const loginAttempts = new Map(); // ip -> { count, resetAt }
  const routes = [];

  const db = () => store.data;
  const botInfo = () =>
    bot ? { ...bot.info } : { status: 'disabled', username: null, error: 'មិនទាន់កំណត់ BOT_TOKEN' };
  const route = (method, pattern, handler, { auth = true } = {}) => {
    const re = new RegExp(`^${pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`);
    routes.push({ method, re, handler, auth });
  };

  // ----- Auth: random session tokens; only their hashes are stored -----

  const tokenKey = (token) => sha256(token).toString('hex');
  // Browsers send the session as a cookie. Inside Telegram the dashboard sends it as a header instead,
  // because Telegram Web shows Mini Apps in a frame, where cookies are blocked.
  const sessionToken = (req) =>
    /^Bearer ([0-9a-f]{64})$/.exec(req.headers.authorization || '')?.[1] || parseCookies(req.headers.cookie)[COOKIE] || '';

  /** A session is an expiry time, or { expires, telegramId } when it was opened from Telegram. */
  const sessionExpiry = (entry) => (typeof entry === 'number' ? entry : entry?.expires || 0);
  function sessionValid(entry, now = Date.now()) {
    if (sessionExpiry(entry) < now) return false;
    // A Telegram session ends as soon as the couple removes that account in Settings.
    return entry?.telegramId == null || Boolean(bot?.webApp?.isAdmin(entry.telegramId));
  }

  function newSession(entry) {
    const sessions = db().authSessions;
    for (const [key, old] of Object.entries(sessions)) if (!sessionValid(old)) delete sessions[key];
    const token = crypto.randomBytes(32).toString('hex');
    sessions[tokenKey(token)] = entry;
    store.save();
    return token;
  }

  function isAuthed(req) {
    const token = sessionToken(req);
    if (!token) return false;
    const key = tokenKey(token);
    const entry = db().authSessions[key];
    if (!entry) return false;
    if (!sessionValid(entry)) {
      delete db().authSessions[key];
      store.save();
      return false;
    }
    return true;
  }

  function cookie(req, value, maxAgeSeconds) {
    const secure = secureCookies || req.headers['x-forwarded-proto'] === 'https';
    return `${COOKIE}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAgeSeconds}${secure ? '; Secure' : ''}`;
  }

  route('GET', '/api/session', ({ req }) => json(200, { authenticated: isAuthed(req) }), { auth: false });

  route(
    'POST',
    '/api/login',
    ({ req }) => {
      const now = Date.now();
      let attempts = loginAttempts.get(req.ip);
      if (!attempts || now > attempts.resetAt) attempts = { count: 0, resetAt: now + 15 * 60 * 1000 };
      if (attempts.count >= 10) fail(429, 'ព្យាយាមច្រើនដងពេក។ សូមរង់ចាំប៉ុន្មាននាទីសិន។');
      const body = readJson(req);
      if (!crypto.timingSafeEqual(sha256(body.password ?? ''), passwordHash)) {
        attempts.count += 1;
        loginAttempts.set(req.ip, attempts);
        fail(401, 'ពាក្យសម្ងាត់មិនត្រឹមត្រូវ');
      }
      loginAttempts.delete(req.ip);
      const token = newSession(now + SESSION_MS);
      // Inside Telegram the page keeps the session itself (see sessionToken), so it asks for it.
      return json(200, body.token === true ? { ok: true, token } : { ok: true }, { 'Set-Cookie': cookie(req, token, SESSION_MS / 1000) });
    },
    { auth: false },
  );

  route(
    'POST',
    '/api/logout',
    ({ req }) => {
      const token = sessionToken(req);
      if (token) {
        delete db().authSessions[tokenKey(token)];
        store.save();
      }
      return json(200, { ok: true }, { 'Set-Cookie': cookie(req, '', 0) });
    },
    { auth: false },
  );

  // ----- Everything the dashboard shows -----

  route('GET', '/api/state', () => {
    const d = db();
    return json(200, {
      settings: d.settings,
      guests: d.guests,
      tasks: d.tasks,
      budget: d.budget,
      schedule: d.schedule,
      broadcasts: d.broadcasts.slice(0, 20).map(({ queue, ...b }) => b),
      activity: d.activity.slice(0, 50),
      admins: d.admins,
      adminLinkCode: d.adminLinkCode,
      timeframes: TIMEFRAMES,
      audiences: AUDIENCES,
      stats: computeStats(d),
      bot: botInfo(),
    });
  });

  // ----- Guests -----

  route('POST', '/api/guests', ({ req }) => {
    const fields = guestFields(readJson(req));
    if (!fields.name) fail(400, 'សូមបញ្ចូលឈ្មោះភ្ញៀវ');
    const guest = createGuest(db(), { ...fields, source: 'dashboard' });
    settleGuest(guest, 'pending');
    addActivity(db(), 'guest', `បានបន្ថែម ${guest.name} ទៅក្នុងបញ្ជីភ្ញៀវ`);
    store.save();
    return json(201, guest);
  });

  route('POST', '/api/guests/bulk', ({ req }) => {
    const body = readJson(req);
    const shared = guestFields({ side: body.side ?? '', group: body.group ?? '', maxPartySize: body.maxPartySize ?? '' });
    const existing = new Set(db().guests.map((g) => g.name.toLowerCase()));
    let added = 0;
    let skipped = 0;
    for (const line of String(body.text || '').split(/\r?\n/).slice(0, 2000)) {
      const [rawName, rawPhone = ''] = line.split(/\t|,|;/);
      const name = cleanText(rawName, 80);
      if (!name) continue;
      if (existing.has(name.toLowerCase())) {
        skipped += 1;
        continue;
      }
      existing.add(name.toLowerCase());
      createGuest(db(), { ...shared, name, phone: cleanText(rawPhone, 30), source: 'dashboard' });
      added += 1;
    }
    if (added) addActivity(db(), 'guest', `បានបន្ថែមភ្ញៀវ ${added} នាក់ ទៅក្នុងបញ្ជី`);
    store.save();
    return json(200, { added, skipped });
  });

  route('PUT', '/api/guests/:id', ({ req, params }) => {
    const guest = findGuest(db(), params.id) || fail(404, 'រកមិនឃើញភ្ញៀវ');
    const fields = guestFields(readJson(req));
    if ('name' in fields && !fields.name) fail(400, 'សូមបញ្ចូលឈ្មោះភ្ញៀវ');
    const previousStatus = guest.status;
    Object.assign(guest, fields);
    settleGuest(guest, previousStatus);
    store.save();
    return json(200, guest);
  });

  route('DELETE', '/api/guests/:id', ({ params }) => {
    const guests = db().guests;
    const index = guests.findIndex((g) => g.id === params.id);
    if (index === -1) fail(404, 'រកមិនឃើញភ្ញៀវ');
    const [removed] = guests.splice(index, 1);
    addActivity(db(), 'guest', `បានដក ${removed.name} ចេញពីបញ្ជីភ្ញៀវ`);
    store.save();
    return json(200, { ok: true });
  });

  route('POST', '/api/guests/:id/unlink', ({ params }) => {
    const guest = findGuest(db(), params.id) || fail(404, 'រកមិនឃើញភ្ញៀវ');
    Object.assign(guest, { telegramId: null, telegramUsername: '', telegramName: '', telegramBlocked: false });
    settleGuest(guest, guest.status);
    store.save();
    return json(200, guest);
  });

  route('POST', '/api/guests/:id/new-code', ({ params }) => {
    const guest = findGuest(db(), params.id) || fail(404, 'រកមិនឃើញភ្ញៀវ');
    guest.inviteCode = uniqueInviteCode(db());
    settleGuest(guest, guest.status);
    store.save();
    return json(200, guest);
  });

  route('POST', '/api/guests/:id/message', async ({ req, params }) => {
    if (bot?.info.status !== 'online') fail(503, 'បូត Telegram មិនទាន់ដំណើរការ');
    const text = cleanText(readJson(req).text, 4000, { multiline: true });
    if (!text) fail(400, 'សូមសរសេរសារ');
    try {
      await bot.sendDirect(params.id, text);
    } catch (err) {
      fail(400, err.message);
    }
    return json(200, { ok: true });
  });

  route('GET', '/api/guests.csv', ({ req }) => {
    const username = bot?.info.username;
    const origin = siteOrigin(req);
    const header = [
      'ឈ្មោះ', 'ស្ថានភាព', 'ចំនួនមនុស្ស', 'អ្នកមកជាមួយ', 'ម្ហូប', 'តម្រូវការអាហារ', 'ខាង', 'ក្រុម', 'តុ',
      'លេខទូរស័ព្ទ', 'Telegram', 'សារជូនពរ', 'កំណត់ចំណាំ', 'លេខកូដអញ្ជើញ', 'តំណធៀបការ', 'តំណ Telegram', 'ពេលឆ្លើយតប',
    ];
    const rows = [...db().guests]
      .sort((a, b) => a.name.localeCompare(b.name, 'km'))
      .map((g) => [
        g.name,
        STATUS_LABELS[g.status],
        g.status === 'attending' ? g.partySize : '',
        g.companions.join('; '),
        g.meals.join('; '),
        g.dietary,
        g.side,
        g.group,
        g.table,
        g.phone,
        g.telegramUsername || g.telegramName,
        g.message,
        g.notes,
        g.inviteCode,
        origin ? `${origin}/i/${g.inviteCode}` : '',
        inviteLink(username, g.inviteCode),
        g.respondedAt || '',
      ]);
    return {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="guests-${todayString()}.csv"`,
        'Cache-Control': 'no-store',
      },
      body: `﻿${[header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')}`,
    };
  });

  // ----- The guests' web invitation (public: it shows only what the invitation itself shows) -----

  route('GET', '/api/invite', () => json(200, inviteInfo(db(), '', bot?.info.username)), { auth: false });
  route('GET', '/api/invite/:code', ({ params }) => json(200, inviteInfo(db(), params.code, bot?.info.username)), {
    auth: false,
  });

  // ----- Telegram Mini App: guests are signed in by Telegram (signed init data), not by a password -----

  function webAppUser(body) {
    if (!bot?.webApp) fail(503, 'បូត Telegram មិនទាន់ដំណើរការ');
    const auth = bot.webApp.verify(body.initData);
    if (!auth) fail(401, 'សូមបិទ ហើយបើកធៀបការម្តងទៀតពីក្នុង Telegram។');
    return auth;
  }

  route(
    'POST',
    '/api/app',
    ({ req }) => {
      const body = readJson(req);
      const { user, startParam } = webAppUser(body);
      return json(200, bot.webApp.open(user, cleanText(body.code, 32) || startParam));
    },
    { auth: false },
  );

  // The couple's dashboard inside the Mini App: Telegram accounts linked with /admin sign in without a password.
  route(
    'POST',
    '/api/app/session',
    ({ req }) => {
      const { user } = webAppUser(readJson(req));
      if (!bot.webApp.isAdmin(user.id)) {
        fail(403, 'គណនី Telegram នេះ មិនទាន់ភ្ជាប់ជាម្ចាស់កម្មវិធីទេ។ សូមផ្ញើ /admin លេខកូដ ទៅបូត (លេខកូដនៅ ការកំណត់ → ការជូនដំណឹង) ឬចូលដោយពាក្យសម្ងាត់។');
      }
      return json(200, { token: newSession({ expires: Date.now() + APP_SESSION_MS, telegramId: user.id }) });
    },
    { auth: false },
  );

  route(
    'POST',
    '/api/app/rsvp',
    async ({ req }) => {
      const body = readJson(req);
      const { user } = webAppUser(body);
      const result = await bot.webApp.rsvp(user, body);
      if (result.error) fail(400, result.error);
      return json(200, result);
    },
    { auth: false },
  );

  // ----- Messages to guests -----

  route('POST', '/api/broadcast', ({ req }) => {
    if (bot?.info.status !== 'online') fail(503, 'បូត Telegram មិនទាន់ដំណើរការ');
    const body = readJson(req);
    if (!(body.audience in AUDIENCES)) fail(400, 'សូមជ្រើសរើសអ្នកទទួលសារ');
    const text = cleanText(body.text, 4000, { multiline: true });
    if (!text) fail(400, 'សូមសរសេរសារ');
    if (!audienceGuests(db(), body.audience).length) fail(400, 'មិនទាន់មាននរណាម្នាក់ក្នុងក្រុមនេះ អាចទទួលសារតាម Telegram បានទេ');
    return json(200, bot.broadcast({ audience: body.audience, text, rsvpButton: Boolean(body.rsvpButton) }));
  });

  // ----- Settings & admins -----

  route('PUT', '/api/settings', ({ req }) => {
    Object.assign(db().settings, settingsFields(readJson(req)));
    store.save();
    return json(200, db().settings);
  });

  route('GET', '/api/backup', () => {
    const { sessions, authSessions, ...everything } = db();
    return {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="wedding-backup-${todayString()}.json"`,
        'Cache-Control': 'no-store',
      },
      body: JSON.stringify(everything, null, 2),
    };
  });

  route('POST', '/api/restore', ({ req }) => {
    const incoming = readJson(req);
    if (!Array.isArray(incoming.guests) || !incoming.settings || typeof incoming.settings !== 'object') {
      fail(400, 'ឯកសារនេះមិនមែនជាឯកសារបម្រុងទុករបស់កម្មវិធីនេះទេ');
    }
    const restored = migrateData(incoming);
    restored.guests = restored.guests
      .filter((g) => g && typeof g === 'object' && g.id && g.name)
      .map((g) => ({
        ...g,
        companions: Array.isArray(g.companions) ? g.companions.map(String) : [],
        meals: Array.isArray(g.meals) ? g.meals.map(String) : [],
      }));
    for (const b of restored.broadcasts) {
      if (b.status === 'sending') {
        b.status = 'interrupted'; // never re-send old messages from a backup
        delete b.queue;
      }
    }
    restored.sessions = {};
    restored.authSessions = db().authSessions; // stay signed in
    store.data = restored;
    addActivity(store.data, 'guest', `បានស្តារទិន្នន័យពីឯកសារបម្រុងទុក (ភ្ញៀវ ${restored.guests.length} នាក់)`);
    store.save();
    return json(200, { ok: true, guests: restored.guests.length });
  });

  route('POST', '/api/admins/code', () => {
    db().adminLinkCode = randomCode(8);
    store.save();
    return json(200, { adminLinkCode: db().adminLinkCode });
  });

  route('DELETE', '/api/admins/:chatId', ({ params }) => {
    const admins = db().admins;
    const index = admins.findIndex((a) => String(a.chatId) === params.chatId);
    if (index === -1) fail(404, 'រកមិនឃើញ');
    admins.splice(index, 1);
    store.save();
    return json(200, { ok: true });
  });

  // ----- Planning lists: checklist, budget, day-of schedule -----

  const sortSchedule = () => db().schedule.sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'));

  function collection(name, sanitize, after = () => {}) {
    route('POST', `/api/${name}`, ({ req }) => {
      const item = { id: newId(), ...sanitize(readJson(req), true) };
      db()[name].push(item);
      after();
      store.save();
      return json(201, item);
    });
    route('PUT', `/api/${name}/:id`, ({ req, params }) => {
      const item = db()[name].find((x) => x.id === params.id) || fail(404, 'រកមិនឃើញ');
      Object.assign(item, sanitize(readJson(req), false));
      after();
      store.save();
      return json(200, item);
    });
    route('DELETE', `/api/${name}/:id`, ({ params }) => {
      const list = db()[name];
      const index = list.findIndex((x) => x.id === params.id);
      if (index === -1) fail(404, 'រកមិនឃើញ');
      list.splice(index, 1);
      store.save();
      return json(200, { ok: true });
    });
  }

  collection('tasks', taskFields);
  collection('budget', budgetFields);
  collection('schedule', scheduleFields, sortSchedule);

  // ----- Dispatch -----

  /** req: { method, path, headers (lower-case keys), body (string|null), ip } */
  async function handle(req) {
    let res;
    try {
      res = null;
      for (const r of routes) {
        if (r.method !== req.method) continue;
        const match = r.re.exec(req.path);
        if (!match) continue;
        if (r.auth && !isAuthed(req)) fail(401, 'សូមចូលជាមុនសិន');
        res = await r.handler({ req, params: match.groups || {} });
        break;
      }
      if (!res) fail(404, 'រកមិនឃើញ');
    } catch (err) {
      if (!(err instanceof HttpError)) logger.error('Request failed:', err);
      res = json(err.status || 500, { error: err instanceof HttpError ? err.message : 'មានបញ្ហាអ្វីមួយ។ សូមព្យាយាមម្តងទៀត។' });
    }
    res.headers = { ...SECURITY_HEADERS, ...res.headers };
    return res;
  }

  return { handle };
}
