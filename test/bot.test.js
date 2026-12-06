import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../src/store.js';
import { createBot } from '../src/bot.js';
import { createGuest } from '../src/model.js';
import { APP, BUTTONS, MENU, MENU_APP } from '../src/texts.js';
import { verifyWebAppData } from '../src/webapp.js';
import { TOKEN, signInitData } from './helpers.js';

const silent = { log() {}, warn() {}, error() {} };

/** A bot wired to a fake Telegram API that records every call. */
function setup(settings = {}) {
  const store = new Store(null).load();
  Object.assign(store.data.settings, { coupleNames: 'ដារ៉ា & សុភា', weddingDate: '2099-06-12', ...settings });
  const calls = [];
  let nextMessageId = 1;
  const api = {
    async call(method, params) {
      const entry = { method, params, result: true };
      if (method === 'sendMessage') entry.result = { message_id: nextMessageId++, chat: { id: params.chat_id } };
      calls.push(entry);
      return entry.result;
    },
    checkWebAppData: (initData) => verifyWebAppData(initData, TOKEN),
  };
  const bot = createBot({ api, store, logger: silent });
  const kim = { id: 111, first_name: 'Kim', username: 'kim' };
  let updateId = 1;

  const say = (text, from = kim, extra = {}) =>
    bot.handleUpdate({ update_id: updateId++, message: { message_id: 1, chat: { id: from.id, type: 'private' }, from, text, ...extra } });

  /** Tap the newest inline button with this label, the way Telegram would. */
  async function tap(label, from = kim) {
    for (let i = calls.length - 1; i >= 0; i -= 1) {
      const c = calls[i];
      if (c.method !== 'sendMessage' || c.params.chat_id !== from.id) continue;
      const btn = c.params.reply_markup?.inline_keyboard?.flat().find((b) => b.text === label);
      if (!btn) continue;
      return bot.handleUpdate({
        update_id: updateId++,
        callback_query: { id: `cb${updateId}`, from, data: btn.callback_data, message: { message_id: c.result.message_id, chat: { id: from.id, type: 'private' } } },
      });
    }
    throw new Error(`No button "${label}" found`);
  }

  const sent = (chatId = kim.id) => calls.filter((c) => c.method === 'sendMessage' && c.params.chat_id === chatId);
  const lastText = (chatId = kim.id) => sent(chatId).at(-1).params.text;
  return { store, bot, calls, kim, say, tap, sent, lastText };
}

test('a guest completes an RSVP for two people from scratch', async () => {
  const { store, bot, say, tap, lastText, sent } = setup({ askMeal: true });
  await say('/start');
  assert.match(sent()[0].params.text, /ដារ៉ា &amp; សុភា/);
  assert.ok(sent()[0].params.reply_markup.keyboard, 'main menu keyboard is shown');

  await say(MENU.rsvp);
  assert.match(lastText(), /ឈ្មោះពេញ/);
  await say('គីម ចាន់');
  assert.match(lastText(), /មកចូលរួម នា<b>ថ្ងៃសុក្រ ទី១២ ខែមិថុនា ឆ្នាំ២០៩៩<\/b>/);
  await tap(BUTTONS.yes);
  assert.match(lastText(), /តើអ្នកជាភ្ញៀវ/);
  await tap('ខាងកូនក្រមុំ');
  assert.match(lastText(), /តើមានប៉ុន្មាននាក់/);
  await tap('២'); // party-size buttons use Khmer numerals
  assert.match(lastText(), /អ្នកមកជាមួយ<\/b> ឈ្មោះអ្វី/);
  await say('លីណា');
  assert.match(lastText(), /តើ <b>អ្នក<\/b> ចង់បានម្ហូបអ្វី/);
  await tap('សាច់មាន់');
  assert.match(lastText(), /ចុះសម្រាប់ <b>លីណា<\/b> វិញ/);
  await tap('ត្រី');
  assert.match(lastText(), /អាឡែហ្ស៊ី/);
  await tap(BUTTONS.noDiet);
  assert.match(lastText(), /លេខទូរស័ព្ទ/);
  await say('០១២ ៣៤៥ ៦៧៨'); // typed with Khmer numerals
  assert.match(lastText(), /ពាក្យជូនពរ/);
  await say('សូមអបអរសាទរ!');
  assert.match(lastText(), /សូមពិនិត្យការឆ្លើយតបរបស់អ្នក/);
  assert.match(lastText(), /អ្នក៖ សាច់មាន់ · លីណា៖ ត្រី/);
  assert.match(lastText(), /២ នាក់/);
  await tap(BUTTONS.confirm);
  assert.match(lastText(), /សូមអរគុណ <b>គីម ចាន់<\/b>/);

  const [guest] = store.data.guests;
  assert.equal(store.data.guests.length, 1);
  assert.equal(guest.name, 'គីម ចាន់');
  assert.equal(guest.status, 'attending');
  assert.equal(guest.partySize, 2);
  assert.deepEqual(guest.companions, ['លីណា']);
  assert.deepEqual(guest.meals, ['សាច់មាន់', 'ត្រី']);
  assert.equal(guest.side, 'ខាងកូនក្រមុំ');
  assert.equal(guest.phone, '012 345 678', 'Khmer numerals are saved as 0-9');
  assert.equal(guest.message, 'សូមអបអរសាទរ!');
  assert.equal(guest.telegramId, 111);
  assert.equal(guest.source, 'bot');
  assert.equal(bot.sessions.size, 0, 'conversation is finished');
  assert.ok(store.data.activity.some((a) => a.text === 'គីម ចាន់ បានឆ្លើយតប៖ មកចូលរួម (2 នាក់)'));
});

