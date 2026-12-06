'use strict';

/* QR codes for invitation links, made in the browser (nothing is sent anywhere).
   Byte mode, error correction level M (about 15% of the code can be damaged or covered),
   following ISO/IEC 18004 and Project Nayuki's reference design (MIT licence).
   window.WeddingQR.matrix(text) → rows of booleans (true = dark), without the quiet zone
   window.WeddingQR.svg(text, { label, color }) → an <svg> element with a 4-module quiet zone
   window.WeddingQR.png(text, { size, color }) → a PNG data URL, for printing */
(() => {
  // Per version 1–40 at level M: error-correction codewords per block, and number of blocks.
  const ECC_PER_BLOCK = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28];
  const BLOCKS = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49];
  const ECL_FORMAT_BITS = 0; // level M
  const QUIET = 4;

  /** Modules available for data and error correction in a version (everything but function patterns). */
  function rawDataModules(ver) {
    let result = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      const numAlign = Math.floor(ver / 7) + 2;
      result -= (25 * numAlign - 10) * numAlign - 55;
      if (ver >= 7) result -= 36;
    }
    return result;
  }
  const dataCodewords = (ver) => Math.floor(rawDataModules(ver) / 8) - ECC_PER_BLOCK[ver] * BLOCKS[ver];

  // ---------- Reed–Solomon over GF(2^8), polynomial 0x11D ----------

  function gfMultiply(x, y) {
    let z = 0;
    for (let i = 7; i >= 0; i -= 1) {
      z = (z << 1) ^ ((z >>> 7) * 0x11d);
      z ^= ((y >>> i) & 1) * x;
    }
    return z;
  }

  function rsDivisor(degree) {
    const result = new Array(degree).fill(0);
    result[degree - 1] = 1;
    let root = 1;
    for (let i = 0; i < degree; i += 1) {
      for (let j = 0; j < degree; j += 1) {
        result[j] = gfMultiply(result[j], root);
        if (j + 1 < degree) result[j] ^= result[j + 1];
      }
      root = gfMultiply(root, 0x02);
    }
    return result;
  }

  function rsRemainder(data, divisor) {
    const result = divisor.map(() => 0);
    for (const b of data) {
      const factor = b ^ result.shift();
      result.push(0);
      divisor.forEach((coef, i) => {
        result[i] ^= gfMultiply(coef, factor);
      });
    }
    return result;
  }

  /** Split the data into blocks, add error correction to each, and interleave them. */
  function withErrorCorrection(data, ver) {
    const numBlocks = BLOCKS[ver];
    const eccLen = ECC_PER_BLOCK[ver];
    const rawCodewords = Math.floor(rawDataModules(ver) / 8);
    const numShort = numBlocks - (rawCodewords % numBlocks);
    const shortLen = Math.floor(rawCodewords / numBlocks);
    const divisor = rsDivisor(eccLen);
    const blocks = [];
    for (let i = 0, k = 0; i < numBlocks; i += 1) {
      const block = data.slice(k, k + shortLen - eccLen + (i < numShort ? 0 : 1));
      k += block.length;
      const ecc = rsRemainder(block, divisor);
      if (i < numShort) block.push(0); // placeholder, skipped below
      blocks.push(block.concat(ecc));
    }
    const result = [];
    for (let i = 0; i < blocks[0].length; i += 1) {
      blocks.forEach((block, j) => {
        if (i !== shortLen - eccLen || j >= numShort) result.push(block[i]);
      });
    }
    return result;
  }

  function alignmentPositions(ver) {
    if (ver === 1) return [];
    const numAlign = Math.floor(ver / 7) + 2;
    const step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (numAlign * 2 - 2)) * 2;
    const result = [6];
    for (let pos = ver * 4 + 10; result.length < numAlign; pos -= step) result.splice(1, 0, pos);
    return result;
  }

  const bit = (value, i) => ((value >>> i) & 1) !== 0;

  const MASKS = [
    (x, y) => (x + y) % 2 === 0,
    (x, y) => y % 2 === 0,
    (x) => x % 3 === 0,
    (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
    (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
    (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
    (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
  ];

  function matrix(text) {
    const bytes = Array.from(new TextEncoder().encode(String(text)));
    let ver = 1;
    while (ver <= 40 && 4 + (ver <= 9 ? 8 : 16) + bytes.length * 8 > dataCodewords(ver) * 8) ver += 1;
    if (ver > 40) throw new Error('តំណនេះវែងពេក សម្រាប់ QR code');

    // Data bits: byte mode, length, bytes, terminator, then pad bytes.
    const bits = [];
    const put = (value, length) => {
      for (let i = length - 1; i >= 0; i -= 1) bits.push((value >>> i) & 1);
    };
    const capacity = dataCodewords(ver) * 8;
    put(0b0100, 4);
    put(bytes.length, ver <= 9 ? 8 : 16);
    for (const b of bytes) put(b, 8);
    put(0, Math.min(4, capacity - bits.length));
    put(0, (8 - (bits.length % 8)) % 8);
    for (let pad = 0xec; bits.length < capacity; pad ^= 0xec ^ 0x11) put(pad, 8);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((acc, b) => (acc << 1) | b, 0));
    const codewords = withErrorCorrection(data, ver);

    const size = ver * 4 + 17;
    const modules = Array.from({ length: size }, () => new Array(size).fill(false));
    const fixed = Array.from({ length: size }, () => new Array(size).fill(false));
    const setFixed = (x, y, dark) => {
      modules[y][x] = dark;
      fixed[y][x] = true;
    };

    // Function patterns: timing lines, the three finder squares, alignment squares.
    for (let i = 0; i < size; i += 1) {
      setFixed(6, i, i % 2 === 0);
      setFixed(i, 6, i % 2 === 0);
    }
    for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
      for (let dy = -4; dy <= 4; dy += 1) {
        for (let dx = -4; dx <= 4; dx += 1) {
          const x = cx + dx;
          const y = cy + dy;
          const dist = Math.max(Math.abs(dx), Math.abs(dy));
          if (x >= 0 && x < size && y >= 0 && y < size) setFixed(x, y, dist !== 2 && dist !== 4);
        }
      }
    }
    const align = alignmentPositions(ver);
    align.forEach((ay, i) => {
      align.forEach((ax, j) => {
        const nearFinder = (i === 0 && j === 0) || (i === 0 && j === align.length - 1) || (i === align.length - 1 && j === 0);
        if (nearFinder) return;
        for (let dy = -2; dy <= 2; dy += 1) {
          for (let dx = -2; dx <= 2; dx += 1) setFixed(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      });
    });

    function drawFormat(mask) {
      const value = (ECL_FORMAT_BITS << 3) | mask;
      let rem = value;
      for (let i = 0; i < 10; i += 1) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      const f = ((value << 10) | rem) ^ 0x5412;
      for (let i = 0; i <= 5; i += 1) setFixed(8, i, bit(f, i));
      setFixed(8, 7, bit(f, 6));
      setFixed(8, 8, bit(f, 7));
      setFixed(7, 8, bit(f, 8));
      for (let i = 9; i < 15; i += 1) setFixed(14 - i, 8, bit(f, i));
      for (let i = 0; i < 8; i += 1) setFixed(size - 1 - i, 8, bit(f, i));
      for (let i = 8; i < 15; i += 1) setFixed(8, size - 15 + i, bit(f, i));
      setFixed(8, size - 8, true); // always dark
    }
    drawFormat(0); // reserves the format areas; the real bits come after choosing a mask
    if (ver >= 7) {
      let rem = ver;
      for (let i = 0; i < 12; i += 1) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
      const v = (ver << 12) | rem;
      for (let i = 0; i < 18; i += 1) {
        const a = size - 11 + (i % 3);
        const b = Math.floor(i / 3);
        setFixed(a, b, bit(v, i));
        setFixed(b, a, bit(v, i));
      }
    }

    // Codewords, in the zigzag order, two columns at a time from the bottom right.
    let i = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert += 1) {
        for (let j = 0; j < 2; j += 1) {
          const x = right - j;
          const y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
          if (!fixed[y][x] && i < codewords.length * 8) {
            modules[y][x] = bit(codewords[i >>> 3], 7 - (i & 7));
            i += 1;
          }
        }
      }
    }

    const applyMask = (mask) => {
      for (let y = 0; y < size; y += 1) {
        for (let x = 0; x < size; x += 1) if (!fixed[y][x] && MASKS[mask](x, y)) modules[y][x] = !modules[y][x];
      }
    };

    // Pick the mask that is easiest to scan (lowest penalty), as the standard asks.
    let best = 0;
    let bestScore = Infinity;
    for (let mask = 0; mask < 8; mask += 1) {
      applyMask(mask);
      drawFormat(mask);
      const score = penalty(modules);
      if (score < bestScore) {
        best = mask;
        bestScore = score;
      }
      applyMask(mask); // undo (masking is its own inverse)
    }
    applyMask(best);
    drawFormat(best);
    return modules;
  }

  /** The standard's penalty rules: long runs, 2×2 blocks, finder-like patterns, dark/light balance. */
  function penalty(modules) {
    const size = modules.length;
    let result = 0;
    const addHistory = (run, history) => {
      if (history[0] === 0) run += size; // light border before the first run
      history.pop();
      history.unshift(run);
    };
    const countPatterns = (h) => {
      const n = h[1];
      const core = n > 0 && h[2] === n && h[3] === n * 3 && h[4] === n && h[5] === n;
      return (core && h[0] >= n * 4 && h[6] >= n ? 1 : 0) + (core && h[6] >= n * 4 && h[0] >= n ? 1 : 0);
    };
    const line = (get) => {
      let runColor = false;
      let run = 0;
      const history = [0, 0, 0, 0, 0, 0, 0];
      for (let k = 0; k < size; k += 1) {
        if (get(k) === runColor) {
          run += 1;
          if (run === 5) result += 3;
          else if (run > 5) result += 1;
        } else {
          addHistory(run, history);
          if (!runColor) result += countPatterns(history) * 40;
          runColor = get(k);
          run = 1;
        }
      }
      if (runColor) {
        addHistory(run, history);
        run = 0;
      }
      addHistory(run + size, history); // light border after the last run
      result += countPatterns(history) * 40;
    };
    for (let y = 0; y < size; y += 1) line((x) => modules[y][x]);
    for (let x = 0; x < size; x += 1) line((y) => modules[y][x]);
    for (let y = 0; y < size - 1; y += 1) {
      for (let x = 0; x < size - 1; x += 1) {
        const c = modules[y][x];
        if (c === modules[y][x + 1] && c === modules[y + 1][x] && c === modules[y + 1][x + 1]) result += 3;
      }
    }
    const dark = modules.reduce((n, row) => n + row.filter(Boolean).length, 0);
    const total = size * size;
    result += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
    return result;
  }

  /** One SVG path for all dark modules, on a white square with the quiet zone around it. */
  function svg(text, { label = '', color = '#1f1a17' } = {}) {
    const m = matrix(text);
    const full = m.length + QUIET * 2;
    const NS = 'http://www.w3.org/2000/svg';
    const el = document.createElementNS(NS, 'svg');
    el.setAttribute('viewBox', `0 0 ${full} ${full}`);
    el.setAttribute('shape-rendering', 'crispEdges');
    el.setAttribute('role', 'img');
    if (label) el.setAttribute('aria-label', label);
    const bg = document.createElementNS(NS, 'rect');
    bg.setAttribute('width', String(full));
    bg.setAttribute('height', String(full));
    bg.setAttribute('fill', '#ffffff');
    const path = document.createElementNS(NS, 'path');
    let d = '';
    m.forEach((row, y) => row.forEach((dark, x) => {
      if (dark) d += `M${x + QUIET} ${y + QUIET}h1v1h-1z`;
    }));
    path.setAttribute('d', d);
    path.setAttribute('fill', color);
    el.append(bg, path);
    return el;
  }

  /** A square PNG (white background, quiet zone included), for printing on invitations. */
  function png(text, { size = 1024, color = '#1f1a17' } = {}) {
    const m = matrix(text);
    const full = m.length + QUIET * 2;
    const scale = Math.max(1, Math.floor(size / full));
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = full * scale;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = color;
    m.forEach((row, y) => row.forEach((dark, x) => {
      if (dark) ctx.fillRect((x + QUIET) * scale, (y + QUIET) * scale, scale, scale);
    }));
    return canvas.toDataURL('image/png');
  }

  window.WeddingQR = { matrix, svg, png };
})();
