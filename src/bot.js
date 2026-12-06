import * as T from './texts.js';
import {
  addActivity,
  audienceGuests,
  computeStats,
  createGuest,
  findGuest,
  findGuestByCode,
  findGuestByTelegram,
  inviteInfo,
  isRsvpOpen,
  mapLink,
} from './model.js';
import { clampInt, cleanText, daysUntil, khmerDigits, latinDigits, newId, randomCode, sleep, toList } from './util.js';
import { startPolling } from './telegram.js';

const PHONE_RE = /^\+?[\d\s().-]{6,20}$/;
// Typed answers to the "will you attend?" question (Khmer first; Khmer has no spaces between words).
const YES_WORDS = ['បាទ', 'ចាស', 'ចា', 'មក', 'ព្រម', 'យល់ព្រម', 'អូខេ', 'yes', 'y', 'ok', 'okay', 'sure'];
const NO_WORDS = ['ទេ', 'មិន', 'អត់', 'សូមទោស', 'no', 'n', 'sorry'];
const startsWithWord = (text, words) =>
  words.some((w) => text === w || text.startsWith(`${w} `) || (/[^\x00-\x7f]/.test(w) && text.startsWith(w)));
const SESSION_TTL_MS = 24 * 3600 * 1000;
const SKIPPABLE = new Set(['companions', 'dietary', 'message']);

/**
 * The RSVP conversation, in order. Each step runs only when its condition holds for the answers
 * so far (d) and the context (c), so known details are never asked twice.
 */
const FLOW = [
  ['name', (d) => !d.name],
  ['attend', () => true],
  ['side', (d) => d.status === 'attending' && !d.side],
  ['party', (d, c) => d.status === 'attending' && c.maxParty > 1],
  ['companions', (d) => d.status === 'attending' && d.partySize > 1],
  ['meal', (d, c) => d.status === 'attending' && c.askMeal],
  ['dietary', (d) => d.status === 'attending'],
  ['phone', (d, c) => d.status === 'attending' && c.askPhone && !d.phone],
  ['message', () => true],
  ['confirm', () => true],
];

const MENU_ACTIONS = new Map([
  [T.MENU.rsvp, 'rsvp'],
  [T.MENU.my, 'myrsvp'],
  [T.MENU.details, 'details'],
  [T.MENU.location, 'location'],
  [T.MENU.schedule, 'schedule'],
  [T.MENU.contact, 'contact'],
]);

const fullName = (from) => [from.first_name, from.last_name].filter(Boolean).join(' ');
const chunk = (items, size) =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, i * size + size));
const personalize = (text, guest) => text.replaceAll('{name}', guest.name);

function draftFrom(guest) {
  return {
    name: guest?.name || '',
    status: null,
    side: guest?.side || '',
    partySize: guest?.partySize || 1,
    companions: [...(guest?.companions || [])],
    meals: [],
    dietary: guest?.dietary || '',
    phone: guest?.phone || '',
    message: guest?.message || '',
  };
}

/**
 * The Telegram bot. It runs the same way locally (long polling, see start()) and on Cloudflare
 * (webhook: the Worker calls handleUpdate()). onQueue is called when broadcast messages are
 * waiting; by default they are sent right away in the background.
 */