test('meal choice is off by default, so it is not asked', async () => {
  const { say, tap, lastText } = setup();
  await say(MENU.rsvp);
  await say('គីម ចាន់');
  await tap(BUTTONS.yes);
  await tap('ខាងកូនកំលោះ');
  await tap('១');
  assert.match(lastText(), /អាឡែហ្ស៊ី/, 'goes straight from party size to dietary needs');
});

test('an invited guest opens their personal link and declines', async () => {
  const { store, say, tap, lastText } = setup();
  const invited = createGuest(store.data, { name: 'លោកយាយ ម៉ៅ សារ៉ន', side: 'ខាងកូនកំលោះ', maxPartySize: 1 });

  await say(`/start ${invited.inviteCode}`);
  assert.equal(invited.telegramId, 111, 'invitation is linked to this Telegram account');
  assert.match(lastText(), /រកឃើញការអញ្ជើញរបស់អ្នកហើយ — សូមស្វាគមន៍ <b>លោកយាយ ម៉ៅ សារ៉ន<\/b>/);
  assert.equal(store.data.activity[0].text, 'លោកយាយ ម៉ៅ សារ៉ន បានបើកការអញ្ជើញ');

  await tap(BUTTONS.rsvpNow);
  assert.match(lastText(), /មកចូលរួម នា/, 'name is known, so it is not asked');
  await tap(BUTTONS.no);
  assert.match(lastText(), /ពាក្យជូនពរ/);
  await tap(BUTTONS.skip);
  await tap(BUTTONS.confirm);

  assert.equal(store.data.guests.length, 1, 'no duplicate guest is created');
  assert.equal(invited.status, 'declined');
  assert.equal(invited.partySize, 0);
  assert.match(lastText(), /យើងខ្ញុំនឹងនឹកអ្នក/);
});

test('typed Khmer answers and Khmer numerals are understood', async () => {
  const { store, say, tap, lastText } = setup({ askPhone: false, askMeal: true });
  const invited = createGuest(store.data, { name: 'សុខ ពិសី', side: 'ខាងកូនកំលោះ', maxPartySize: 1 });
  await say(`/start ${invited.inviteCode}`);
  await say(MENU.rsvp);
  await say('ចាស ខ្ញុំនឹងមក'); // typed instead of tapping
  assert.match(lastText(), /ចង់បានម្ហូបអ្វី/, 'side and party size are skipped');
  await say('៤'); // the fourth meal, by number
  await say('អាឡែហ្ស៊ីសណ្តែកដី');
  await tap(BUTTONS.skip);
  await tap(BUTTONS.confirm);
  assert.equal(invited.status, 'attending');
  assert.equal(invited.partySize, 1);
  assert.deepEqual(invited.meals, ['បួស']);
  assert.equal(invited.dietary, 'អាឡែហ្ស៊ីសណ្តែកដី');

  // "មិន…" (not) must never be read as "មក" (come).
  const other = setup();
  await other.say(MENU.rsvp);
  await other.say('ចាន់ ធារី');
  await other.say('មិនអាចមកបានទេ');
  assert.equal(other.bot.sessions.get(111).draft.status, 'declined');

  const party = setup();
  await party.say(MENU.rsvp);
  await party.say('ចាន់ ធារី');
  await party.say('បាទ');
  await party.say('ខាងកូនក្រមុំ');
  await party.say('៣');
  assert.equal(party.bot.sessions.get(111).draft.partySize, 3);
});

