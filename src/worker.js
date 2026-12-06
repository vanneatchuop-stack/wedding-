/**
 * Cloudflare Workers entry point.
 *  - The dashboard files in ./public are served by Workers Static Assets.
 *  - /i and /i/CODE are the guests' web invitation (invite.html with this wedding's link preview).
 *  - /app is the Telegram Mini App (miniapp.html), and /app/dashboard the couple's dashboard inside it;
 *    Telegram Web may show both in a frame.
 *  - /api/* and the Telegram webhook go to a single Durable Object, which owns all wedding data
 *    (so every RSVP and dashboard edit is applied in order, with nothing lost).
 * Secrets: BOT_TOKEN and ADMIN_PASSWORD (set them with `npm run deploy` or `wrangler secret put`).
 */
import { DurableObject } from 'cloudflare:workers';
import { Buffer } from 'node:buffer';
import crypto from 'node:crypto';
import { createApp, MAX_BODY_BYTES, MINIAPP_HEADERS, SECURITY_HEADERS } from './app.js';
import { createBot } from './bot.js';
import { DurableStore } from './do-store.js';
import { INVITE_PATH, renderInvitePage } from './invite-page.js';
import { TelegramApi } from './telegram.js';

const WEBHOOK_PATH = '/telegram/webhook';
const APP_PATH = /^\/app\/?$/;
const APP_DASHBOARD_PATH = /^\/app\/dashboard\/?$/;

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/** Telegram sends this secret with every update, proving the request really comes from Telegram. */
const webhookSecret = (token) => crypto.createHash('sha256').update(`telegram-webhook:${token.trim()}`).digest('hex');

const wedding = (env) => env.WEDDING.get(env.WEDDING.idFromName('wedding'));

/** The invitation page, with the couple's names (and the guest's) in its title and link preview. */
async function invitePage(request, env, code) {
  const [page, info] = await Promise.all([
    env.ASSETS.fetch(new Request(new URL('/invite', request.url))), // Static Assets serves invite.html at /invite
    wedding(env)
      .fetch(new Request(new URL(`/api/invite${code ? `/${code}` : ''}`, request.url)))
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null),
  ]);
  if (!page.ok) return page;
  const html = await page.text();
  return new Response(request.method === 'HEAD' ? null : info ? renderInvitePage(html, info) : html, {
    headers: { ...SECURITY_HEADERS, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' },
  });
}

/** A Mini App page (the invitation, or the couple's dashboard), with headers that let Telegram Web frame it. */
async function miniAppPage(request, env, asset) {
  const page = await env.ASSETS.fetch(new Request(new URL(asset, request.url))); // miniapp.html or index.html
  if (!page.ok) return page;
  return new Response(request.method === 'HEAD' ? null : page.body, {
    headers: { ...MINIAPP_HEADERS, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' },
  });
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const isRead = request.method === 'GET' || request.method === 'HEAD';
    const invite = isRead && INVITE_PATH.exec(pathname);
    if (invite) return invitePage(request, env, invite[1] || '');
    if (isRead && APP_PATH.test(pathname)) return miniAppPage(request, env, '/miniapp');
    if (isRead && APP_DASHBOARD_PATH.test(pathname)) return miniAppPage(request, env, '/');
    const isWebhook = pathname === WEBHOOK_PATH;
    if (!isWebhook && !pathname.startsWith('/api/')) return env.ASSETS.fetch(request);

    // Reject bad requests here, before they reach the Durable Object.
    if (Number(request.headers.get('content-length') || 0) > MAX_BODY_BYTES) {
      return Response.json({ error: 'សំណើធំពេក' }, { status: 413 });
    }
    if (
      isWebhook &&
      (request.method !== 'POST' ||
        !env.BOT_TOKEN ||
        !safeEqual(request.headers.get('x-telegram-bot-api-secret-token') || '', webhookSecret(env.BOT_TOKEN)))
    ) {
      return new Response('Forbidden', { status: 403 });
    }
    return wedding(env).fetch(request);
  },
};

