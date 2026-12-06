/** Local web server (Node.js): serves the dashboard, the guests' invitation pages, and passes /api requests to the app. */
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createApp, MAX_BODY_BYTES, MINIAPP_HEADERS, SECURITY_HEADERS } from './app.js';
import { INVITE_PATH, renderInvitePage } from './invite-page.js';
import { inviteInfo } from './model.js';

const HTML = 'text/html; charset=utf-8';
const JS = 'text/javascript; charset=utf-8';
const CSS = 'text/css; charset=utf-8';
const TEXT = 'text/plain; charset=utf-8';
const STATIC_FILES = {
  '/': ['index.html', HTML],
  '/index.html': ['index.html', HTML],
  '/app.js': ['app.js', JS],
  '/app.css': ['app.css', CSS],
  '/qr.js': ['qr.js', JS],
  '/invite.js': ['invite.js', JS],
  '/invite.css': ['invite.css', CSS],
  '/miniapp.js': ['miniapp.js', JS],
  '/miniapp.css': ['miniapp.css', CSS],
  '/favicon.svg': ['favicon.svg', 'image/svg+xml'],
  '/fonts/fonts.css': ['fonts/fonts.css', CSS],
  '/fonts/kantumruy-pro-khmer.woff2': ['fonts/kantumruy-pro-khmer.woff2', 'font/woff2'],
  '/fonts/kantumruy-pro-latin.woff2': ['fonts/kantumruy-pro-latin.woff2', 'font/woff2'],
  '/fonts/moul-khmer.woff2': ['fonts/moul-khmer.woff2', 'font/woff2'],
  '/fonts/moul-latin.woff2': ['fonts/moul-latin.woff2', 'font/woff2'],
  '/fonts/OFL-KantumruyPro.txt': ['fonts/OFL-KantumruyPro.txt', TEXT],
  '/fonts/OFL-Moul.txt': ['fonts/OFL-Moul.txt', TEXT],
};

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export function createServer({ store, bot = null, password, publicDir, secureCookies = false, logger = console }) {
  const app = createApp({ store, bot, password, secureCookies, logger });

  async function handle(req, res) {
    const url = new URL(req.url, 'http://localhost');
    const isRead = req.method === 'GET' || req.method === 'HEAD'; // Node sends no body for HEAD
    if (isRead && STATIC_FILES[url.pathname]) {
      const [file, type] = STATIC_FILES[url.pathname];
      const body = await fs.readFile(path.join(publicDir, file));
      res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': type, 'Cache-Control': 'no-cache' });
      return res.end(body);
    }
    const miniApp = isRead && /^\/app(\/dashboard)?\/?$/.exec(url.pathname);
    if (miniApp) {
      // The Telegram Mini App and the dashboard inside it. (Telegram opens Mini Apps over https only.)
      const body = await fs.readFile(path.join(publicDir, miniApp[1] ? 'index.html' : 'miniapp.html'));
      res.writeHead(200, { ...MINIAPP_HEADERS, 'Content-Type': HTML, 'Cache-Control': 'no-cache' });
      return res.end(body);
    }
    const invite = isRead && INVITE_PATH.exec(url.pathname);
    if (invite) {
      const html = await fs.readFile(path.join(publicDir, 'invite.html'), 'utf8');
      const info = inviteInfo(store.data, invite[1] || '', bot?.info?.username);
      res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': HTML, 'Cache-Control': 'no-cache' });
      return res.end(renderInvitePage(html, info));
    }
    const hasBody = !['GET', 'HEAD'].includes(req.method);
    const body = hasBody ? await readBody(req) : null;
    if (hasBody && body === null) {
      res.writeHead(413, { ...SECURITY_HEADERS, 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: 'សំណើធំពេក' }));
    }
    const result = await app.handle({
      method: req.method,
      path: url.pathname,
      headers: req.headers,
      body,
      ip: req.socket.remoteAddress || 'unknown',
    });
    res.writeHead(result.status, result.headers);
    res.end(result.body);
  }

  return http.createServer((req, res) => {
    handle(req, res).catch((err) => {
      logger.error('Request failed:', err);
      if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'មានបញ្ហាអ្វីមួយ។ សូមព្យាយាមម្តងទៀត។' }));
    });
  });
}
