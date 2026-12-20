'use strict';

/* ធៀបការ: the guest's web invitation, built from /api/invite (everyone) or /api/invite/CODE (one guest).
   Text written by the couple or the guest only ever reaches the page through textContent. */
(() => {
  const KM_MONTHS = ['មករា', 'កុម្ភៈ', 'មីនា', 'មេសា', 'ឧសភា', 'មិថុនា', 'កក្កដា', 'សីហា', 'កញ្ញា', 'តុលា', 'វិច្ឆិកា', 'ធ្នូ'];
  const KM_DAYS = ['អាទិត្យ', 'ច័ន្ទ', 'អង្គារ', 'ពុធ', 'ព្រហស្បតិ៍', 'សុក្រ', 'សៅរ៍'];
  const DEFAULT_INVITE_TEXT =
    'យើងខ្ញុំមានកិត្តិយសសូមគោរពអញ្ជើញ ឯកឧត្តម លោកជំទាវ លោក លោកស្រី អ្នកនាង កញ្ញា ' +
    'អញ្ជើញចូលរួមជាភ្ញៀវកិត្តិយស ក្នុងពិធីមង្គលអាពាហ៍ពិពាហ៍របស់យើងខ្ញុំ ' +
    'ដើម្បីប្រសិទ្ធិពរជ័យ សិរីសួស្តី និងសុភមង្គល ដល់យើងខ្ញុំទាំងពីរ។';
  const km = (value) => String(value).replace(/\d/g, (d) => '០១២៣៤៥៦៧៨៩'[d]);
  const $ = (selector) => document.querySelector(selector);
  let ticker = 0;

  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [key, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (key === 'class') el.className = v;
      else if (key === 'text') el.textContent = v;
      else el.setAttribute(key, v === true ? '' : String(v));
    }
    for (const kid of kids.flat(Infinity)) {
      if (kid == null || kid === false || kid === '') continue;
      el.append(kid instanceof Node ? kid : String(kid));
    }
    return el;
  }

  function ornament() {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    const attrs = { viewBox: '0 0 168 22', class: 'ornament', 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.3', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
    for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v);
    const paths = [
      'M6 11h50', 'M112 11h50', // lines
      'M84 3c5 4 5 12 0 16c-5-4-5-12 0-16z', // center petal
      'M70 11c5-5 10-5 14 0c-4 5-9 5-14 0z', 'M98 11c-5-5-10-5-14 0c4 5 9 5 14 0z', // side petals
      'M60 11l3-3 3 3-3 3z', 'M102 11l3-3 3 3-3 3z', // diamonds
    ];
    for (const d of paths) {
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', d);
      svg.append(path);
    }
    return svg;
  }

  // ---------- Dates and times, written the way a printed Khmer invitation writes them ----------

  function parseDate(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
  }
  /** ថ្ងៃសៅរ៍ ទី០៧ ខែវិច្ឆិកា ឆ្នាំ២០២៦ */
  function formalDate(s) {
    const d = parseDate(s);
    if (!d) return '';
    return `ថ្ងៃ${KM_DAYS[d.getDay()]} ទី${km(String(d.getDate()).padStart(2, '0'))} ខែ${KM_MONTHS[d.getMonth()]} ឆ្នាំ${km(d.getFullYear())}`;
  }
  const dayPeriod = (hour) => (hour < 5 ? 'យប់' : hour < 12 ? 'ព្រឹក' : hour < 13 ? 'ថ្ងៃត្រង់' : hour < 17 ? 'រសៀល' : hour < 19 ? 'ល្ងាច' : 'យប់');
  /** 17:00 → ៥:០០ ល្ងាច */
  function shortTime(s) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(s || '');
    if (!m) return s || '';
    const hour = Number(m[1]);
    return `${km(`${hour % 12 || 12}:${m[2]}`)} ${dayPeriod(hour)}`;
  }

  function splitNames(names) {
    const parts = String(names || '').split(/\s*(?:&|＆|❤️|❤|♥|\+)\s*/).map((p) => p.trim()).filter(Boolean);
    return parts.length >= 2 ? [parts[0], parts.slice(1).join(' & ')] : [parts[0] || '', ''];
  }
  const namesInto = (el, [a, b]) => el.replaceChildren(h('span', { text: a }), b && h('span', { class: 'amp', 'aria-hidden': 'true', text: '♥' }), b && h('span', { text: b }));

  function codeFromUrl() {
    const fromPath = /^\/i\/([A-Za-z0-9]{4,16})\/?$/.exec(window.location.pathname);
    const raw = fromPath?.[1] || window.location.hash.slice(1) || new URLSearchParams(window.location.search).get('c') || '';
    return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
  }

  /** The wedding is in Cambodia (UTC+7, no daylight saving), wherever the guest opens the invitation. */
  const weddingMoment = (info) => Date.parse(`${info.weddingDate}T${info.ceremonyTime || '00:00'}:00+07:00`);

  function calendarLink(info) {
    const d = parseDate(info.weddingDate);
    if (!d) return '';
    const stamp = (date) => `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
    let dates;
    const m = /^(\d{2}):(\d{2})$/.exec(info.ceremonyTime || '');
    if (m) {
      const end = Math.min(Number(m[1]) + 4, 23);
      dates = `${stamp(d)}T${m[1]}${m[2]}00/${stamp(d)}T${String(end).padStart(2, '0')}${m[2]}00`;
    } else {
      const next = new Date(d);
      next.setDate(d.getDate() + 1);
      dates = `${stamp(d)}/${stamp(next)}`;
    }
    const params = new URLSearchParams({
      action: 'TEMPLATE',
      text: `សិរីមង្គលអាពាហ៍ពិពាហ៍ ${info.coupleNames || ''}`.trim(),
      dates,
      ctz: 'Asia/Phnom_Penh',
      location: [info.venueName, info.venueAddress].filter(Boolean).join(', '),
    });
    return `https://calendar.google.com/calendar/render?${params}`;
  }

  // ---------- Sections ----------

  const section = (title, ...body) => h('section', { class: 'block' }, title && h('h2', { class: 'title moul gold', text: title }), title && ornament(), body);

  function countdownBlock(info) {
    clearInterval(ticker);
    const target = weddingMoment(info);
    if (!Number.isFinite(target)) return null;
    if (target <= Date.now()) {
      return section(null, h('p', { text: 'ពិធីមង្គលការបានប្រព្រឹត្តទៅដោយសិរីមង្គល។ សូមអរគុណចំពោះវត្តមាន និងពរជ័យរបស់អ្នក! 💐' }));
    }
    const labels = ['ថ្ងៃ', 'ម៉ោង', 'នាទី', 'វិនាទី'];
    const cells = labels.map(() => h('strong'));
    const list = h('ol', { class: 'countdown', 'aria-label': 'រាប់ថយក្រោយដល់ថ្ងៃមង្គល' }, labels.map((label, i) => h('li', null, cells[i], h('span', { text: label }))));
    const tick = () => {
      let left = Math.max(0, target - Date.now());
      [86_400_000, 3_600_000, 60_000, 1000].forEach((unit, i) => {
        const n = Math.floor(left / unit);
        left -= n * unit;
        cells[i].textContent = km(String(n).padStart(2, '0'));
      });
    };
    tick();
    ticker = setInterval(tick, 1000);
    return section('រាប់ថយក្រោយដល់ថ្ងៃមង្គល', list);
  }

  /** The program by day: weddings often run over two days. An item without a date is on the wedding day. */
  function programDays(info) {
    const days = [];
    const key = (it) => `${it.date || info.weddingDate || '9999'} ${it.time || '99:99'}`;
    for (const it of [...(info.schedule || [])].sort((a, b) => key(a).localeCompare(key(b)))) {
      const date = it.date || info.weddingDate || '';
      let day = days.find((d) => d.date === date);
      if (!day) days.push((day = { date, items: [] }));
      day.items.push(it);
    }
    return days;
  }

  function programBlock(info) {
    const days = programDays(info);
    if (!days.length) return null;
    const list = (items) =>
      h(
        'ul',
        { class: 'program' },
        items.map((item) =>
          h('li', null, h('time', { text: item.time ? shortTime(item.time) : '—' }), h('div', null, h('span', { text: item.title }), item.description && h('span', { class: 'desc', text: item.description }))),
        ),
      );
    return section(
      'កម្មវិធីមង្គលការ',
      days.map((day, i) => [
        h('p', { class: days.length > 1 ? 'program-day' : 'muted small' }, days.length > 1 ? `ថ្ងៃទី${km(i + 1)}៖ ` : '', day.date ? formalDate(day.date) : ''),
        list(day.items),
      ]),
    );
  }

  function locationBlock(info) {
    if (!info.venueName && !info.venueAddress && !info.mapUrl) return null;
    const calendar = calendarLink(info);
    return section(
      'ទីតាំងកម្មវិធី',
      info.venueName && h('p', { text: info.venueName }),
      info.venueAddress && h('p', { class: 'muted small pre', text: info.venueAddress }),
      h(
        'div',
        { class: 'actions' },
        info.mapUrl && h('a', { class: 'btn btn-gold', href: info.mapUrl, target: '_blank', rel: 'noopener', text: '📍 បើកផែនទី' }),
        calendar && h('a', { class: 'btn btn-outline', href: calendar, target: '_blank', rel: 'noopener', text: '📅 ដាក់ក្នុងប្រតិទិន' }),
      ),
    );
  }

  function rsvpBlock(info) {
    const g = info.guest;
    const replied = g && g.status !== 'pending';
    const body = [];
    if (g?.status === 'attending') {
      body.push(h('p', { class: 'status', text: `✅ អ្នកបានឆ្លើយតបថា មកចូលរួម${g.partySize > 0 ? ` (${km(g.partySize)} នាក់)` : ''}` }));
      body.push(h('p', { text: 'សូមអរគុណ! យើងខ្ញុំទន្ទឹងរង់ចាំជួបអ្នក។' }));
    } else if (g?.status === 'declined') {
      body.push(h('p', { class: 'status', text: '💐 អ្នកបានប្រាប់ថា មិនអាចមកបាន' }));
      body.push(h('p', { text: 'សូមអរគុណដែលបានប្រាប់យើងខ្ញុំ។ បើមានការផ្លាស់ប្តូរ អ្នកអាចកែប្រែការឆ្លើយតបបាន។' }));
    } else {
      body.push(h('p', { text: 'សូមជួយប្រាប់យើងខ្ញុំផង ថាតើអ្នកអាចអញ្ជើញមកចូលរួមបានដែរឬទេ។' }));
    }
    if (!info.rsvpOpen) {
      body.push(h('p', { class: 'muted small', text: 'ការឆ្លើយតបតាមអនឡាញ ត្រូវបានបិទហើយ។' }));
      if (info.contactInfo) body.push(h('p', { class: 'pre small', text: info.contactInfo }));
      return section('ការឆ្លើយតប', body);
    }
    if (info.rsvpDeadline && !replied) body.push(h('p', { class: 'muted small', text: `សូមឆ្លើយតបមុន ${formalDate(info.rsvpDeadline)}` }));
    if (info.rsvpLink) {
      body.push(
        h(
          'div',
          { class: 'actions' },
          h('a', { class: `btn ${replied ? 'btn-outline' : 'btn-maroon'}`, href: info.rsvpLink, target: '_blank', rel: 'noopener', text: replied ? '✏️ កែប្រែការឆ្លើយតប' : '💌 ឆ្លើយតបតាម Telegram' }),
        ),
      );
      body.push(h('p', { class: 'muted small', text: 'ប៊ូតុងនេះបើក Telegram ហើយបូតនឹងសួរសំណួរខ្លីៗ ប្រហែលមួយនាទី។' }));
    } else if (info.contactInfo) {
      body.push(h('p', { class: 'pre small', text: info.contactInfo }));
    }
    return section('ការឆ្លើយតប', body);
  }

  // ---------- The stage: flower garlands, glowing bulbs, gold butterflies, drifting petals ----------

  const SVG_NS = 'http://www.w3.org/2000/svg';
  function svgEl(tag, attrs, ...kids) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, String(v));
    for (const kid of kids.flat()) if (kid) el.append(kid);
    return el;
  }
  // A small seeded random, so the garlands look the same on every visit.
  function seeded(seed) {
    let x = seed;
    return () => ((x = (x * 16807) % 2147483647) - 1) / 2147483646;
  }

  /** A rose seen from above: rings of petals around a darker heart. */
  function rose(cx, cy, r, color, deep, rand) {
    const g = svgEl('g', {});
    for (const [ring, scale] of [[8, 1], [6, 0.72], [5, 0.45]]) {
      for (let i = 0; i < ring; i += 1) {
        const a = (i / ring) * 360 + rand() * 30;
        g.append(svgEl('ellipse', { cx, cy: cy - r * scale * 0.5, rx: r * scale * 0.42, ry: r * scale * 0.55, fill: scale === 1 ? color : scale > 0.5 ? deep : color, opacity: 0.92, transform: `rotate(${a.toFixed(0)} ${cx} ${cy})` }));
      }
    }
    g.append(svgEl('circle', { cx, cy, r: r * 0.16, fill: deep }));
    return g;
  }

  function leaf(x, y, len, angle, color) {
    return svgEl('ellipse', { cx: x, cy: y + len / 2, rx: len * 0.22, ry: len / 2, fill: color, transform: `rotate(${angle} ${x} ${y})`, opacity: 0.9 });
  }

  /** Strands of small hanging blossoms (like wisteria). */
  function strand(x, y, length, color, rand) {
    const g = svgEl('g', { class: rand() > 0.5 ? 'sway' : 'sway late' });
    g.append(svgEl('path', { d: `M${x} ${y} q${(rand() - 0.5) * 10} ${length / 2} 0 ${length}`, stroke: '#5c6b3a', 'stroke-width': 1, fill: 'none', opacity: 0.7 }));
    for (let i = 0; i < length / 9; i += 1) {
      const t = i / (length / 9);
      g.append(svgEl('circle', { cx: x + (rand() - 0.5) * 8 * (1 - t), cy: y + i * 9 + 4, r: 4.2 * (1 - t * 0.6), fill: color, opacity: 0.85 - t * 0.35 }));
    }
    return g;
  }

  function bulb(x, y, drop, rand) {
    const id = `bulb${Math.round(rand() * 1e9)}`;
    return svgEl(
      'g',
      { class: 'sway late' },
      svgEl('defs', {}, svgEl('radialGradient', { id }, svgEl('stop', { offset: 0, 'stop-color': '#fffbe8' }), svgEl('stop', { offset: 0.45, 'stop-color': '#ffe3a3' }), svgEl('stop', { offset: 1, 'stop-color': '#ffcf7a', 'stop-opacity': 0 }))),
      svgEl('line', { x1: x, y1: y, x2: x, y2: y + drop, stroke: 'rgba(255,230,180,0.5)', 'stroke-width': 0.8 }),
      svgEl('circle', { class: 'glow', cx: x, cy: y + drop + 9, r: 22, fill: `url(#${id})` }),
      svgEl('circle', { cx: x, cy: y + drop + 9, r: 8, fill: '#fff6dc', opacity: 0.95 }),
    );
  }

  const PALETTE = [['#e85d75', '#a3243c'], ['#f3a1b1', '#c8566f'], ['#c81d3a', '#7d0b1f'], ['#f6d6dc', '#d68b9b'], ['#b8294a', '#6e0f24']];

  /** A garland for the top-left corner (mirrored for the right). */
  function garland(side, seed) {
    const rand = seeded(seed);
    const svg = svgEl('svg', { class: `garland ${side}`, viewBox: '0 0 260 330', 'aria-hidden': 'true' });
    for (let i = 0; i < 9; i += 1) svg.append(strand(20 + rand() * 200, 30 + rand() * 40, 90 + rand() * 170, rand() > 0.5 ? '#c99bd6' : '#f0b4c4', rand));
    for (let i = 0; i < 4; i += 1) svg.append(bulb(40 + i * 55 + rand() * 20, 20, 60 + rand() * 120, rand));
    for (let i = 0; i < 14; i += 1) svg.append(leaf(rand() * 250, rand() * 80, 22 + rand() * 18, rand() * 360, rand() > 0.5 ? '#3f5a2c' : '#5d7a3a'));
    for (let i = 0; i < 11; i += 1) {
      const [c, d] = PALETTE[Math.floor(rand() * PALETTE.length)];
      svg.append(rose(rand() * 200 + 24, rand() * 70 + 8 + (i % 3) * 18, 16 + rand() * 16, c, d, rand));
    }
    return svg;
  }

  /** Flowers and a candle glow in the bottom corners. */
  function bloom(side, seed) {
    const rand = seeded(seed);
    const svg = svgEl('svg', { class: `bloom ${side}`, viewBox: '0 0 190 170', 'aria-hidden': 'true' });
    const id = `candle${seed}`;
    svg.append(
      svgEl('defs', {}, svgEl('radialGradient', { id }, svgEl('stop', { offset: 0, 'stop-color': '#ffe9b0' }), svgEl('stop', { offset: 1, 'stop-color': '#ffcf7a', 'stop-opacity': 0 }))),
      svgEl('rect', { x: 150, y: 70, width: 8, height: 70, rx: 2, fill: '#f6ead2', opacity: 0.85 }),
      svgEl('circle', { class: 'glow', cx: 154, cy: 64, r: 18, fill: `url(#${id})` }),
    );
    for (let i = 0; i < 10; i += 1) svg.append(leaf(rand() * 170, 80 + rand() * 60, 24 + rand() * 16, rand() * 360, '#3f5a2c'));
    for (let i = 0; i < 9; i += 1) {
      const [c, d] = PALETTE[Math.floor(rand() * PALETTE.length)];
      svg.append(rose(rand() * 150 + 10, 95 + rand() * 65, 15 + rand() * 15, c, d, rand));
    }
    return svg;
  }

  function butterfly(i) {
    const rand = seeded(100 + i);
    const gid = `wing${i}`;
    const wing = (side) =>
      svgEl('path', {
        class: `wing ${side}`,
        d: side === 'l' ? 'M15 16 C8 2 0 4 1 11 C2 16 8 17 15 16 Z M15 17 C9 19 4 25 8 28 C11 29 14 23 15 17 Z' : 'M15 16 C22 2 30 4 29 11 C28 16 22 17 15 16 Z M15 17 C21 19 26 25 22 28 C19 29 16 23 15 17 Z',
        fill: `url(#${gid})`,
        stroke: '#9c6b1e',
        'stroke-width': 0.5,
      });
    const svg = svgEl(
      'svg',
      { viewBox: '0 0 30 30', 'aria-hidden': 'true' },
      svgEl('defs', {}, svgEl('linearGradient', { id: gid, x1: 0, y1: 0, x2: 1, y2: 1 }, svgEl('stop', { offset: 0, 'stop-color': '#fff1bf' }), svgEl('stop', { offset: 0.6, 'stop-color': '#e2b65c' }), svgEl('stop', { offset: 1, 'stop-color': '#a87a2c' }))),
      wing('l'),
      wing('r'),
      svgEl('rect', { x: 14.3, y: 12, width: 1.4, height: 10, rx: 0.7, fill: '#6b4512' }),
    );
    const el = h('div', { class: 'butterfly' }, svg);
    const v = (n) => `${Math.round((rand() - 0.5) * n)}px`;
    Object.assign(el.style, { left: `${10 + rand() * 75}%`, top: `${15 + rand() * 65}%`, animationDelay: `${-rand() * 10}s` });
    for (const [k, val] of [['--drift', `${14 + rand() * 10}s`], ['--dx1', v(160)], ['--dy1', v(140)], ['--dx2', v(200)], ['--dy2', v(180)], ['--dx3', v(160)], ['--dy3', v(160)]]) el.style.setProperty(k, val);
    return el;
  }

  function buildStage() {
    const stage = h('div', { class: 'stage', 'aria-hidden': 'true' }, garland('left', 7), garland('right', 13), bloom('left', 21), bloom('right', 29));
    for (let i = 0; i < 4; i += 1) stage.append(butterfly(i));
    const rand = seeded(55);
    for (let i = 0; i < 16; i += 1) {
      const p = h('span', { class: `petal${i % 3 === 0 ? ' gold' : ''}` });
      p.style.left = `${rand() * 100}%`;
      for (const [k, val] of [['--fall', `${11 + rand() * 10}s`], ['--delay', `${-rand() * 20}s`], ['--sway', `${Math.round((rand() - 0.5) * 160)}px`]]) p.style.setProperty(k, val);
      stage.append(p);
    }
    document.body.append(stage);
  }

  /** After opening: the couple's photos fall onto a pile, like polaroids; skippable. */
  function photoIntro(photos, done) {
    const list = photos.slice(0, 5);
    if (!list.length || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return done();
    const skip = h('button', { type: 'button', class: 'intro-skip', text: 'រំលង ›' });
    const intro = h('div', { class: 'intro' }, skip);
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      intro.classList.add('done');
      setTimeout(() => intro.remove(), 700);
      done();
    };
    skip.addEventListener('click', finish);
    document.body.append(intro);
    list.forEach((src, i) => {
      setTimeout(() => {
        if (finished) return;
        const card = h('figure', { class: 'polaroid' }, h('img', { src, alt: '' }));
        const r = (i % 2 ? 1 : -1) * (3 + i * 2);
        for (const [k, val] of [['--r', `${r}deg`], ['--r0', `${-r * 3}deg`], ['--x', `${(i % 2 ? 1 : -1) * i * 6}px`], ['--y', `${-i * 4}px`]]) card.style.setProperty(k, val);
        intro.insertBefore(card, skip);
      }, i * 900);
    });
    setTimeout(finish, list.length * 900 + 1400);
  }

  // ---------- Photos, dress colours, gift QR codes, music ----------

  function galleryBlock(info) {
    const photos = info.photos?.gallery || [];
    if (!photos.length) return null;
    return section(
      'កម្រងរូបភាពរបស់យើង',
      h(
        'div',
        { class: 'gallery' },
        photos.map((src, i) => {
          const btn = h('button', { type: 'button', class: 'gallery-item', 'aria-label': `មើលរូបភាពទី${km(i + 1)}` }, h('img', { src, alt: '', loading: 'lazy', decoding: 'async' }));
          btn.addEventListener('click', () => openPhoto(photos, i));
          return btn;
        }),
      ),
    );
  }

  /** A photo full screen; tap the sides or use the arrow keys for the next one, Esc or ✕ to close. */
  function openPhoto(photos, start) {
    let i = start;
    const img = h('img', { alt: '' });
    const show = () => {
      img.src = photos[i];
      count.textContent = `${km(i + 1)} / ${km(photos.length)}`;
    };
    const count = h('span', { class: 'lightbox-count' });
    const close = h('button', { type: 'button', class: 'lightbox-close', 'aria-label': 'បិទ', text: '✕' });
    const prev = h('button', { type: 'button', class: 'lightbox-nav prev', 'aria-label': 'រូបមុន', text: '‹' });
    const next = h('button', { type: 'button', class: 'lightbox-nav next', 'aria-label': 'រូបបន្ទាប់', text: '›' });
    const box = h('div', { class: 'lightbox', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'រូបភាព' }, img, count, close, photos.length > 1 && prev, photos.length > 1 && next);
    const step = (d) => {
      i = (i + d + photos.length) % photos.length;
      show();
    };
    const onKey = (e) => {
      if (e.key === 'Escape') done();
      else if (e.key === 'ArrowLeft') step(-1);
      else if (e.key === 'ArrowRight') step(1);
    };
    const done = () => {
      document.removeEventListener('keydown', onKey);
      box.remove();
    };
    close.addEventListener('click', done);
    prev.addEventListener('click', () => step(-1));
    next.addEventListener('click', () => step(1));
    box.addEventListener('click', (e) => e.target === box && done());
    document.addEventListener('keydown', onKey);
    show();
    document.body.append(box);
    close.focus();
  }

  function dressBlock(info) {
    const colors = info.dressColors || [];
    if (!info.dressCode && !colors.length) return null;
    return section(
      'ពណ៌សម្លៀកបំពាក់',
      colors.length > 0 && h('div', { class: 'swatches', role: 'list' }, colors.map((c) => { const sw = h('span', { class: 'swatch', role: 'listitem', title: c, 'aria-label': `ពណ៌ ${c}` }); sw.style.background = c; return sw; })),
      info.dressCode && h('p', { class: 'pre', text: info.dressCode }),
    );
  }

  function giftBlock(info) {
    const codes = [info.gift?.khr && { key: 'khr', label: '៛ ប្រាក់រៀល', src: info.gift.khr }, info.gift?.usd && { key: 'usd', label: '$ ប្រាក់ដុល្លារ', src: info.gift.usd }].filter(Boolean);
    if (!codes.length && !info.giftNote) return null;
    if (!codes.length) return section('ចំណងដៃ', h('p', { class: 'pre', text: info.giftNote }));
    const img = h('img', { class: 'gift-qr', alt: 'QR សម្រាប់ជូនចំណងដៃ' });
    const download = h('a', { class: 'btn btn-outline', text: '⬇️ ទាញយក QR' });
    const tabs = codes.map((c) => h('button', { type: 'button', class: 'gift-tab', role: 'tab', text: c.label }));
    const choose = (n) => {
      img.src = codes[n].src;
      download.href = codes[n].src;
      download.setAttribute('download', `QR-ចំណងដៃ-${codes[n].key}`);
      tabs.forEach((t, j) => t.setAttribute('aria-selected', String(j === n)));
    };
    tabs.forEach((t, n) => t.addEventListener('click', () => choose(n)));
    choose(0);
    return section(
      'ចំណងដៃ',
      codes.length > 1 && h('div', { class: 'gift-tabs', role: 'tablist', 'aria-label': 'រូបិយប័ណ្ណ' }, tabs),
      h('div', { class: 'gift-card' }, img, h('p', { class: 'muted small', text: 'សូមស្កេនដោយកម្មវិធីធនាគារ (KHQR) ដើម្បីជូនចំណងដៃ' })),
      info.giftNote && h('p', { class: 'pre small', text: info.giftNote }),
      h('div', { class: 'actions' }, download),
    );
  }

  /** Background music: starts when the guest opens the invitation (a tap, so browsers allow it), with a pause button. */
  let music = null;
  function setupMusic(info) {
    if (!info.music || music) return;
    const audio = h('audio', { src: info.music, loop: true, preload: 'none' });
    const btn = h('button', { type: 'button', class: 'music-btn', hidden: true });
    const label = () => {
      const playing = !audio.paused;
      btn.textContent = playing ? '❚❚' : '♪';
      btn.setAttribute('aria-label', playing ? 'ផ្អាកតន្ត្រី' : 'ចាក់តន្ត្រី');
      btn.classList.toggle('playing', playing);
    };
    audio.addEventListener('play', label);
    audio.addEventListener('pause', label);
    btn.addEventListener('click', () => (audio.paused ? audio.play().catch(() => {}) : audio.pause()));
    label();
    document.body.append(audio, btn);
    music = { audio, btn };
  }

  function render(info) {
    const names = splitNames(info.coupleNames);
    const guestName = info.guest?.name || 'ភ្ញៀវកិត្តិយស';
    document.title = info.coupleNames ? `សិរីមង្គលអាពាហ៍ពិពាហ៍ ${names.filter(Boolean).join(' ♥ ')}` : 'សិរីមង្គលអាពាហ៍ពិពាហ៍';

    namesInto($('#cover-names'), names);
    $('#cover-names').classList.add('gold');
    $('#cover-title').classList.add('gold');
    setupMusic(info);
    $('#cover-date').textContent = formalDate(info.weddingDate);
    $('#cover-guest').textContent = guestName;

    const heroNames = h('div', { class: 'hero-names moul gold' });
    namesInto(heroNames, names);
    const blocks = [
      section(
        null,
        h('p', { class: 'hero-kicker moul gold', text: 'សិរីមង្គលអាពាហ៍ពិពាហ៍' }),
        ornament(),
        info.photos?.cover && h('figure', { class: 'polaroid hero-photo' }, h('img', { src: info.photos.cover, alt: 'រូបគូស្នេហ៍' })),
        heroNames,
        info.weddingDate && h('p', { class: 'date-formal', text: formalDate(info.weddingDate) }),
        info.lunarDate && h('p', { class: 'muted small', text: info.lunarDate }),
        info.ceremonyTime && h('p', { class: 'muted', text: `វេលាម៉ោង ${shortTime(info.ceremonyTime)}` }),
        info.venueName && h('p', { class: 'muted small', text: info.venueName }),
      ),
      section(null, h('p', { class: 'greeting' }, 'សូមគោរពអញ្ជើញ', h('strong', { text: guestName })), h('p', { class: 'invite-text', text: info.inviteText || DEFAULT_INVITE_TEXT })),
      countdownBlock(info),
      galleryBlock(info),
      programBlock(info),
      locationBlock(info),
      dressBlock(info),
      giftBlock(info),
      info.extraInfo && section('ព័ត៌មានបន្ថែម', h('p', { class: 'pre', text: info.extraInfo })),
      rsvpBlock(info),
      info.contactInfo && info.rsvpOpen && info.rsvpLink && section('ទំនាក់ទំនង', h('p', { class: 'pre', text: info.contactInfo })),
    ];
    blocks[0].classList.add('hero');
    lastPhotos = [info.photos?.cover, ...(info.photos?.gallery || [])].filter(Boolean);
    $('#invite').replaceChildren(
      h('article', { class: 'paper' }, blocks),
      h('footer', { class: 'thanks' }, h('span', { class: 'moul gold', text: 'សូមអរគុណ' }), 'វត្តមាន និងពរជ័យរបស់អ្នក គឺជាកិត្តិយសដ៏ធំធេងសម្រាប់គ្រួសារយើងខ្ញុំ។'),
    );
  }

  let lastPhotos = [];

  function openInvite() {
    const cover = $('#cover');
    const page = $('#invite');
    cover.classList.add('opened');
    page.hidden = true;
    if (music) {
      music.btn.hidden = false;
      music.audio.play().catch(() => {}); // a tap just happened, so the browser allows sound
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setTimeout(() => {
      cover.hidden = true;
      photoIntro(lastPhotos, () => {
        document.body.classList.remove('is-covered');
        page.hidden = false;
        page.classList.add('reveal');
        page.focus({ preventScroll: true });
      });
    }, reduced ? 0 : 900);
  }

  async function loadInvite() {
    const code = codeFromUrl();
    const res = await fetch(`/api/invite${code ? `/${encodeURIComponent(code)}` : ''}`, { headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(String(res.status));
    return res.json();
  }

  async function main() {
    const status = $('#cover-status');
    const openButton = $('#open-btn');
    try {
      render(await loadInvite());
    } catch (err) {
      status.textContent = err?.userMessage || 'មិនអាចបើកធៀបការបានទេ។ សូមពិនិត្យអ៊ីនធឺណិត ហើយព្យាយាមម្តងទៀត។';
      openButton.textContent = 'ព្យាយាមម្តងទៀត';
      openButton.disabled = false;
      openButton.addEventListener('click', () => window.location.reload(), { once: true });
      return;
    }
    status.textContent = '';
    openButton.disabled = false;
    openButton.addEventListener('click', openInvite, { once: true });
  }

  buildStage();
  main();
})();