test('invite-only mode asks for a code and links the right guest', async () => {
  const { store, say, lastText } = setup({ inviteOnly: true });
  const invited = createGuest(store.data, { name: 'កញ្ញា លី ស្រីនាង' });
  await say(MENU.rsvp);
  assert.match(lastText(), /លេខកូដអញ្ជើញ/);
  await say('WRONG123');
  assert.match(lastText(), /រកមិនឃើញលេខកូដនេះទេ/);
  await say(invited.inviteCode.toLowerCase());
  assert.equal(invited.telegramId, 111);
  assert.match(lastText(), /មកចូលរួម នា/);
});

test('an invitation already linked to someone else is refused', async () => {
  const { store, say, sent } = setup();
  const invited = createGuest(store.data, { name: 'កញ្ញា លី ស្រីនាង', telegramId: 999 });
  await say(`/start ${invited.inviteCode}`);
  assert.equal(invited.telegramId, 999);
  assert.ok(store.data.guests.length === 1);
  assert.ok(sent().some((m) => /គណនី Telegram ផ្សេងរួចហើយ/.test(m.params.text)));
});

test('old buttons cannot change answers', async () => {
  const { bot, calls, say, tap, lastText } = setup({ askMeal: true });
  await say(MENU.rsvp);
  await say('គីម ចាន់');
  await tap(BUTTONS.yes);
  await tap('ខាងកូនក្រមុំ');
  await tap('២');
  await tap(BUTTONS.skip); // companions
  await tap('សាច់មាន់'); // meal 1 of 2 — the next question has its own buttons
  const before = calls.length;
  // Re-tap the first meal question's "សាច់គោ" (an outdated message).
  const firstMealPrompt = calls.filter((c) => c.method === 'sendMessage' && /ចង់បានម្ហូបអ្វី/.test(c.params.text)).at(0);
  const beef = firstMealPrompt.params.reply_markup.inline_keyboard.flat().find((b) => b.text === 'សាច់គោ');
  await bot.handleUpdate({ update_id: 999, callback_query: { id: 'old', from: { id: 111, first_name: 'Kim' }, data: beef.callback_data, message: { message_id: firstMealPrompt.result.message_id, chat: { id: 111, type: 'private' } } } });
  const answer = calls.slice(before).find((c) => c.method === 'answerCallbackQuery');
  assert.match(answer.params.text, /លែងប្រើបានហើយ/);
  assert.deepEqual(bot.sessions.get(111).draft.meals, ['សាច់មាន់']);
  assert.match(lastText(), /ចុះសម្រាប់ <b>ភ្ញៀវទី ២<\/b>/);
});

test('asking for details mid-RSVP keeps progress', async () => {
  const { bot, say, lastText, sent } = setup({ venueName: 'សួនផ្កាកុលាប', ceremonyTime: '17:00' });
  await say(MENU.rsvp);
  await say('គីម ចាន់');
  await say(MENU.details);
  const texts = sent().map((m) => m.params.text);
  assert.ok(texts.some((t) => /សួនផ្កាកុលាប/.test(t) && /៥:០០ ល្ងាច/.test(t)));
  assert.match(lastText(), /មកចូលរួម នា/, 'the current question is asked again');
  assert.equal(bot.sessions.get(111).draft.name, 'គីម ចាន់');
});

test('RSVP closes after the deadline', async () => {
  const { say, lastText } = setup({ rsvpDeadline: '2000-01-01' });
  await say(MENU.rsvp);
  assert.match(lastText(), /ការឆ្លើយតបត្រូវបានបិទហើយ/);
});