export function createBot({ api, store, logger = console, envAdminIds = [], onQueue }) {
  const adminFailures = new Map();
  const info = { status: 'starting', username: null, name: null, error: null };
  let tokenRejected = false;
  let poller = null;
  let stopped = false;
  let appUrl = ''; // the Mini App's address; Telegram opens Mini Apps over https only (Cloudflare)

  const data = () => store.data;
  const settings = () => store.data.settings;

  // RSVP conversations in progress are part of the stored data, so they survive restarts.
  const sessions = {
    get: (chatId) => data().sessions[chatId] || null,
    set: (chatId, s) => {
      data().sessions[chatId] = s;
    },
    delete: (chatId) => {
      const had = chatId in data().sessions;
      delete data().sessions[chatId];
      return had;
    },
    get size() {
      return Object.keys(data().sessions).length;
    },
  };
  const quiet = (promise) =>
    promise.catch((err) => {
      logger.warn(`[bot] ${err.message}`);
      return null;
    });

  // ---------- Sending helpers ----------

  const inline = (rows) => ({ inline_keyboard: rows });
  const button = (text, callbackData) => ({ text, callback_data: callbackData });
  const mainKeyboard = () => ({
    keyboard: [
      [{ text: T.MENU.rsvp }, { text: T.MENU.my }],
      [{ text: T.MENU.details }, { text: T.MENU.location }],
      [{ text: T.MENU.schedule }, { text: T.MENU.contact }],
    ],
    resize_keyboard: true,
    is_persistent: true,
  });
  const appButton = () => (appUrl ? [{ text: T.BUTTONS.openApp, web_app: { url: appUrl } }] : null);
  /** For the couple: the dashboard inside Telegram (when the Mini App is available). */
  const dashboardMarkup = () => (appUrl ? { reply_markup: inline([[{ text: T.BUTTONS.dashboard, web_app: { url: `${appUrl}/dashboard` } }]]) } : {});

  function send(chatId, text, extra = {}) {
    return api.call('sendMessage', {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      ...extra,
    });
  }

  // ---------- Sessions (one RSVP conversation per chat) ----------

  function getSession(chatId) {
    const s = sessions.get(chatId);
    if (s && Date.now() - s.touched > SESSION_TTL_MS) {
      sessions.delete(chatId);
      return null;
    }
    return s || null;
  }

  let lastSweep = 0;
  function sweepSessions() {
    const now = Date.now();
    if (now - lastSweep < 10 * 60 * 1000) return;
    lastSweep = now;
    for (const [chatId, s] of Object.entries(data().sessions)) {
      if (now - s.touched > SESSION_TTL_MS) delete data().sessions[chatId];
    }
  }

  function newSession(guest) {
    return {
      step: null,
      guestId: guest?.id || null,
      draft: draftFrom(guest),
      mealIndex: 0,
      promptId: null,
      promptHtml: '',
      promptHasButtons: false,
      touched: Date.now(),
    };
  }

  function context(s) {
    const st = settings();
    const guest = s.guestId ? findGuest(data(), s.guestId) : null;
    return {
      maxParty: clampInt(guest?.maxPartySize || st.maxPartySize, 1, 20, 1),
      askMeal: Boolean(st.askMeal) && st.mealOptions.length > 0,
      askPhone: Boolean(st.askPhone),
    };
  }

  // ---------- Guest records ----------

  function link(guest, from) {
    guest.telegramId = from.id;
    guest.telegramUsername = from.username || '';
    guest.telegramName = fullName(from);
    guest.telegramBlocked = false;
    guest.updatedAt = new Date().toISOString();
  }

  function refreshProfile(from) {
    const guest = findGuestByTelegram(data(), from.id);
    if (!guest) return;
    const username = from.username || '';
    const name = fullName(from);
    if (guest.telegramUsername !== username || guest.telegramName !== name || guest.telegramBlocked) {
      guest.telegramUsername = username;
      guest.telegramName = name;
      guest.telegramBlocked = false;
      store.save();
    }
  }

  /** Connects a Telegram account to an invitation created in the dashboard. */
  function claimInvite(invited, current, from) {
    const db = data();
    if (current && current.id !== invited.id) {
      if (current.source === 'bot') {
        // They replied before opening their personal link: keep that reply on the invitation.
        if (invited.status === 'pending' && current.status !== 'pending') {
          for (const key of ['status', 'partySize', 'companions', 'meals', 'dietary', 'message', 'respondedAt']) {
            invited[key] = current[key];
          }
        }
        if (!invited.phone) invited.phone = current.phone;
        if (!invited.side) invited.side = current.side;
        db.guests.splice(db.guests.indexOf(current), 1);
      } else {
        current.telegramId = null;
        current.telegramUsername = '';
        current.telegramName = '';
      }
    }
    link(invited, from);
    addActivity(db, 'link', `${invited.name} បានបើកការអញ្ជើញ`);
    store.save();
    return invited;
  }

  // ---------- Update routing ----------

  async function handleUpdate(update) {
    sweepSessions();
    try {
      if (update.message) await onMessage(update.message);
      else if (update.callback_query) await onCallback(update.callback_query);
    } finally {
      store.save(); // conversation progress and replies are stored data
    }
  }

  async function onMessage(msg) {
    if (msg.chat?.type !== 'private' || !msg.from || msg.from.is_bot) return;
    const chatId = msg.chat.id;
    refreshProfile(msg.from);
    const session = getSession(chatId);

    if (msg.contact) return onContact(chatId, msg, session);

    const text = (msg.text || '').trim();
    let action = null;
    let arg = '';
    if (text.startsWith('/')) {
      const [head, ...rest] = text.split(/\s+/);
      action = head.slice(1).split('@')[0].toLowerCase();
      arg = rest.join(' ');
    } else if (MENU_ACTIONS.has(text)) {
      action = MENU_ACTIONS.get(text);
    }

    if (action) return runAction(action, arg, chatId, msg.from, session);
    if (session) return onFlowText(chatId, msg.from, session, text);
    return send(chatId, T.fallback, { reply_markup: mainKeyboard() });
  }

  async function runAction(action, arg, chatId, from, session) {
    switch (action) {
      case 'start':
        return onStart(chatId, from, arg);
      case 'rsvp':
        return startRsvp(chatId, from);
      case 'cancel':
        return cancel(chatId);
      case 'admin':
        return linkAdmin(chatId, from, arg);
      case 'stats':
        return isAdmin(chatId) ? send(chatId, T.stats(computeStats(data())), dashboardMarkup()) : send(chatId, T.notAdmin);
      case 'myid':
        return send(chatId, T.myId(chatId));
      default:
        break;
    }
    const show = {
      myrsvp: showMyRsvp,
      details: showDetails,
      location: showLocation,
      schedule: showSchedule,
      contact: showContact,
      help: showHelp,
    }[action];
    if (!show) return send(chatId, T.unknownCommand, { reply_markup: mainKeyboard() });
    await show(chatId, from);
    // Looking something up mid-RSVP should not lose progress: ask the current question again.
    if (session?.step) {
      await send(chatId, T.continueRsvp);
      await ask(chatId, session);
    }
  }

  async function onStart(chatId, from, payload) {
    sessions.delete(chatId);
    let guest = findGuestByTelegram(data(), from.id);
    let claimed = false;
    if (payload) {
      const invited = findGuestByCode(data(), payload);
      if (!invited) {
        await send(chatId, T.badInvite);
      } else if (invited.telegramId && String(invited.telegramId) !== String(from.id)) {
        await send(chatId, T.inviteUsed);
      } else {
        guest = claimInvite(invited, guest, from);
        claimed = true;
      }
    }
    await send(chatId, T.welcome(settings(), from.first_name), { reply_markup: mainKeyboard() });
    if (!isRsvpOpen(settings())) return;
    if (!guest || guest.status === 'pending') {
      const hello = claimed ? `${T.invitedHello(guest.name)}\n\n` : '';
      const rows = [[button(T.BUTTONS.rsvpNow, 'rsvp:start')], appButton()].filter(Boolean);
      return send(chatId, hello + T.ctaPending, { reply_markup: inline(rows) });
    }
    return send(chatId, T.ctaResponded(guest.status), appUrl ? { reply_markup: inline([appButton()]) } : {});
  }

  // ---------- RSVP conversation ----------

  async function startRsvp(chatId, from) {
    if (!isRsvpOpen(settings())) {
      sessions.delete(chatId);
      return send(chatId, T.rsvpClosed(settings()), { reply_markup: mainKeyboard() });
    }
    const guest = findGuestByTelegram(data(), from.id);
    const s = newSession(guest);
    sessions.set(chatId, s);
    if (!guest && settings().inviteOnly) {
      s.step = 'code';
      return ask(chatId, s);
    }
    await send(chatId, guest ? T.rsvpStartKnown(guest.name, guest.status !== 'pending') : T.rsvpStartNew);
    return advance(chatId, s);
  }

  async function advance(chatId, s) {
    const c = context(s);
    const start = FLOW.findIndex(([name]) => name === s.step) + 1; // 0 when not started or after 'code'
    for (let i = start; i < FLOW.length; i += 1) {
      const [name, when] = FLOW[i];
      if (!when(s.draft, c)) continue;
      s.step = name;
      if (name === 'meal') {
        s.draft.meals = [];
        s.mealIndex = 0;
      }
      return ask(chatId, s);
    }
  }

  async function ask(chatId, s) {
    const st = settings();
    const d = s.draft;
    let text;
    let markup;
    switch (s.step) {
      case 'code':
        text = T.askCode;
        break;
      case 'name':
        text = T.askName;
        break;
      case 'attend':
        text = T.askAttend(st);
        markup = inline([[button(T.BUTTONS.yes, 'att:yes')], [button(T.BUTTONS.no, 'att:no')]]);
        break;
      case 'side':
        text = T.askSide(st);
        markup = inline([
          [button(st.sides[0], 'side:0'), button(st.sides[1], 'side:1')],
          [button(T.BUTTONS.both, 'side:both')],
        ]);
        break;
      case 'party': {
        const max = context(s).maxParty;
        text = T.askParty(max);
        markup = inline(chunk(Array.from({ length: max }, (_, i) => button(khmerDigits(i + 1), `party:${i + 1}`)), 5));
        break;
      }
      case 'companions':
        text = T.askCompanions(d.partySize - 1);
        markup = inline([[button(T.BUTTONS.skip, 'skip')]]);
        break;
      case 'meal':
        text = T.askMeal(d, s.mealIndex);
        markup = inline(st.mealOptions.map((meal, i) => [button(meal, `meal:${i}`)]));
        break;
      case 'dietary':
        text = T.askDietary;
        markup = inline([[button(T.BUTTONS.noDiet, 'skip')]]);
        break;
      case 'phone':
        text = T.askPhone;
        markup = {
          keyboard: [[{ text: T.BUTTONS.sharePhone, request_contact: true }], [{ text: T.BUTTONS.skip }]],
          resize_keyboard: true,
          one_time_keyboard: true,
        };
        break;
      case 'message':
        text = T.askMessage(Boolean(d.message));
        markup = inline([[button(T.BUTTONS.skip, 'skip')]]);
        break;
      case 'confirm':
        text = T.summary(d);
        markup = inline([
          [button(T.BUTTONS.confirm, 'conf:yes')],
          [button(T.BUTTONS.restart, 'conf:restart'), button(T.BUTTONS.cancel, 'conf:cancel')],
        ]);
        break;
      default:
        return;
    }
    const sent = await send(chatId, text, markup ? { reply_markup: markup } : {});
    s.promptId = sent?.message_id ?? null;
    s.promptHtml = text;
    s.promptHasButtons = Boolean(markup?.inline_keyboard);
    s.touched = Date.now();
  }

  /** Replace the question's buttons with the chosen answer, so the chat reads like a transcript. */
  async function markAnswered(chatId, s, label) {
    if (!s.promptId) return;
    await quiet(
      api.call('editMessageText', {
        chat_id: chatId,
        message_id: s.promptId,
        text: `${s.promptHtml}\n\n<b>➜ ${T.esc(label)}</b>`,
        parse_mode: 'HTML',
        link_preview_options: { is_disabled: true },
      }),
    );
  }

  async function clearButtons(chatId, s) {
    if (!s.promptId || !s.promptHasButtons) return;
    s.promptHasButtons = false;
    await quiet(
      api.call('editMessageReplyMarkup', {
        chat_id: chatId,
        message_id: s.promptId,
        reply_markup: { inline_keyboard: [] },
      }),
    );
  }

  async function onCallback(cq) {
    const chatId = cq.message?.chat?.id;
    const answer = (text) =>
      quiet(api.call('answerCallbackQuery', { callback_query_id: cq.id, ...(text ? { text } : {}) }));
    if (!chatId || cq.message.chat.type !== 'private') return answer();

    const [kind, value = ''] = String(cq.data || '').split(':');
    if (kind === 'rsvp') {
      await answer();
      return startRsvp(chatId, cq.from);
    }

    const s = getSession(chatId);
    const expectedStep = { att: 'attend', side: 'side', party: 'party', meal: 'meal', conf: 'confirm', skip: s?.step }[kind];
    const valid =
      s &&
      expectedStep &&
      s.step === expectedStep &&
      cq.message.message_id === s.promptId &&
      (kind !== 'skip' || SKIPPABLE.has(s.step));
    if (!valid) return answer(T.expired);

    await answer();
    s.touched = Date.now();
    return choose(chatId, cq.from, s, kind, value);
  }

  /** Apply a button answer (also used when someone types the answer instead of tapping). */
  async function choose(chatId, from, s, kind, value) {
    const st = settings();
    const d = s.draft;
    switch (kind) {
      case 'att':
        if (value === 'yes') {
          d.status = 'attending';
          if (context(s).maxParty === 1) {
            d.partySize = 1;
            d.companions = [];
          }
          await markAnswered(chatId, s, T.BUTTONS.yes);
        } else {
          d.status = 'declined';
          await markAnswered(chatId, s, T.BUTTONS.no);
        }
        return advance(chatId, s);
      case 'side': {
        const label = value === 'both' ? T.BUTTONS.both : st.sides[Number(value)];
        if (!label) return send(chatId, T.useButtons);
        d.side = label;
        await markAnswered(chatId, s, label);
        return advance(chatId, s);
      }
      case 'party': {
        const n = clampInt(value, 1, context(s).maxParty, 1);
        d.partySize = n;
        d.companions = n > 1 ? d.companions.slice(0, n - 1) : [];
        await markAnswered(chatId, s, T.partyLabel(n));
        return advance(chatId, s);
      }
      case 'meal': {
        const meal = st.mealOptions[Number(value)];
        if (!meal) return send(chatId, T.useButtons);
        d.meals[s.mealIndex] = meal;
        s.mealIndex += 1;
        await markAnswered(chatId, s, meal);
        return s.mealIndex < d.partySize ? ask(chatId, s) : advance(chatId, s);
      }
      case 'skip':
        if (s.step === 'companions') d.companions = [];
        if (s.step === 'dietary') d.dietary = '';
        // Skipping the message keeps an earlier one, if any.
        await markAnswered(chatId, s, s.step === 'dietary' ? T.BUTTONS.noDiet : T.BUTTONS.skip);
        return advance(chatId, s);
      case 'conf':
        if (value === 'yes') {
          await markAnswered(chatId, s, T.confirmed);
          return saveRsvp(chatId, from, s);
        }
        if (value === 'restart') {
          await markAnswered(chatId, s, T.BUTTONS.restart);
          const guest = s.guestId ? findGuest(data(), s.guestId) : null;
          s.draft = { ...draftFrom(guest), name: '' };
          s.step = null;
          return advance(chatId, s);
        }
        await markAnswered(chatId, s, T.BUTTONS.cancel);
        return cancel(chatId);
      default:
        return undefined;
    }
  }

  /** Understand typed answers to button questions ("បាទ", "២", "ត្រី", "yes"…). */
  function parseTypedChoice(s, text) {
    const st = settings();
    const t = latinDigits(text).trim().toLowerCase();
    switch (s.step) {
      case 'attend':
        // "no" first: មិន… ("not …") must not be read as មក ("come").
        if (startsWithWord(t, NO_WORDS)) return ['att', 'no'];
        if (startsWithWord(t, YES_WORDS)) return ['att', 'yes'];
        return null;
      case 'side': {
        const i = st.sides.findIndex((side) => side.toLowerCase() === t || side.replace(/^ខាង/, '') === t);
        if (i >= 0) return ['side', String(i)];
        return [T.BUTTONS.both, 'ទាំងពីរ', 'both'].includes(t) ? ['side', 'both'] : null;
      }
      case 'party': {
        const n = Number.parseInt(t, 10);
        return n >= 1 && n <= context(s).maxParty ? ['party', String(n)] : null;
      }
      case 'meal': {
        let i = st.mealOptions.findIndex((meal) => meal.toLowerCase() === t);
        if (i < 0 && /^\d+$/.test(t)) i = Number(t) - 1;
        return i >= 0 && i < st.mealOptions.length ? ['meal', String(i)] : null;
      }
      case 'confirm':
        if (['បាទ', 'ចាស', 'បញ្ជាក់', 'យល់ព្រម', 'yes', 'y', 'confirm', 'ok'].includes(t)) return ['conf', 'yes'];
        return null;
      default:
        return null;
    }
  }

  async function onFlowText(chatId, from, s, text) {
    s.touched = Date.now();
    if (!text) return send(chatId, T.textOnly);
    const d = s.draft;
    switch (s.step) {
      case 'code': {
        const guest = findGuestByCode(data(), text);
        if (!guest) return send(chatId, T.badCode);
        if (guest.telegramId && String(guest.telegramId) !== String(from.id)) return send(chatId, T.inviteUsed);
        claimInvite(guest, findGuestByTelegram(data(), from.id), from);
        s.guestId = guest.id;
        s.draft = draftFrom(guest);
        await send(chatId, T.invitedHello(guest.name));
        return advance(chatId, s);
      }
      case 'name': {
        const name = cleanText(text, 80);
        if (Array.from(name).length < 2) return send(chatId, T.nameTooShort);
        d.name = name;
        return advance(chatId, s);
      }
      case 'companions':
        await clearButtons(chatId, s);
        d.companions = toList(text, { maxItems: d.partySize - 1, maxLength: 80, separator: /[,;\n]+|\s+&\s+/ });
        return advance(chatId, s);
      case 'dietary':
        await clearButtons(chatId, s);
        d.dietary = cleanText(text, 300);
        return advance(chatId, s);
      case 'message':
        await clearButtons(chatId, s);
        d.message = cleanText(text, 1000, { multiline: true });
        return advance(chatId, s);
      case 'phone':
        if (text.toLowerCase() === T.BUTTONS.skip.toLowerCase()) {
          await send(chatId, T.ok, { reply_markup: mainKeyboard() });
          return advance(chatId, s);
        }
        if (!PHONE_RE.test(latinDigits(text))) return send(chatId, T.badPhone);
        d.phone = cleanText(latinDigits(text), 30);
        await send(chatId, T.thanksPhone, { reply_markup: mainKeyboard() });
        return advance(chatId, s);
      default: {
        const typed = parseTypedChoice(s, text);
        if (typed) return choose(chatId, from, s, typed[0], typed[1]);
        return send(chatId, T.useButtons);
      }
    }
  }

  async function onContact(chatId, msg, s) {
    if (s?.step !== 'phone') return send(chatId, T.fallback, { reply_markup: mainKeyboard() });
    let phone = String(msg.contact.phone_number || '').replace(/[^\d+]/g, '');
    if (phone && !phone.startsWith('+')) phone = `+${phone}`;
    s.draft.phone = phone;
    s.touched = Date.now();
    await send(chatId, T.thanksPhone, { reply_markup: mainKeyboard() });
    return advance(chatId, s);
  }

  async function saveRsvp(chatId, from, s) {
    const st = settings();
    if (!isRsvpOpen(st)) {
      sessions.delete(chatId);
      return send(chatId, T.rsvpClosed(st), { reply_markup: mainKeyboard() });
    }
    const db = data();
    const found = (s.guestId && findGuest(db, s.guestId)) || findGuestByTelegram(db, from.id);
    const { guest, firstReply } = recordRsvp(found, from, s.draft);
    sessions.delete(chatId);
    await send(chatId, T.thanks(guest, st), { reply_markup: mainKeyboard() });
    await notifyAdmins(T.adminRsvp(guest, firstReply));
  }

  /** Saves a finished reply, from the chat or the Mini App, and logs it. */
  function recordRsvp(found, from, d) {
    const db = data();
    const now = new Date().toISOString();
    let guest = found;
    const firstReply = !guest || guest.status === 'pending';
    if (!guest) guest = createGuest(db, { source: 'bot' });
    const attending = d.status === 'attending';
    Object.assign(guest, {
      name: d.name,
      status: d.status,
      partySize: attending ? d.partySize || 1 : 0,
      companions: attending && d.partySize > 1 ? d.companions : [],
      meals: attending ? d.meals.slice(0, d.partySize) : [],
      dietary: attending ? d.dietary : '',
      side: d.side || guest.side || '',
      phone: d.phone || guest.phone || '',
      message: d.message || '',
      respondedAt: guest.respondedAt || now,
    });
    link(guest, from);
    addActivity(
      db,
      'rsvp',
      `${guest.name} ${firstReply ? 'បានឆ្លើយតប' : 'បានកែប្រែការឆ្លើយតប'}៖ ${
        attending ? `មកចូលរួម (${guest.partySize} នាក់)` : 'មិនអាចមក'
      }`,
    );
    store.save();
    return { guest, firstReply };
  }

  async function cancel(chatId) {
    if (!sessions.delete(chatId)) return send(chatId, T.nothingToCancel, { reply_markup: mainKeyboard() });
    return send(chatId, T.cancelled, { reply_markup: mainKeyboard() });
  }

  // ---------- Information ----------

  async function showMyRsvp(chatId, from) {
    const guest = findGuestByTelegram(data(), from.id);
    const open = isRsvpOpen(settings());
    if (!guest || guest.status === 'pending') {
      const text = guest ? T.notRepliedNamed(guest.name) : T.notReplied;
      return send(chatId, text, open ? { reply_markup: inline([[button(T.BUTTONS.rsvpNow, 'rsvp:start')]]) } : {});
    }
    return send(
      chatId,
      T.summary(guest, { title: T.myRsvpTitle, table: guest.table }),
      open ? { reply_markup: inline([[button(T.BUTTONS.change, 'rsvp:start')]]) } : {},
    );
  }

  function showDetails(chatId) {
    const st = settings();
    return send(chatId, T.details(st, daysUntil(st.weddingDate), isRsvpOpen(st)));
  }

  function showLocation(chatId) {
    const st = settings();
    const hasCoords = Number.isFinite(st.latitude) && Number.isFinite(st.longitude);
    const mapUrl = mapLink(st);
    const extra = mapUrl ? { reply_markup: inline([[{ text: T.BUTTONS.map, url: mapUrl }]]) } : {};
    if (hasCoords) {
      return api.call('sendVenue', {
        chat_id: chatId,
        latitude: st.latitude,
        longitude: st.longitude,
        title: st.venueName || T.venueFallback,
        address: st.venueAddress || st.venueName || T.venueFallback,
        ...extra,
      });
    }
    if (!st.venueName && !st.venueAddress) return send(chatId, T.locationSoon);
    return send(chatId, T.location(st), extra);
  }

  const showSchedule = (chatId) => send(chatId, T.schedule(data().schedule));
  const showContact = (chatId) => send(chatId, T.contact(settings()));
  const showHelp = (chatId) => send(chatId, T.help(settings()), { reply_markup: mainKeyboard() });

  // ---------- The couple (admins) ----------

  function adminIds() {
    const ids = new Map(); // keyed by string to de-duplicate, values keep Telegram's numeric ids
    for (const id of envAdminIds) ids.set(String(id), /^-?\d+$/.test(String(id)) ? Number(id) : id);
    for (const admin of data().admins) ids.set(String(admin.chatId), admin.chatId);
    return [...ids.values()];
  }

  const isAdmin = (chatId) => adminIds().some((id) => String(id) === String(chatId));

  async function notifyAdmins(text) {
    for (const id of adminIds()) await quiet(send(id, text));
  }

  async function linkAdmin(chatId, from, code) {
    const failures = adminFailures.get(chatId);
    if (failures && Date.now() - failures.at > 3600 * 1000) adminFailures.delete(chatId);
    else if (failures && failures.count >= 5) return send(chatId, T.adminLocked);

    const db = data();
    if (!code || code.trim().toUpperCase() !== db.adminLinkCode) {
      const prev = adminFailures.get(chatId);
      adminFailures.set(chatId, { count: (prev?.count || 0) + 1, at: Date.now() });
      return send(chatId, T.adminBadCode);
    }
    adminFailures.delete(chatId);
    if (!db.admins.some((a) => String(a.chatId) === String(chatId))) {
      db.admins.push({ chatId, name: fullName(from), username: from.username || '', linkedAt: new Date().toISOString() });
    }
    db.adminLinkCode = randomCode(8); // one-time code
    addActivity(db, 'admin', `${fullName(from) || 'អ្នកប្រើម្នាក់'} បានភ្ជាប់ Telegram ជាម្ចាស់កម្មវិធី`);
    store.save();
    return send(chatId, T.adminLinked(Boolean(appUrl)), dashboardMarkup());
  }

  // ---------- Mini App: the invitation with a reply form, inside Telegram ----------

  /** The Mini App is served at /app on the bot's public https address; there is none locally. */
  function setOrigin(origin) {
    appUrl = /^https:\/\/[^/]+$/.test(origin || '') ? `${origin}/app` : '';
    info.appUrl = appUrl; // shown in the dashboard's settings
  }

  /** What the Mini App shows this Telegram user: their invitation, their reply so far, and the form's choices. */
  function appView(user, notice = '') {
    const db = data();
    const st = settings();
    const guest = findGuestByTelegram(db, user.id);
    return {
      ...inviteInfo(db, guest?.inviteCode || '', info.username),
      app: {
        notice,
        needsCode: !guest && Boolean(st.inviteOnly),
        askName: !guest, // names of invited guests are written by the couple
        reply: {
          name: guest?.name || fullName(user),
          status: guest?.status || 'pending',
          side: guest?.side || '',
          partySize: guest?.partySize || 1,
          companions: guest?.companions || [],
          meals: guest?.meals || [],
          dietary: guest?.dietary || '',
          phone: guest?.phone || '',
          message: guest?.message || '',
        },
        sides: [...st.sides, T.BUTTONS.both],
        maxParty: clampInt(guest?.maxPartySize || st.maxPartySize, 1, 20, 1),
        mealOptions: st.askMeal ? st.mealOptions : [],
        askPhone: Boolean(st.askPhone),
        summary: isAdmin(user.id) ? hostSummary(db) : null,
      },
    };
  }

  /** For the couple (linked with /admin): the reply count and the latest replies. */
  function hostSummary(db) {
    const s = computeStats(db);
    const recent = db.guests
      .filter((g) => g.status !== 'pending' && g.respondedAt)
      .sort((a, b) => (a.respondedAt < b.respondedAt ? 1 : -1))
      .slice(0, 5)
      .map((g) => ({ name: g.name, status: g.status, partySize: g.partySize || 0 }));
    return {
      parties: s.parties,
      attendingParties: s.attendingParties,
      attendingPeople: s.attendingPeople,
      declinedParties: s.declinedParties,
      pendingParties: s.pendingParties,
      recent,
    };
  }

  /** The Mini App form, checked the way the chat checks each answer. Returns a draft, or { error }. */
  function draftFromForm(form, guest, user) {
    const st = settings();
    const d = draftFrom(guest);
    if (!guest) {
      d.name = cleanText(form.name || fullName(user), 80);
      if (Array.from(d.name).length < 2) return { error: T.APP.needName };
    }
    if (form.status !== 'attending' && form.status !== 'declined') return { error: T.APP.needStatus };
    d.status = form.status;
    if (d.status === 'attending') {
      const maxParty = clampInt(guest?.maxPartySize || st.maxPartySize, 1, 20, 1);
      d.partySize = clampInt(latinDigits(String(form.partySize ?? 1)), 1, maxParty, 1);
      const side = cleanText(form.side, 40);
      if (!d.side && [...st.sides, T.BUTTONS.both].includes(side)) d.side = side;
      d.companions =
        d.partySize > 1
          ? toList(form.companions, { maxItems: d.partySize - 1, maxLength: 80, separator: /[,;\n]+|\s+&\s+/ })
          : [];
      if (st.askMeal && st.mealOptions.length) {
        const meals = (Array.isArray(form.meals) ? form.meals : []).map((meal) => cleanText(meal, 40));
        d.meals = meals.slice(0, d.partySize).filter((meal) => st.mealOptions.includes(meal));
        if (d.meals.length < d.partySize) return { error: T.APP.needMeals };
      }
      d.dietary = cleanText(form.dietary, 300);
      const phone = latinDigits(String(form.phone ?? '')).trim();
      if (st.askPhone && phone) {
        if (!PHONE_RE.test(phone)) return { error: T.APP.badPhone };
        d.phone = cleanText(phone, 30);
      }
    }
    d.message = cleanText(form.message, 1000, { multiline: true });
    return d;
  }

  const webApp = {
    /** Telegram's signed init data → { user, startParam }, or null when it is not genuine or too old. */
    verify: (initData) => api.checkWebAppData?.(initData) || null,

    /** The couple: accounts linked with /admin (or listed in ADMIN_TELEGRAM_IDS) may open the dashboard. */
    isAdmin: (telegramId) => isAdmin(telegramId),

    /** The Mini App opens. A code (typed, or a t.me/…?startapp=CODE link) connects the guest's invitation first. */
    open(user, code = '') {
      refreshProfile(user);
      let notice = '';
      if (String(code || '').trim()) {
        const invited = findGuestByCode(data(), code);
        const current = findGuestByTelegram(data(), user.id);
        if (!invited) notice = T.APP.badCode;
        else if (invited.telegramId && String(invited.telegramId) !== String(user.id)) notice = T.APP.inviteUsed;
        else if (current?.id !== invited.id) claimInvite(invited, current, user);
      }
      return appView(user, notice);
    },

    /** A reply sent from the Mini App: saved like a chat reply, confirmed in the chat, and sent to the couple. */
    async rsvp(user, form) {
      const st = settings();
      if (!isRsvpOpen(st)) return { error: T.APP.closed };
      const guest = findGuestByTelegram(data(), user.id);
      if (!guest && st.inviteOnly) return { error: T.APP.needCode };
      const draft = draftFromForm(form || {}, guest, user);
      if (draft.error) return draft;
      sessions.delete(user.id); // a reply half-done in the chat is replaced by this one
      const saved = recordRsvp(guest, user, draft);
      await quiet(send(user.id, T.thanks(saved.guest, st), { reply_markup: mainKeyboard() }));
      await notifyAdmins(T.adminRsvp(saved.guest, saved.firstReply));
      return appView(user);
    },
  };

  /** The button beside the message box opens the Mini App when there is one, else Telegram's usual menu. */
  async function setupMenuButton() {
    const current = await quiet(api.call('getChatMenuButton'));
    if (!current) return;
    if (appUrl) {
      if (current.type === 'web_app' && current.web_app?.url === appUrl && current.text === T.MENU_APP) return;
      await quiet(
        api.call('setChatMenuButton', { menu_button: { type: 'web_app', text: T.MENU_APP, web_app: { url: appUrl } } }),
      );
    } else if (current.type === 'web_app' && /\/app$/.test(current.web_app?.url || '')) {
      // Running locally: this copy cannot serve the Mini App, so put back the usual menu.
      await quiet(api.call('setChatMenuButton', { menu_button: { type: 'default' } }));
    }
  }

  // ---------- Messages from the dashboard ----------

  /** Queue a message to a group of guests. The queue is stored, so sending resumes after a restart. */
  function broadcast({ audience, text, rsvpButton }) {
    const db = data();
    const recipients = audienceGuests(db, audience);
    const record = {
      id: newId(),
      audience,
      text,
      rsvpButton: Boolean(rsvpButton),
      total: recipients.length,
      sent: 0,
      failed: 0,
      status: 'sending',
      createdAt: new Date().toISOString(),
      finishedAt: null,
      queue: recipients.map((g) => g.id),
    };
    db.broadcasts.unshift(record);
    if (db.broadcasts.length > 50) db.broadcasts.length = 50;
    store.save();
    queueChanged();
    const { queue, ...visible } = record;
    return visible;
  }

  /** Send up to `limit` queued messages. Returns true while more are waiting. */
  async function sendQueued(limit = 25) {
    const db = data();
    let budget = limit;
    for (const record of db.broadcasts) {
      if (record.status !== 'sending') continue;
      while (record.queue?.length && budget > 0) {
        budget -= 1;
        const guest = findGuest(db, record.queue.shift());
        if (!guest?.telegramId || guest.telegramBlocked) {
          record.failed += 1;
          continue;
        }
        try {
          await api.call('sendMessage', {
            chat_id: guest.telegramId,
            text: personalize(record.text, guest),
            link_preview_options: { is_disabled: true },
            ...(record.rsvpButton ? { reply_markup: inline([[button(T.BUTTONS.rsvpNow, 'rsvp:start')]]) } : {}),
          });
          record.sent += 1;
        } catch (err) {
          record.failed += 1;
          if (err.code === 403) guest.telegramBlocked = true;
          logger.warn(`[bot] Could not message ${guest.name}: ${err.message}`);
        }
        store.save();
        await sleep(50); // stay well under Telegram's rate limits
      }
      if (!record.queue?.length) {
        record.status = 'done';
        record.finishedAt = new Date().toISOString();
        delete record.queue;
        addActivity(db, 'broadcast', `បានផ្ញើសារដល់ ${record.sent} នៃ ${record.total} ការអញ្ជើញ`);
        store.save();
      }
      if (budget <= 0) break;
    }
    return db.broadcasts.some((b) => b.status === 'sending');
  }

  let pumping = false;
  async function pump() {
    if (pumping) return;
    pumping = true;
    try {
      let more = true;
      while (!stopped && more) more = await sendQueued(25);
    } catch (err) {
      logger.error('[bot] Broadcast failed:', err);
    } finally {
      pumping = false;
    }
  }

  const queueChanged = () => (onQueue ? onQueue() : pump());

  async function sendDirect(guestId, text) {
    const db = data();
    const guest = findGuest(db, guestId);
    if (!guest) throw new Error('រកមិនឃើញភ្ញៀវ');
    if (!guest.telegramId) throw new Error(`${guest.name} មិនទាន់បានបើកបូតនៅឡើយ`);
    try {
      await api.call('sendMessage', {
        chat_id: guest.telegramId,
        text: personalize(text, guest),
        link_preview_options: { is_disabled: true },
      });
    } catch (err) {
      if (err.code === 403) {
        guest.telegramBlocked = true;
        store.save();
        throw new Error(`${guest.name} បានប្លុកបូត`);
      }
      throw err;
    }
    addActivity(db, 'message', `បានផ្ញើសារទៅ ${guest.name}`);
    store.save();
  }

  // ---------- Lifecycle ----------

  /** Check the token with Telegram. Returns false if the bot cannot be reached (see info.error). */
  async function connect() {
    try {
      const me = await api.call('getMe');
      Object.assign(info, { status: 'online', username: me.username, name: me.first_name, error: null });
      return true;
    } catch (err) {
      tokenRejected = err.code === 401 || err.code === 404;
      Object.assign(info, {
        status: 'error',
        error: tokenRejected
          ? 'Telegram មិនទទួលស្គាល់ BOT_TOKEN ទេ។ សូមពិនិត្យ BOT_TOKEN។'
          : `មិនអាចភ្ជាប់ទៅ Telegram បានទេ (${err.description || err.message})។`,
      });
      logger.error(`[bot] ${info.error}`);
      return false;
    }
  }

  /** Cloudflare mode: ask Telegram to deliver updates to this URL (one at a time, in order). */
  async function useWebhook(url, secretToken) {
    setOrigin(new URL(url).origin);
    const current = await api.call('getWebhookInfo');
    if (current.url !== url) {
      await api.call('setWebhook', {
        url,
        secret_token: secretToken,
        allowed_updates: ['message', 'callback_query'],
        max_connections: 1,
      });
      logger.log(`[bot] Webhook ${url}`);
    }
    await setupProfile();
    await setupMenuButton();
  }

  /** Once per start-up, so a reworded menu (texts.js) reaches Telegram after every update. */
  async function setupProfile() {
    await quiet(api.call('setMyCommands', { commands: T.COMMANDS }));
    // The "What can this bot do?" text guests see before pressing Start, unless the couple
    // already wrote their own in @BotFather.
    const description = await quiet(api.call('getMyDescription'));
    if (description && !description.description) {
      await quiet(api.call('setMyDescription', { description: T.BOT_DESCRIPTION }));
    }
    const short = await quiet(api.call('getMyShortDescription'));
    if (short && !short.short_description) {
      await quiet(api.call('setMyShortDescription', { short_description: T.BOT_SHORT_DESCRIPTION }));
    }
  }

  /** Local mode: connect, then long-poll for updates until stop(). */
  async function start() {
    while (!stopped && !(await connect())) {
      if (tokenRejected) return;
      await sleep(15_000);
    }
    if (stopped) return;
    await setupProfile();
    try {
      const webhook = await api.call('getWebhookInfo');
      if (webhook.url) {
        logger.warn(`[bot] កំពុងដក webhook (${webhook.url}) ដើម្បីឱ្យកុំព្យូទ័រនេះទទួលសារជំនួសវិញ។`);
        await api.call('deleteWebhook');
      }
    } catch (err) {
      logger.warn(`[bot] ${err.message}`);
    }
    await setupMenuButton();
    poller = startPolling(api, handleUpdate, {
      logger,
      onFatal: (err) =>
        Object.assign(info, {
          status: 'error',
          error:
            err.code === 409
              ? 'កម្មវិធីមួយទៀត (webhook នៅលើ Cloudflare) កំពុងទទួលសារ Telegram។'
              : 'Telegram មិនទទួលស្គាល់ BOT_TOKEN ទេ។',
        }),
    });
    logger.log(`[bot] @${info.username} កំពុងដំណើរការ — ភ្ញៀវអាចបើក https://t.me/${info.username}`);
    if (data().broadcasts.some((b) => b.status === 'sending')) queueChanged(); // resume after a restart
  }

  function stop() {
    stopped = true;
    poller?.stop();
  }

  return {
    info,
    connect,
    useWebhook,
    setOrigin,
    start,
    stop,
    handleUpdate,
    broadcast,
    sendQueued,
    sendDirect,
    sessions,
    webApp,
  };
}
