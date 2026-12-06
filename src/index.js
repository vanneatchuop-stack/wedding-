import path from 'node:path';
import crypto from 'node:crypto';
import { config } from './config.js';
import { ROOT } from './env.js';
import { Store } from './store.js';
import { TelegramApi } from './telegram.js';
import { createBot } from './bot.js';
import { createServer } from './server.js';

const store = new Store(config.dataFile).load();

let password = config.adminPassword;
if (!password) {
  password = crypto.randomBytes(9).toString('base64url');
  console.warn(`\n⚠️  មិនទាន់កំណត់ ADMIN_PASSWORD។ ពាក្យសម្ងាត់បណ្តោះអាសន្នសម្រាប់លើកនេះ៖ ${password}`);
  console.warn('   សូមកំណត់ ADMIN_PASSWORD ក្នុង .env ដើម្បីជ្រើសពាក្យសម្ងាត់ផ្ទាល់ខ្លួន។\n');
}

let bot = null;
if (config.botToken) {
  bot = createBot({ api: new TelegramApi(config.botToken), store, envAdminIds: config.adminTelegramIds });
} else {
  console.warn('⚠️  មិនទាន់កំណត់ BOT_TOKEN៖ ផ្ទាំងគ្រប់គ្រងដំណើរការ ប៉ុន្តែបូត Telegram បិទ។ សូមយក token ពី @BotFather។');
}

const server = createServer({
  store,
  bot,
  password,
  publicDir: path.join(ROOT, 'public'),
  secureCookies: config.secureCookies,
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') console.error(`Port ${config.port} កំពុងប្រើដោយកម្មវិធីផ្សេង។ សូមបិទកម្មវិធីនោះ ឬកំណត់ PORT ក្នុង .env។`);
  else console.error(err);
  process.exit(1);
});

server.listen(config.port, config.host, () => {
  const shownHost = ['0.0.0.0', '::'].includes(config.host) ? 'localhost' : config.host;
  console.log(`💍 ផ្ទាំងគ្រប់គ្រង៖ http://${shownHost}:${config.port}`);
  bot?.start();
});

function shutdown() {
  console.log('\nកំពុងរក្សាទុក និងបិទ…');
  bot?.stop();
  try {
    store.saveNow();
  } catch (err) {
    console.error('Could not save data:', err);
  }
  server.close();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('unhandledRejection', (err) => console.error('Unexpected error:', err));
