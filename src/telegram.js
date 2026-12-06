import { sleep } from './util.js';
import { verifyWebAppData } from './webapp.js';

export class TelegramError extends Error {
  constructor(method, code, description) {
    super(`Telegram ${method} failed${code ? ` (${code})` : ''}: ${description}`);
    this.name = 'TelegramError';
    this.method = method;
    this.code = code;
    this.description = description;
  }
}

/** Minimal Telegram Bot API client. The token is kept private and never appears in errors or logs. */
export class TelegramApi {
  #base;
  #token;

  constructor(token) {
    if (!/^\d+:[\w-]{30,}$/.test(token)) {
      throw new Error('BOT_TOKEN does not look like a Telegram bot token (expected 123456789:ABC…).');
    }
    this.#token = token;
    this.#base = `https://api.telegram.org/bot${token}/`;
  }

  /** Who opened the Mini App: Telegram's signed init data, checked with the token (see webapp.js). */
  checkWebAppData(initData) {
    return verifyWebAppData(initData, this.#token);
  }

  async call(method, params = {}, { timeout = 15_000 } = {}) {
    for (let attempt = 0; ; attempt += 1) {
      let body;
      try {
        const res = await fetch(this.#base + method, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(params),
          signal: AbortSignal.timeout(timeout),
        });
        body = await res.json();
      } catch (err) {
        const reason = err.name === 'TimeoutError' ? 'request timed out' : err.cause?.code || err.message;
        if (attempt < 1 && method !== 'getUpdates') {
          await sleep(1000);
          continue;
        }
        throw new TelegramError(method, 0, reason);
      }
      if (body.ok) return body.result;
      if (body.error_code === 429 && attempt < 3) {
        await sleep(((body.parameters?.retry_after ?? 1) + 0.5) * 1000);
        continue;
      }
      throw new TelegramError(method, body.error_code, body.description || 'unknown error');
    }
  }
}

/** Long-polls getUpdates and hands each update to onUpdate, one at a time. */
export function startPolling(api, onUpdate, { logger = console, onFatal } = {}) {
  let running = true;
  let offset = 0;

  (async () => {
    let failures = 0;
    while (running) {
      let updates;
      try {
        updates = await api.call(
          'getUpdates',
          { offset, timeout: 25, allowed_updates: ['message', 'callback_query'] },
          { timeout: 35_000 },
        );
        failures = 0;
      } catch (err) {
        if (!running) break;
        if (err.code === 401 || err.code === 404) {
          logger.error('[bot] Telegram មិនទទួលស្គាល់ BOT_TOKEN ទេ។ បានឈប់ទទួលសារ។');
          onFatal?.(err);
          break;
        }
        if (err.code === 409 && /webhook/i.test(err.description || '')) {
          // The Cloudflare deployment took the bot back. Don't fight over it.
          logger.error('[bot] បូតកំពុងភ្ជាប់ជាមួយ webhook (Cloudflare?)។ កុំព្យូទ័រនេះឈប់ទទួលសារ។');
          onFatal?.(err);
          break;
        }
        if (err.code === 409) {
          logger.warn('[bot] មានកម្មវិធីបូតនេះមួយទៀតកំពុងដំណើរការ។ សូមដំណើរការតែមួយប៉ុណ្ណោះ។');
        } else {
          logger.warn(`[bot] ${err.message}`);
        }
        failures += 1;
        await sleep(Math.min(30_000, 1000 * 2 ** Math.min(failures, 5)));
        continue;
      }
      for (const update of updates) {
        offset = update.update_id + 1;
        try {
          await onUpdate(update);
        } catch (err) {
          logger.error('[bot] Failed to handle an update:', err);
        }
      }
    }
  })();

  return {
    stop() {
      running = false;
    },
  };
}
