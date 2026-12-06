import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { Store } from '../src/store.js';
import { createBot } from '../src/bot.js';
import { createGuest } from '../src/model.js';
import { createServer } from '../src/server.js';
import { ROOT } from '../src/env.js';
import { verifyWebAppData } from '../src/webapp.js';
import { TOKEN, signInitData } from './helpers.js';

const silent = { log() {}, warn() {}, error() {} };
const store = new Store(null).load();
let server;
let base;

before(async () => {
  const api = {
    call: async (method) => (method === 'sendMessage' ? { message_id: 1 } : true),
    checkWebAppData: (initData) => verifyWebAppData(initData, TOKEN),
  };
  const bot = createBot({ api, store, logger: silent });
  server = createServer({ store, bot, password: 'pw', publicDir: path.join(ROOT, 'public'), logger: silent });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

const post = (url, body) =>
  fetch(base + url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('the Mini App page may be framed by Telegram Web only', async () => {
  const res = await fetch(`${base}/app`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-security-policy'), /frame-ancestors https:\/\/web\.telegram\.org;/);
  assert.match(res.headers.get('content-security-policy'), /script-src 'self';/);
  assert.equal(res.headers.get('x-frame-options'), null);
  const html = await res.text();
  assert.ok(html.indexOf('/miniapp.js') < html.indexOf('/invite.js'), 'miniapp.js sets up invite.js');
  for (const file of ['/miniapp.js', '/miniapp.css']) assert.equal((await fetch(base + file)).status, 200, file);
  const head = await fetch(`${base}/app`, { method: 'HEAD' });
  assert.equal(head.status, 200, 'HEAD works too (link checkers use it)');
  assert.match(head.headers.get('content-security-policy'), /web\.telegram\.org/);
  assert.equal((await fetch(`${base}/i`, { method: 'HEAD' })).status, 200);
  assert.equal((await fetch(`${base}/`)).headers.get('x-frame-options'), 'DENY', 'the dashboard still cannot be framed');
});

test('guests open the Mini App and reply over HTTP, signed in by Telegram', async () => {
  const guest = createGuest(store.data, { name: 'សុខ ចិន្តា' });
  const initData = signInitData({ user: { id: 42, first_name: 'Chenda' }, start_param: guest.inviteCode });

  const forged = await post('/api/app', { initData: initData.replace(/hash=[0-9a-f]+/, `hash=${'0'.repeat(64)}`) });
  assert.equal(forged.status, 401);
  assert.match((await forged.json()).error, /Telegram/);
  assert.equal((await post('/api/app', {})).status, 401);

  const opened = await (await post('/api/app', { initData })).json();
  assert.equal(opened.guest.name, 'សុខ ចិន្តា');
  assert.equal(opened.app.reply.status, 'pending');
  assert.equal(opened.app.summary, null);
  assert.equal('phone' in opened.guest, false, 'the invitation part shows no private details');

  const bad = await post('/api/app/rsvp', { initData, status: '' });
  assert.equal(bad.status, 400);
  assert.match((await bad.json()).error, /ជ្រើសរើស/);

  const ok = await post('/api/app/rsvp', { initData, status: 'attending', partySize: 2, side: 'ខាងកូនក្រមុំ' });
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).app.reply.partySize, 2);
  assert.equal(guest.status, 'attending');
  assert.equal(guest.side, 'ខាងកូនក្រមុំ');
});

test('the couple opens the dashboard in the Mini App, signed in by Telegram', async () => {
  const page = await fetch(`${base}/app/dashboard`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-security-policy'), /frame-ancestors https:\/\/web\.telegram\.org;/);
  assert.match(await page.text(), /ផ្ទាំងគ្រប់គ្រងអាពាហ៍ពិពាហ៍/, 'the dashboard page');

  store.data.admins.push({ chatId: 777, name: 'Dara', username: '', linkedAt: '' });
  const couple = signInitData({ user: { id: 777, first_name: 'Dara' } });
  const guest = signInitData({ user: { id: 42, first_name: 'Chenda' } });

  const refused = await post('/api/app/session', { initData: guest });
  assert.equal(refused.status, 403, 'guests cannot open the dashboard');
  assert.match((await refused.json()).error, /\/admin/);
  assert.equal((await post('/api/app/session', { initData: couple.replace(/hash=[0-9a-f]+/, `hash=${'1'.repeat(64)}`) })).status, 401);

  const res = await post('/api/app/session', { initData: couple });
  assert.equal(res.status, 200);
  const { token } = await res.json();
  assert.match(token, /^[0-9a-f]{64}$/);
  const asCouple = (url, init = {}) => fetch(base + url, { ...init, headers: { ...init.headers, authorization: `Bearer ${token}` } });
  assert.equal((await asCouple('/api/state')).status, 200, 'the token works without a cookie');
  assert.equal((await fetch(`${base}/api/state`)).status, 401);

  // Removing the account in Settings ends its access at once.
  store.data.admins = store.data.admins.filter((a) => a.chatId !== 777);
  assert.equal((await asCouple('/api/state')).status, 401);
});

test('inside Telegram, a password sign-in can keep its session in the page', async () => {
  const res = await post('/api/login', { password: 'pw', token: true });
  assert.equal(res.status, 200);
  const { token } = await res.json();
  const headers = { authorization: `Bearer ${token}` };
  assert.equal((await fetch(`${base}/api/state`, { headers })).status, 200);
  const plain = await (await post('/api/login', { password: 'pw' })).json();
  assert.equal(plain.token, undefined, 'browsers keep it in the cookie only');
  await fetch(`${base}/api/logout`, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: '{}' });
  assert.equal((await fetch(`${base}/api/state`, { headers })).status, 401, 'signing out ends it');
});
