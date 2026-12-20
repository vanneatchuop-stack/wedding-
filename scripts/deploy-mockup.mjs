/**
 * Puts the clickable mockup online as its own small static site on Cloudflare, separate from
 * the real wedding site. It runs on sample data only: no bot, no database, no secrets.
 *   1. copies the mockup and the files it uses into dist/mockup
 *   2. uploads them with wrangler (wrangler.mockup.toml)
 * Run it with:  npm run deploy:mockup   (or add --build-only to just build dist/mockup)
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'dist', 'mockup');

// Only these files go online: never .env, data/ or the server code.
const FILES = [
  'mockup/preview.html',
  'mockup/index.html',
  'mockup/invite.html',
  'mockup/demo.js',
  'mockup/samples/cover.svg',
  'mockup/samples/gift-khr.svg',
  'mockup/samples/gift-usd.svg',
  ...[1, 2, 3, 4, 5, 6].map((n) => `mockup/samples/photo-${n}.svg`),
  'public/app.js',
  'public/app.css',
  'public/qr.js',
  'public/invite.js',
  'public/invite.css',
  'public/favicon.svg',
  'public/fonts/fonts.css',
  'public/fonts/kantumruy-pro-khmer.woff2',
  'public/fonts/kantumruy-pro-latin.woff2',
  'public/fonts/moul-khmer.woff2',
  'public/fonts/moul-latin.woff2',
  'public/fonts/OFL-KantumruyPro.txt',
  'public/fonts/OFL-Moul.txt',
];

rmSync(out, { recursive: true, force: true });
for (const file of FILES) {
  mkdirSync(path.dirname(path.join(out, file)), { recursive: true });
  copyFileSync(path.join(root, file), path.join(out, file));
}

// The front page is the preview: the invitation in a phone, and the couple's dashboard.
const preview = readFileSync(path.join(root, 'mockup/preview.html'), 'utf8');
writeFileSync(path.join(out, 'index.html'), preview);

// The preview frames the other two pages, so framing is allowed from this site only.
// Its one inline script is allowed by its hash; every other script is a file.
const inline = [...preview.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
  ([, code]) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`,
);
const csp = [
  "default-src 'self'",
  ["script-src 'self'", ...inline].join(' '),
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "frame-ancestors 'self'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ');
writeFileSync(
  path.join(out, '_headers'),
  [
    '/*',
    '  X-Content-Type-Options: nosniff',
    '  X-Frame-Options: SAMEORIGIN',
    '  Referrer-Policy: no-referrer',
    '  X-Robots-Tag: noindex',
    `  Content-Security-Policy: ${csp}`,
    '',
  ].join('\n'),
);

// --build-only: just make dist/mockup (e.g. to drop it on Netlify, which reads the same _headers file).
if (process.argv.includes('--build-only')) {
  console.log(`\n✅ គំរូត្រៀមរួចនៅ ${out}\n   ដាក់ folder នេះលើ Netlify ឬ host ផ្សេង ដែលស្គាល់ឯកសារ _headers។\n`);
  process.exit(0);
}

console.log('\nកំពុងបង្ហោះគំរូ…\n');
const result = spawnSync('npx', ['wrangler', 'deploy', '--config', 'wrangler.mockup.toml'], {
  cwd: root,
  encoding: 'utf8',
  stdio: ['inherit', 'pipe', 'inherit'],
});
process.stdout.write(result.stdout || '');
if (result.status !== 0) {
  console.error('\n✗ ការបង្ហោះគំរូបរាជ័យ។');
  process.exit(result.status ?? 1);
}
const url = (result.stdout.match(/https:\/\/[\w.-]+\.workers\.dev/) || [])[0];
console.log(`\n✅ គំរូនៅលើអ៊ីនធឺណិតហើយ${url ? `៖ ${url}` : '។'}`);
console.log('   វាប្រើតែទិន្នន័យសាកល្បង ហើយមិនប៉ះពាល់កម្មវិធីពិតទេ។\n');