export class WeddingPlanner extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.store = new DurableStore(ctx.storage);
    this.updates = Promise.resolve();
    this.botReady = false;
    this.lastBotAttempt = 0;

    const token = (env.BOT_TOKEN || '').trim();
    this.webhookSecret = token ? webhookSecret(token) : '';
    try {
      this.bot = token
        ? createBot({ api: new TelegramApi(token), store: this.store, onQueue: () => this.scheduleSending() })
        : null;
    } catch (err) {
      this.bot = { info: { status: 'error', username: null, error: err.message } };
    }
    this.app = env.ADMIN_PASSWORD
      ? createApp({ store: this.store, bot: this.bot, password: env.ADMIN_PASSWORD })
      : null;

    ctx.blockConcurrencyWhile(() => this.store.load());
  }

  async fetch(request) {
    const url = new URL(request.url);
    // Always read the body first: a forwarded request must be consumed before we answer.
    const body = ['GET', 'HEAD'].includes(request.method) ? null : await request.text();
    this.bot?.setOrigin?.(url.origin); // where the Mini App lives, for the bot's "open" buttons
    if (url.pathname === WEBHOOK_PATH) return this.telegramUpdate(request, body);
    if (!this.app) {
      return Response.json(
        { error: 'មិនទាន់កំណត់ ADMIN_PASSWORD។ សូមដំណើរការ "npm run deploy" ឬ "npx wrangler secret put ADMIN_PASSWORD"។' },
        { status: 500 },
      );
    }

    await this.ensureBot(url.origin);

    const headers = Object.fromEntries(request.headers);
    headers['x-forwarded-proto'] = url.protocol === 'https:' ? 'https' : 'http'; // marks cookies Secure
    const result = await this.app.handle({
      method: request.method,
      path: url.pathname,
      headers,
      body,
      ip: request.headers.get('cf-connecting-ip') || 'unknown',
    });
    await this.store.flush();
    return new Response(result.body, { status: result.status, headers: result.headers });
  }

  /** Connect to Telegram once per start-up and make sure updates are delivered to this Worker. */
  async ensureBot(origin) {
    if (!this.bot?.connect || this.botReady) return;
    if (Date.now() - this.lastBotAttempt < 30_000) return;
    this.lastBotAttempt = Date.now();
    if (!(await this.bot.connect())) return;
    if (!origin.startsWith('https://')) {
      Object.assign(this.bot.info, {
        status: 'error',
        error: 'Telegram ផ្ញើសារទៅតែអាសយដ្ឋាន https ប៉ុណ្ណោះ។ សូមដំណើរការ "npm run deploy" ដើម្បីដាក់ឱ្យប្រើប្រាស់។',
      });
      return;
    }
    try {
      await this.bot.useWebhook(`${origin}${WEBHOOK_PATH}`, this.webhookSecret);
      this.botReady = true;
    } catch (err) {
      Object.assign(this.bot.info, {
        status: 'error',
        error: `មិនអាចភ្ជាប់ webhook របស់ Telegram បានទេ៖ ${err.description || err.message}`,
      });
    }
  }

  async telegramUpdate(request, body) {
    if (!this.bot?.handleUpdate) return new Response('Bot not configured', { status: 503 });
    if (!safeEqual(request.headers.get('x-telegram-bot-api-secret-token') || '', this.webhookSecret)) {
      return new Response('Forbidden', { status: 403 });
    }
    let update;
    try {
      update = JSON.parse(body || '');
    } catch {
      return new Response('Bad request', { status: 400 });
    }
    // Handle updates strictly one after another, in the order Telegram sent them.
    this.updates = this.updates
      .then(() => this.bot.handleUpdate(update))
      .catch((err) => console.error('Failed to handle a Telegram update:', err));
    await this.updates;
    await this.store.flush();
    return new Response('ok'); // always 200, so Telegram doesn't re-send a failing update forever
  }

  scheduleSending() {
    this.ctx.storage.setAlarm(Date.now() + 100).catch((err) => console.error('Could not schedule sending:', err));
  }

  /** Broadcasts are sent in small batches from alarms, so long lists never hit request time limits. */
  async alarm() {
    if (!this.bot?.sendQueued) return;
    const more = await this.bot.sendQueued(25);
    await this.store.flush();
    if (more) await this.ctx.storage.setAlarm(Date.now() + 500);
  }
}