test('the couple links Telegram with a one-time code and gets notified', async () => {
  const { store, say, tap, sent } = setup();
  const admin = { id: 500, first_name: 'Alex' };
  await say('/admin WRONGCODE', admin);
  assert.match(sent(500).at(-1).params.text, /លេខកូដមិនត្រឹមត្រូវទេ/);
  const code = store.data.adminLinkCode;
  await say(`/admin ${code}`, admin);
  assert.equal(store.data.admins.length, 1);
  assert.notEqual(store.data.adminLinkCode, code, 'code rotates after use');

  await say(MENU.rsvp);
  await say('គីម ចាន់');
  await tap(BUTTONS.no);
  await tap(BUTTONS.skip);
  await tap(BUTTONS.confirm);
  assert.match(sent(500).at(-1).params.text, /ការឆ្លើយតបថ្មី[\s\S]*គីម ចាន់<\/b> មិនអាចមកបាន/);

  await say('/stats', admin);
  assert.match(sent(500).at(-1).params.text, /សង្ខេបការឆ្លើយតប/);
  await say('/stats');
  assert.match(sent().at(-1).params.text, /សម្រាប់តែម្ចាស់កម្មវិធី/);
});

test('broadcasts are queued, sent in batches, and skip guests who blocked the bot', async () => {
  const store = new Store(null).load();
  const calls = [];
  const api = {
    async call(method, params) {
      calls.push({ method, params });
      if (method === 'sendMessage' && params.chat_id === 3) {
        const err = new Error('Forbidden: bot was blocked by the user');
        err.code = 403;
        throw err;
      }
      return { message_id: 1 };
    },
  };
  let wakeUps = 0;
  const bot = createBot({ api, store, logger: silent, onQueue: () => (wakeUps += 1) });
  for (const [id, status] of [[1, 'pending'], [2, 'pending'], [3, 'pending'], [4, 'attending']]) {
    createGuest(store.data, { name: `Guest ${id}`, telegramId: id, status });
  }
  createGuest(store.data, { name: 'Not on Telegram', status: 'pending' });

  const record = bot.broadcast({ audience: 'pending', text: 'Hi {name}!', rsvpButton: true });
  assert.equal(record.total, 3);
  assert.equal(wakeUps, 1);
  assert.equal('queue' in record, false, 'the queue is internal');
  assert.equal(await bot.sendQueued(2), true, 'one message still waiting');
  assert.equal(await bot.sendQueued(10), false);

  const stored = store.data.broadcasts[0];
  assert.equal(stored.status, 'done');
  assert.equal(stored.sent, 2);
  assert.equal(stored.failed, 1);
  assert.equal(store.data.guests.find((g) => g.telegramId === 3).telegramBlocked, true);
  const sentTexts = calls.filter((c) => c.method === 'sendMessage').map((c) => c.params.text);
  assert.deepEqual(sentTexts, ['Hi Guest 1!', 'Hi Guest 2!', 'Hi Guest 3!']);
  assert.ok(calls[0].params.reply_markup.inline_keyboard, 'RSVP button attached');
});

test('an RSVP in progress survives a restart', async () => {
  const { store, say, calls } = setup();
  await say(MENU.rsvp);
  await say('គីម ចាន់');
  store.data = JSON.parse(JSON.stringify(store.data)); // as if saved and loaded again
  const restarted = createBot({ api: { call: async () => ({ message_id: 99 }) }, store, logger: silent });
  const prompt = calls.filter((c) => c.method === 'sendMessage' && /មកចូលរួម នា/.test(c.params.text)).at(-1);
  const yes = prompt.params.reply_markup.inline_keyboard.flat().find((b) => b.text === BUTTONS.yes);
  await restarted.handleUpdate({
    update_id: 50,
    callback_query: { id: 'x', from: { id: 111, first_name: 'Kim' }, data: yes.callback_data, message: { message_id: prompt.result.message_id, chat: { id: 111, type: 'private' } } },
  });
  assert.equal(store.data.sessions[111].draft.status, 'attending');
  assert.equal(store.data.sessions[111].step, 'side');
});

test('guest names are escaped in Telegram HTML', async () => {
  const { say, tap, lastText } = setup();
  await say(MENU.rsvp);
  await say('<b>Evil</b> & Co');
  await tap(BUTTONS.no);
  await tap(BUTTONS.skip);
  assert.match(lastText(), /&lt;b&gt;Evil&lt;\/b&gt; &amp; Co/);
});

// ---------- Telegram Mini App ----------

