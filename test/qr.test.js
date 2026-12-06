import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { ROOT } from '../src/env.js';

/** public/qr.js is a browser script: run it with a stand-in window. */
function loadQr() {
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'public/qr.js'), 'utf8'), { window, TextEncoder });
  return window.WeddingQR;
}
const bitsOf = (m) => m.map((row) => row.map((dark) => (dark ? 1 : 0)).join('')).join('\n');

test('a QR code for an invitation link has the standard layout', () => {
  const { matrix } = loadQr();
  const m = matrix('https://wedding.example/i/K7M2XQ9P');
  assert.equal(m.length, 29, 'version 3: 29 × 29 modules');
  // Finder squares in three corners: dark ring, light ring, dark 3×3 centre.
  for (const [x0, y0] of [[0, 0], [m.length - 7, 0], [0, m.length - 7]]) {
    for (let y = 0; y < 7; y += 1) {
      for (let x = 0; x < 7; x += 1) {
        assert.equal(m[y0 + y][x0 + x], Math.max(Math.abs(x - 3), Math.abs(y - 3)) !== 2, `finder at ${x0},${y0}`);
      }
    }
  }
  for (let i = 8; i < m.length - 8; i += 1) {
    assert.equal(m[6][i], i % 2 === 0, 'timing row');
    assert.equal(m[i][6], i % 2 === 0, 'timing column');
  }
  assert.equal(m[m.length - 8][8], true, 'the always-dark module');
  // The exact code a QR reader (Chrome's BarcodeDetector) decoded back to this link.
  assert.equal(crypto.createHash('sha256').update(bitsOf(m)).digest('hex').slice(0, 16), '21bb62df101843c4');
});

test('QR codes grow with the text, take Khmer, and refuse text that cannot fit', () => {
  const { matrix } = loadQr();
  assert.equal(matrix('A').length, 21, 'version 1');
  assert.equal(matrix('ធៀប'.repeat(60)).length, 89, '540 UTF-8 bytes: version 18');
  assert.throws(() => matrix('x'.repeat(3000)), /វែងពេក/);
});
