/**
 * The dashboard's JSON API, independent of the runtime: the Node server (server.js) and the
 * Cloudflare Worker (worker.js) both pass requests in as plain objects and send back what
 * handle() returns.
 */
import { Buffer } from 'node:buffer';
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
  sortProgram,
  inviteLink,
  uniqueInviteCode,
} from './model.js';
import { MEDIA_SLOTS, TIMEFRAMES, migrateData } from './defaults.js';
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
const COOKIE = 'wsid';
export const MAX_BODY_BYTES = 12_000_000; // room for a song (8 MB) sent as base64

export const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; " +
    "connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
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
  text('lunarDate', 200);
  if ('dressColors' in b) {
    const colors = (Array.isArray(b.dressColors) ? b.dressColors : []).map((c) => String(c).trim().toLowerCase());
    if (colors.some((c) => !/^#[0-9a-f]{6}$/.test(c))) fail(400, 'ពណ៌សម្លៀកបំពាក់មិនត្រឹមត្រូវ');
    out.dressColors = [...new Set(colors)].slice(0, 6);
  }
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
  if (isNew || 'date' in b) {
    // Weddings often run over two days; an empty date means the wedding day itself.
    if (b.date && !isDateString(b.date)) fail(400, 'សូមបញ្ចូលកាលបរិច្ឆេទឱ្យបានត្រឹមត្រូវ');
    out.date = b.date || '';
  }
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
  const sessionToken = (req) => parseCookies(req.headers.cookie)[COOKIE] || '';

  function isAuthed(req) {
    const token = sessionToken(req);
    if (!token) return false;
    const key = tokenKey(token);
    const expires = db().authSessions[key];
    if (!expires) return false;
    if (expires < Date.now()) {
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
      const sessions = db().authSessions;
      for (const [key, expires] of Object.entries(sessions)) if (expires < now) delete sessions[key];
      const token = crypto.randomBytes(32).toString('hex');
      sessions[tokenKey(token)] = now + SESSION_MS;
      store.save();
      return json(200, { ok: true }, { 'Set-Cookie': cookie(req, token, SESSION_MS / 1000) });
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
      media: d.media,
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

  // ----- Photos, gift QR codes and music for the invitation -----

  const MEDIA_RULES = {
    image: { types: ['image/jpeg', 'image/png', 'image/webp'], max: 3_000_000 },
    music: { types: ['audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/ogg', 'audio/x-m4a'], max: 8_000_000 },
  };
  const GALLERY_MAX = 12;
  const mediaItems = (media) => MEDIA_SLOTS.flatMap((slot) => (slot === 'gallery' ? media.gallery : [media[slot]])).filter(Boolean);

  route('POST', '/api/media/:slot', async ({ req, params }) => {
    const { slot } = params;
    if (!MEDIA_SLOTS.includes(slot)) fail(404, 'រកមិនឃើញ');
    const rules = MEDIA_RULES[slot === 'music' ? 'music' : 'image'];
    const m = /^data:([\w/+.-]+);base64,([A-Za-z0-9+/=]+)$/.exec(String(readJson(req).dataUrl || ''));
    if (!m || !rules.types.includes(m[1])) {
      fail(400, slot === 'music' ? 'សូមជ្រើសឯកសារតន្ត្រី MP3 ឬ M4A' : 'សូមជ្រើសរូបភាព JPG PNG ឬ WebP');
    }
    const bytes = new Uint8Array(Buffer.from(m[2], 'base64'));
    if (bytes.length > rules.max) fail(413, `ឯកសារធំពេក (យ៉ាងច្រើន ${rules.max / 1_000_000} MB)`);
    const media = db().media;
    if (slot === 'gallery' && media.gallery.length >= GALLERY_MAX) fail(400, `រូបភាពបានយ៉ាងច្រើន ${GALLERY_MAX} សន្លឹក`);
    const item = { id: crypto.randomBytes(12).toString('hex'), type: m[1], size: bytes.length };
    await store.putMedia(item.id, bytes);
    if (slot === 'gallery') media.gallery.push(item);
    else {
      if (media[slot]) await store.deleteMedia(media[slot].id);
      media[slot] = item;
    }
    store.save();
    return json(200, media);
  });

  route('DELETE', '/api/media/:slot/:id', async ({ params }) => {
    const media = db().media;
    const { slot, id } = params;
    if (slot === 'gallery') {
      const i = media.gallery.findIndex((x) => x.id === id);
      if (i === -1) fail(404, 'រកមិនឃើញ');
      media.gallery.splice(i, 1);
    } else if (MEDIA_SLOTS.includes(slot) && media[slot]?.id === id) {
      media[slot] = null;
    } else {
      fail(404, 'រកមិនឃើញ');
    }
    await store.deleteMedia(id);
    store.save();
    return json(200, media);
  });

  // Public: the invitation shows these. Only files the couple uploaded are served.
  route(
    'GET',
    '/media/:id',
    async ({ params }) => {
      const item = mediaItems(db().media).find((x) => x.id === params.id);
      const bytes = item && (await store.getMedia(item.id));
      if (!bytes) fail(404, 'រកមិនឃើញ');
      return { status: 200, headers: { 'Content-Type': item.type, 'Cache-Control': 'public, max-age=31536000, immutable' }, body: bytes };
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
    restored.media = db().media; // backups hold no photos or music: keep the ones here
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

  const sortSchedule = () => sortProgram(db().schedule, db().settings.weddingDate);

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
