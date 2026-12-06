import path from 'node:path';
import { ROOT, loadEnv } from './env.js';

loadEnv();

export const config = {
  botToken: (process.env.BOT_TOKEN || '').trim(),
  adminPassword: process.env.ADMIN_PASSWORD || '',
  port: Number(process.env.PORT) || 3000,
  host: process.env.HOST || '127.0.0.1',
  dataFile: path.resolve(ROOT, process.env.DATA_FILE || 'data/db.json'),
  adminTelegramIds: (process.env.ADMIN_TELEGRAM_IDS || '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean),
  secureCookies: process.env.SECURE_COOKIES === 'true',
};
