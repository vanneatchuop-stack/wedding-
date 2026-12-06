/**
 * One-command Cloudflare deploy:
 *   1. uploads the Worker and dashboard (wrangler deploy)
 *   2. stores BOT_TOKEN and ADMIN_PASSWORD from .env as Cloudflare secrets
 *   3. opens the deployed app until the new version has connected the Telegram webhook and the
 *      Mini App button (the old version can answer for a few seconds after an upload), then checks them
 * Run it with:  npm run deploy   (the first time, wrangler may ask you to log in to Cloudflare)
 */
import { spawnSync } from 'node:child_process';
import { loadEnv } from '../src/env.js';

loadEnv();
const BOT_TOKEN = (process.env.BOT_TOKEN || '').trim();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
if (!BOT_TOKEN || !ADMIN_PASSWORD) {
  console.error('សូមកំណត់ BOT_TOKEN និង ADMIN_PASSWORD ក្នុង .env ជាមុនសិន (មើល .env.example)។');
  process.exit(1);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function wrangler(args, input) {
  const result = spawnSync('npx', ['wrangler', ...args], {
    input,
    encoding: 'utf8',
    stdio: [input === undefined ? 'inherit' : 'pipe', 'pipe', 'inherit'],
  });
  process.stdout.write(result.stdout || '');
  if (result.status !== 0) {
    console.error(`\n✗ "wrangler ${args.join(' ')}" បរាជ័យ។`);
    process.exit(result.status ?? 1);
  }
  return result.stdout || '';
}

console.log('\n1/3  កំពុងបង្ហោះ Worker និងផ្ទាំងគ្រប់គ្រង…\n');
const output = wrangler(['deploy']);
const url = (output.match(/https:\/\/[\w.-]+\.workers\.dev/) || [])[0];

console.log('\n2/3  កំពុងរក្សាទុក BOT_TOKEN និង ADMIN_PASSWORD ជា Cloudflare secrets…\n');
wrangler(['secret', 'bulk'], JSON.stringify({ BOT_TOKEN, ADMIN_PASSWORD }));

console.log('\n3/3  កំពុងភ្ជាប់ Telegram…');
if (!url) {
  console.log('រកមិនឃើញអាសយដ្ឋាន workers.dev ទេ។ សូមបើកអាសយដ្ឋាន Worker របស់អ្នកម្តងក្នុង browser ដើម្បីភ្ជាប់ Telegram។');
  process.exit(0);
}

const expected = `${url}/telegram/webhook`;
const appUrl = `${url}/app`;
const telegram = async (method) => (await (await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`)).json()).result;
let connected = '';
let menu = '';
for (let attempt = 1; attempt <= 12 && (connected !== expected || menu !== appUrl); attempt += 1) {
  await sleep(5000); // new deployments and secrets take a few seconds to go live
  try {
    await fetch(`${url}/api/session`); // the first request makes the app register its webhook and menu button
    connected = (await telegram('getWebhookInfo'))?.url || '';
    menu = (await telegram('getChatMenuButton'))?.web_app?.url || '';
  } catch {
    /* not reachable yet — retry */
  }
}

if (connected === expected) {
  console.log(`\n✅ រួចរាល់! ផ្ទាំងគ្រប់គ្រង៖ ${url}\n   ធៀបការ៖ ${url}/i\n   Mini App៖ ${appUrl}${menu === appUrl ? ' (ប៊ូតុង «ធៀបការ» ក្នុងបូត)' : ' (ប៊ូតុងក្នុងបូតនឹងបង្ហាញឆាប់ៗ)'}\n   សារ Telegram ឥឡូវទៅ Cloudflare។ (កុំដំណើរការ "npm start" នៅលើកុំព្យូទ័រក្នុងពេលតែមួយ។)\n`);
} else {
  console.log(`\n⚠️  បានដាក់ឱ្យដំណើរការនៅ ${url} ប៉ុន្តែ Telegram មិនទាន់ភ្ជាប់នៅឡើយ។`);
  console.log('   សូមបើកផ្ទាំងគ្រប់គ្រងម្តងក្នុង browser វានឹងភ្ជាប់ដោយស្វ័យប្រវត្តិ។ បើបូតនៅតែមិនដំណើរការ');
  console.log('   សូមមើលសារកំហុសនៅទំព័រ «ការកំណត់»។\n');
}