test('Mini App sign-in accepts only recent data signed with this bot token', () => {
  const user = { id: 111, first_name: 'Kim' };
  const good = signInitData({ user, start_param: 'ABCD2345' });
  assert.deepEqual(verifyWebAppData(good, TOKEN), { user, startParam: 'ABCD2345' });
  assert.equal(verifyWebAppData(good, '999:another-bot-token-another-bot-token'), null, 'another bot');
  assert.equal(verifyWebAppData(good.replace('Kim', 'Kom'), TOKEN), null, 'changed after signing');
  const old = signInitData({ user, auth_date: Math.floor(Date.now() / 1000) - 2 * 86400 });
  assert.equal(verifyWebAppData(old, TOKEN), null, 'too old');
  assert.equal(verifyWebAppData('', TOKEN), null);
  assert.equal(verifyWebAppData('user=%7B%7D&hash=zz', TOKEN), null);
  assert.equal(verifyWebAppData(signInitData({ user: { first_name: 'No id' } }), TOKEN), null);
});

test('the Mini App links an invitation and saves a reply like the chat does', async () => {
  const { store, bot, kim, sent } = setup({ askMeal: true });
  const invited = createGuest(store.data, { name: 'លោក គីម សុខា', maxPartySize: 3 });
  store.data.admins.push({ chatId: 999, name: 'Couple', username: '', linkedAt: '' });

  const auth = bot.webApp.verify(signInitData({ user: kim, start_param: invited.inviteCode }));
  const view = bot.webApp.open(auth.user, auth.startParam);
  assert.equal(invited.telegramId, kim.id);
  assert.equal(view.guest.name, 'លោក គីម សុខា');
  assert.equal(view.app.askName, false, 'the couple wrote the name');
  assert.equal(view.app.maxParty, 3);
  assert.deepEqual(view.app.mealOptions, ['សាច់មាន់', 'សាច់គោ', 'ត្រី', 'បួស']);
  assert.equal(view.app.summary, null, 'guests do not see the summary');
  assert.equal(bot.webApp.verify(signInitData({ user: kim }, '42:not-this-bot-not-this-bot-not-this-bot')), null);

  assert.equal((await bot.webApp.rsvp(kim, { status: 'maybe' })).error, APP.needStatus);
  assert.equal((await bot.webApp.rsvp(kim, { status: 'attending', partySize: 2, meals: ['សាច់មាន់'] })).error, APP.needMeals);
  assert.equal((await bot.webApp.rsvp(kim, { status: 'attending', meals: ['ត្រី'], phone: 'abc' })).error, APP.badPhone);
  assert.equal(invited.status, 'pending', 'refused replies change nothing');

  const after = await bot.webApp.rsvp(kim, {
    status: 'attending',
    side: 'ខាងកូនកំលោះ',
    partySize: '២', // Khmer numerals are fine
    companions: 'លីណា',
    meals: ['សាច់មាន់', 'ត្រី', 'បួស'],
    phone: '០១២ ៣៤៥ ៦៧៨',
    message: 'សូមអបអរសាទរ!',
  });
  assert.equal(after.app.reply.status, 'attending');
  assert.equal(invited.status, 'attending');
  assert.equal(invited.partySize, 2);
  assert.deepEqual(invited.companions, ['លីណា']);
  assert.deepEqual(invited.meals, ['សាច់មាន់', 'ត្រី']);
  assert.equal(invited.side, 'ខាងកូនកំលោះ');
  assert.equal(invited.phone, '012 345 678');
  assert.equal(invited.message, 'សូមអបអរសាទរ!');
  assert.match(store.data.activity[0].text, /លោក គីម សុខា បានឆ្លើយតប៖ មកចូលរួម \(2 នាក់\)/);
  assert.match(sent(kim.id).at(-1).params.text, /សូមអរគុណ/, 'confirmed in the chat');
  assert.match(sent(999).at(-1).params.text, /ការឆ្លើយតបថ្មី/, 'the couple is told');

  const host = bot.webApp.open({ id: 999, first_name: 'Couple' });
  assert.equal(host.app.summary.attendingPeople, 2);
  assert.deepEqual(host.app.summary.recent, [{ name: 'លោក គីម សុខា', status: 'attending', partySize: 2 }]);

  const changed = await bot.webApp.rsvp(kim, { status: 'declined', message: '' });
  assert.equal(changed.app.reply.status, 'declined');
  assert.equal(invited.partySize, 0);
  assert.match(store.data.activity[0].text, /បានកែប្រែការឆ្លើយតប៖ មិនអាចមក/);
});

