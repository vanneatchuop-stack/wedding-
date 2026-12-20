import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { Store } from '../src/store.js';
import { createServer } from '../src/server.js';
import { ROOT } from '../src/env.js';

const silent = { log() {}, warn() {}, error() {} };
let server;
let base;
let cookie = '';
const store = new Store(null).load();

const call = (method, url, body, { auth = true, type = 'application/json' } = {}) =>
  fetch(base + url, {
    method,
    headers: { ...(body !== undefined ? { 'content-type': type } : {}), ...(auth && cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });

before(async () => {
  server = createServer({ store, password: 'correct horse', publicDir: path.join(ROOT, 'public'), logger: silent });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

test('serves the dashboard page with security headers', async () => {
  const res = await fetch(`${base}/`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-security-policy'), /script-src 'self'/);
  assert.match(await res.text(), /ផ្ទាំងគ្រប់គ្រងអាពាហ៍ពិពាហ៍/);
  for (const file of ['/app.js', '/qr.js', '/invite.js', '/invite.css', '/fonts/fonts.css', '/fonts/moul-khmer.woff2']) {
    assert.equal((await fetch(base + file)).status, 200, file);
  }
  assert.equal((await fetch(`${base}/package.json`)).status, 404);
  assert.equal((await fetch(`${base}/.env`)).status, 404);
});

test('the API requires signing in', async () => {
  assert.equal((await call('GET', '/api/state', undefined, { auth: false })).status, 401);
  const wrong = await call('POST', '/api/login', { password: 'nope' }, { auth: false });
  assert.equal(wrong.status, 401);
  assert.equal((await wrong.json()).error, 'ពាក្យសម្ងាត់មិនត្រឹមត្រូវ');
  const res = await call('POST', '/api/login', { password: 'correct horse' }, { auth: false });
  assert.equal(res.status, 200);
  const setCookie = res.headers.get('set-cookie');
  assert.match(setCookie, /HttpOnly; SameSite=Strict/);
  cookie = setCookie.split(';')[0];
  const state = await (await call('GET', '/api/state')).json();
  assert.ok(Array.isArray(state.tasks) && state.tasks.length > 10, 'starter checklist is included');
  assert.equal(state.bot.status, 'disabled');
});

test('guests can be added, updated and exported safely', async () => {
  const created = await call('POST', '/api/guests', { name: '=HYPERLINK("http://x")', side: 'Bride', maxPartySize: '3' });
  assert.equal(created.status, 201);
  const guest = await created.json();
  assert.equal(guest.status, 'pending');
  assert.equal(guest.maxPartySize, 3);
  assert.match(guest.inviteCode, /^[A-Z2-9]{8}$/);

  const updated = await (await call('PUT', `/api/guests/${guest.id}`, { status: 'attending', partySize: '2', meals: 'Chicken, Chicken', companions: 'Lina\n' })).json();
  assert.equal(updated.partySize, 2);
  assert.deepEqual(updated.meals, ['Chicken', 'Chicken'], 'repeated meals are kept');
  assert.deepEqual(updated.companions, ['Lina']);
  assert.ok(updated.respondedAt);

  const csv = Buffer.from(await (await call('GET', '/api/guests.csv')).arrayBuffer()).toString('utf8'); // keeps the BOM
  assert.match(csv, /"'=HYPERLINK\(""http:\/\/x""\)"/, 'formula is neutralized');
  assert.match(csv, /^\uFEFFឈ្មោះ,ស្ថានភាព,/, 'Khmer headers, with a BOM so Excel reads Khmer');
  assert.ok(csv.includes(`${base}/i/${guest.inviteCode}`), 'each guest has their web invitation link');

  const stats = (await (await call('GET', '/api/state')).json()).stats;
  assert.equal(stats.attendingPeople, 2);
  assert.deepEqual(stats.meals, [{ label: 'Chicken', value: 2 }]);
});

test('bulk add skips names already on the list', async () => {
  const res = await (await call('POST', '/api/guests/bulk', { text: 'Sam Lee, +1 555 0100\nMaria Lopez\nsam lee\n', group: 'Friends' })).json();
  assert.deepEqual(res, { added: 2, skipped: 1 });
  const sam = store.data.guests.find((g) => g.name === 'Sam Lee');
  assert.equal(sam.phone, '+1 555 0100');
  assert.equal(sam.group, 'Friends');
});

test('input is validated', async () => {
  assert.equal((await call('PUT', '/api/settings', { mapUrl: 'javascript:alert(1)' })).status, 400);
  assert.equal((await call('PUT', '/api/settings', { weddingDate: '2026-02-30' })).status, 400);
  assert.equal((await call('POST', '/api/guests', { name: '   ' })).status, 400);
  assert.equal((await call('POST', '/api/guests', 'name=x', { type: 'application/x-www-form-urlencoded' })).status, 415);
  const ok = await call('PUT', '/api/settings', { coupleNames: 'Alex & Jamie', weddingDate: '2027-06-12', mealOptions: 'Fish\nFish\nVegan', latitude: '11.55' });
  const settings = await ok.json();
  assert.deepEqual(settings.mealOptions, ['Fish', 'Vegan']);
  assert.equal(settings.latitude, 11.55);
});

test('planning lists support create, update and delete', async () => {
  const task = await (await call('POST', '/api/tasks', { title: 'Taste the cake', timeframe: 'Final month', due: '2027-05-01' })).json();
  assert.equal(task.done, false);
  const done = await (await call('PUT', `/api/tasks/${task.id}`, { done: true })).json();
  assert.equal(done.done, true);
  assert.equal(done.title, 'Taste the cake', 'partial update keeps other fields');
  assert.equal((await call('DELETE', `/api/tasks/${task.id}`)).status, 200);

  await call('POST', '/api/schedule', { time: '05:30', title: 'រៀបចំកូនក្រមុំ' });
  assert.equal(store.data.schedule[0].title, 'រៀបចំកូនក្រមុំ', 'schedule stays sorted by time');

  const item = await (await call('POST', '/api/budget', { category: 'Cake', estimated: '450.5' })).json();
  assert.equal(item.estimated, 450.5);
});

test('the web invitation is public and personal', async () => {
  await call('PUT', '/api/settings', { coupleNames: 'ដារ៉ា & សុភា', weddingDate: '2027-04-25', venueName: 'សាលមង្គលការ' });
  const guest = await (await call('POST', '/api/guests', { name: 'លោក ហេង <សុវណ្ណារ៉ា>' })).json();

  const everyone = await call('GET', '/api/invite', undefined, { auth: false });
  assert.equal(everyone.status, 200);
  const info = await everyone.json();
  assert.equal(info.coupleNames, 'ដារ៉ា & សុភា');
  assert.equal(info.guest, null);
  assert.ok(Array.isArray(info.schedule) && info.schedule.length > 0);
  assert.equal('guests' in info || 'phone' in info, false, 'nothing private is shared');

  const mine = await (await call('GET', `/api/invite/${guest.inviteCode.toLowerCase()}`, undefined, { auth: false })).json();
  assert.deepEqual(mine.guest, { name: 'លោក ហេង <សុវណ្ណារ៉ា>', status: 'pending', partySize: null });
  assert.equal((await (await call('GET', '/api/invite/NOTACODE', undefined, { auth: false })).json()).guest, null);

  const page = await fetch(`${base}/i/${guest.inviteCode}`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-security-policy'), /script-src 'self'/);
  const html = await page.text();
  assert.match(html, /<title>សិរីមង្គលអាពាហ៍ពិពាហ៍ ដារ៉ា &amp; សុភា<\/title>/);
  assert.match(html, /og:description" content="សូមគោរពអញ្ជើញ លោក ហេង &lt;សុវណ្ណារ៉ា&gt; · ថ្ងៃអាទិត្យ ទី២៥ ខែមេសា ឆ្នាំ២០២៧ · សាលមង្គលការ"/);
  assert.match(html, /<script src="\/invite.js" defer><\/script>/);
  assert.equal((await fetch(`${base}/i`)).status, 200);
  assert.equal((await fetch(`${base}/i/a/b`)).status, 404);
});

test('messaging needs the bot to be online', async () => {
  assert.equal((await call('POST', '/api/broadcast', { audience: 'all', text: 'Hello' })).status, 503);
});

test('signing out ends the session', async () => {
  assert.equal((await call('POST', '/api/logout', {})).status, 200);
  assert.equal((await call('GET', '/api/state')).status, 401);
});

test('photos, gift QR codes and music are uploaded, served on the invitation, and removed', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const dataUrl = (type, bytes) => `data:${type};base64,${bytes.toString('base64')}`;
  const login = await call('POST', '/api/login', { password: 'correct horse' }, { auth: false });
  cookie = login.headers.get('set-cookie').split(';')[0];
  const cover = await call('POST', '/api/media/cover', { dataUrl: dataUrl('image/png', png) });
  assert.equal(cover.status, 200);
  const media = await cover.json();
  assert.match(media.cover.id, /^[0-9a-f]{24}$/);
  await call('POST', '/api/media/gallery', { dataUrl: dataUrl('image/png', png) });
  await call('POST', '/api/media/giftKhr', { dataUrl: dataUrl('image/png', png) });
  assert.equal((await call('POST', '/api/media/music', { dataUrl: dataUrl('image/png', png) })).status, 400, 'music must be audio');
  assert.equal((await call('POST', '/api/media/cover', { dataUrl: 'data:text/html;base64,PGI+' })).status, 400);
  assert.equal((await call('POST', '/api/media/unknown', { dataUrl: dataUrl('image/png', png) })).status, 404);
  assert.equal((await call('POST', '/api/media/cover', { dataUrl: dataUrl('image/png', png) }, { auth: false })).status, 401);

  await call('PUT', '/api/settings', { lunarDate: 'ថ្ងៃសៅរ៍ ១១កើត ខែផល្គុន', dressColors: ['#8B1E3F', '#c9a45c'] });
  assert.equal((await call('PUT', '/api/settings', { dressColors: ['red'] })).status, 400);
  const info = await (await fetch(`${base}/api/invite`)).json();
  assert.equal(info.photos.cover, `/media/${media.cover.id}`);
  assert.equal(info.photos.gallery.length, 1);
  assert.match(info.gift.khr, /^\/media\//);
  assert.equal(info.gift.usd, '');
  assert.equal(info.lunarDate, 'ថ្ងៃសៅរ៍ ១១កើត ខែផល្គុន');
  assert.deepEqual(info.dressColors, ['#8b1e3f', '#c9a45c']);

  const served = await fetch(base + info.photos.cover);
  assert.equal(served.status, 200);
  assert.equal(served.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await served.arrayBuffer()), png);
  assert.equal((await fetch(`${base}/media/0123456789abcdef01234567`)).status, 404);

  assert.equal((await call('DELETE', `/api/media/cover/${media.cover.id}`)).status, 200);
  assert.equal((await fetch(base + info.photos.cover)).status, 404, 'removed files are no longer served');
});