test('a new guest replies in the Mini App with their own name', async () => {
  const { store, bot } = setup();
  const user = { id: 333, first_name: 'Dara', last_name: 'Sok' };
  const view = bot.webApp.open(user);
  assert.equal(view.app.askName, true);
  assert.equal(view.app.reply.name, 'Dara Sok', 'prefilled from Telegram');
  assert.equal((await bot.webApp.rsvp(user, { name: ' ', status: 'declined' })).error, APP.needName);
  await bot.webApp.rsvp(user, { name: 'សុខ ដារា', status: 'declined' });
  const [guest] = store.data.guests;
  assert.equal(guest.name, 'សុខ ដារា');
  assert.equal(guest.telegramId, 333);
  assert.equal(guest.source, 'bot');
});

test('an invite-only Mini App asks for the invitation code first', async () => {
  const { store, bot, kim } = setup({ inviteOnly: true });
  const invited = createGuest(store.data, { name: 'ចាន់ ធីតា' });
  let view = bot.webApp.open(kim);
  assert.equal(view.app.needsCode, true);
  assert.equal(view.guest, null);
  assert.equal((await bot.webApp.rsvp(kim, { status: 'declined' })).error, APP.needCode);
  assert.equal(bot.webApp.open(kim, 'ZZZZ9999').app.notice, APP.badCode);
  view = bot.webApp.open(kim, invited.inviteCode.toLowerCase());
  assert.equal(view.app.needsCode, false);
  assert.equal(view.guest.name, 'ចាន់ ធីតា');
  assert.equal(bot.webApp.open({ id: 222, first_name: 'Other' }, invited.inviteCode).app.notice, APP.inviteUsed);
  await bot.webApp.rsvp(kim, { status: 'declined' });
  assert.equal(invited.status, 'declined');
});

test('replies close in the Mini App too', async () => {
  const { bot, kim } = setup({ rsvpDeadline: '2000-01-01' });
  assert.equal(bot.webApp.open(kim).rsvpOpen, false);
  assert.equal((await bot.webApp.rsvp(kim, { name: 'Kim', status: 'declined' })).error, APP.closed);
});

test('on an https address the bot offers the Mini App; locally it does not', async () => {
  const { bot, calls, say, sent } = setup();
  await bot.useWebhook('https://wedding.example/telegram/webhook', 'secret');
  assert.equal(bot.info.appUrl, 'https://wedding.example/app', 'the dashboard shows it');
  const menu = calls.find((c) => c.method === 'setChatMenuButton');
  assert.deepEqual(menu.params.menu_button, { type: 'web_app', text: MENU_APP, web_app: { url: 'https://wedding.example/app' } });
  await say('/start');
  let buttons = sent().at(-1).params.reply_markup.inline_keyboard.flat();
  assert.ok(buttons.some((b) => b.text === BUTTONS.openApp && b.web_app.url === 'https://wedding.example/app'));

  bot.setOrigin('http://localhost:3000');
  assert.equal(bot.info.appUrl, '');
  await say('/start');
  buttons = sent().at(-1).params.reply_markup.inline_keyboard.flat();
  assert.ok(!buttons.some((b) => b.web_app), 'Telegram opens Mini Apps over https only');
});

test('the couple gets a dashboard button after linking, when the Mini App is available', async () => {
  const { store, bot, say, sent } = setup();
  bot.setOrigin('https://wedding.example');
  const admin = { id: 500, first_name: 'Alex' };
  await say(`/admin ${store.data.adminLinkCode}`, admin);
  const linked = sent(500).at(-1).params;
  assert.match(linked.text, /គ្រប់គ្រងអ្វីៗទាំងអស់ក្នុង Telegram/);
  assert.deepEqual(linked.reply_markup.inline_keyboard, [[{ text: BUTTONS.dashboard, web_app: { url: 'https://wedding.example/app/dashboard' } }]]);
  await say('/stats', admin);
  assert.equal(sent(500).at(-1).params.reply_markup.inline_keyboard[0][0].web_app.url, 'https://wedding.example/app/dashboard');
  assert.equal(bot.webApp.isAdmin(500), true);
  assert.equal(bot.webApp.isAdmin(111), false);
});
