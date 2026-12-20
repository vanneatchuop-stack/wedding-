'use strict';

/* ផ្ទាំងគ្រប់គ្រងអាពាហ៍ពិពាហ៍ (wedding dashboard): a dependency-free single-page app, in Khmer.
   Guest-provided text is untrusted, so it only ever reaches the page through textContent (see h()). */

const S = {
  data: null,
  page: 'overview',
  filter: { q: '', status: 'all', side: 'all', group: 'all', sort: 'name' },
  compose: { audience: 'pending', text: '', rsvpButton: true },
  tableViews: new Set(),
  timer: null,
};

const STATUS = {
  attending: { label: 'មកចូលរួម', color: 'var(--series-1)' },
  declined: { label: 'មិនអាចមក', color: 'var(--series-2)' },
  pending: { label: 'មិនទាន់ឆ្លើយតប', color: 'var(--series-3)' },
};

/** Must match BUTTONS.both in src/texts.js: the bot stores this label as the guest's side. */
const BOTH_SIDES = 'ទាំងពីរខាង';
const SEATS_PER_TABLE = 10;

const PAGES = {
  overview: { title: 'ទិដ្ឋភាពទូទៅ', icon: 'grid', render: pageOverview, live: true },
  guests: { title: 'ភ្ញៀវ', icon: 'users', render: pageGuests, live: true },
  messages: { title: 'សារ', icon: 'message', render: pageMessages, live: true },
  checklist: { title: 'បញ្ជីការងារ', icon: 'check', render: pageChecklist },
  budget: { title: 'ថវិកា', icon: 'wallet', render: pageBudget },
  schedule: { title: 'កម្មវិធី', icon: 'clock', render: pageSchedule },
  settings: { title: 'ការកំណត់', icon: 'settings', render: pageSettings },
};

const ACTIVITY_ICONS = { rsvp: '💌', link: '🔗', broadcast: '📣', message: '💬', guest: '👤', admin: '🔔' };

/* ---------- DOM helpers ---------- */

const $ = (selector, root = document) => root.querySelector(selector);

function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  let value;
  if (props) {
    for (const [key, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (key === 'class') el.className = v;
      else if (key === 'text') el.textContent = v;
      else if (key === 'value') value = v;
      else if (key === 'checked') el.checked = true;
      else if (key === 'style') Object.assign(el.style, v);
      else if (key === 'dataset') Object.assign(el.dataset, v);
      else if (key.startsWith('on') && typeof v === 'function') el.addEventListener(key.slice(2), v);
      else el.setAttribute(key, v === true ? '' : String(v));
    }
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false || kid === '') continue;
    el.append(kid instanceof Node ? kid : String(kid));
  }
  if (value !== undefined) el.value = value; // after children, so <select> options exist
  return el;
}

const ICONS = {
  grid: ['M3 3h7v7H3z', 'M14 3h7v7h-7z', 'M14 14h7v7h-7z', 'M3 14h7v7H3z'],
  users: ['M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2', 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M23 21v-2a4 4 0 0 0-3-3.87', 'M16 3.13a4 4 0 0 1 0 7.75'],
  message: ['M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z'],
  check: ['M9 11l3 3L22 4', 'M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11'],
  wallet: ['M12 1v22', 'M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6'],
  clock: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M12 6v6l4 2'],
  settings: ['M4 21v-7', 'M4 10V3', 'M12 21v-9', 'M12 8V3', 'M20 21v-5', 'M20 12V3', 'M1 14h6', 'M9 8h6', 'M17 16h6'],
  edit: ['M12 20h9', 'M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z'],
  trash: ['M3 6h18', 'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6', 'M10 11v6', 'M14 11v6', 'M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2'],
  send: ['M22 2L11 13', 'M22 2l-7 20-4-9-9-4z'],
  copy: ['M20 9h-9a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2z', 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1'],
  plus: ['M12 5v14', 'M5 12h14'],
  download: ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'M7 10l5 5 5-5', 'M12 15V3'],
  x: ['M18 6L6 18', 'M6 6l12 12'],
  eye: ['M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'],
  qr: ['M3 3h7v7H3z', 'M14 3h7v7h-7z', 'M3 14h7v7H3z', 'M14 14h3v3h-3z', 'M20 14v1', 'M14 20h1', 'M18 18h3v3h-3z'],
};

function icon(name) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: 'icon' })) {
    svg.setAttribute(k, v);
  }
  for (const d of ICONS[name] || []) {
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

function button(label, onclick, { variant = '', small = false, iconName = '', className = '', type = 'button', title } = {}) {
  const cls = ['btn', variant && `btn-${variant}`, small && 'btn-sm', className].filter(Boolean).join(' ');
  return h('button', { class: cls, type, title, onclick }, iconName && icon(iconName), label && h('span', { text: label }));
}

const linkButton = (label, href, iconName) =>
  h('a', { class: 'btn btn-sm', href, target: '_blank', rel: 'noopener' }, iconName && icon(iconName), h('span', { text: label }));

const iconButton = (name, label, onclick) =>
  h('button', { class: 'btn btn-ghost btn-sm btn-icon', type: 'button', title: label, 'aria-label': label, onclick }, icon(name));

function field(label, control, { hint, span } = {}) {
  return h('label', { class: `field${span ? ' span-2' : ''}` }, h('span', { text: label }), control, hint && h('small', { text: hint }));
}
const input = (props) => h('input', { class: 'input', ...props });
const textarea = (props) => h('textarea', { class: 'input', rows: 3, ...props });
const select = (name, options, value, props = {}) =>
  h('select', { class: 'input', name, ...props, value }, options.map(([v, label]) => h('option', { value: v, text: label })));
const check = (name, checked, label, hint) =>
  h('label', { class: 'check' }, h('input', { type: 'checkbox', name, checked }), h('span', null, label, hint && h('small', { text: hint })));
const empty = (text) => h('div', { class: 'empty', text });

function cardHead(title, subtitle, ...actions) {
  const acts = actions.filter(Boolean);
  return h('div', { class: 'card-head' }, h('div', null, h('h2', { text: title }), subtitle && h('p', { text: subtitle })), acts.length > 0 && h('div', { class: 'row-wrap' }, acts));
}

function formValues(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    out[el.name] = el.type === 'checkbox' ? el.checked : el.value;
  }
  return out;
}

/* ---------- Formatting ----------
   The dashboard shows numbers with Latin digits (easy to scan in tables and charts).
   Text that guests read (invitations, message templates) uses Khmer numerals, like a printed invitation. */

const KM_MONTHS = ['មករា', 'កុម្ភៈ', 'មីនា', 'មេសា', 'ឧសភា', 'មិថុនា', 'កក្កដា', 'សីហា', 'កញ្ញា', 'តុលា', 'វិច្ឆិកា', 'ធ្នូ'];
const KM_DAYS = ['អាទិត្យ', 'ច័ន្ទ', 'អង្គារ', 'ពុធ', 'ព្រហស្បតិ៍', 'សុក្រ', 'សៅរ៍'];
const khmerDigits = (value) => String(value).replace(/\d/g, (d) => '០១២៣៤៥៦៧៨៩'[d]);

const fmtInt = (n) => Math.round(Number(n) || 0).toLocaleString('en-US');
const pct = (part, whole) => (whole ? `${Math.round((part / whole) * 100)}%` : '0%');
const truncate = (text, n) => (text.length > n ? `${text.slice(0, n - 1)}…` : text);
const unique = (items) => [...new Set(items)];
const byKhmer = (a, b) => String(a).localeCompare(String(b), 'km');
// Sort people by name, not by title: "លោក ហេង …" files under ហ, like a printed guest list.
const HONORIFIC = /^(?:ឯកឧត្តម|លោកជំទាវ|អ្នកឧកញ៉ា|ឧកញ៉ា|លោកស្រី|លោកយាយ|លោកតា|លោកគ្រូ|អ្នកគ្រូ|អ្នកស្រី|កញ្ញា|លោក)\s+/;
const sortName = (name) => String(name || '').replace(HONORIFIC, '');
/** Meal choices are shown only when guests are asked for them, or some have already chosen. */
const showsMeals = (d) => d.settings.askMeal || d.guests.some((g) => g.meals?.length);

function fmtMoney(n) {
  const v = Number(n) || 0;
  const currency = S.data?.settings.currency ?? '$';
  const digits = Number.isInteger(v) ? 0 : 2;
  const amount = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: 2 });
  const sign = v < 0 ? '−' : '';
  return currency === '៛' ? `${sign}${amount}៛` : `${sign}${currency}${amount}`; // riel goes after the amount
}

function parseDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

/** short: 13 មេសា · medium: 13 មេសា 2027 · long: ថ្ងៃអង្គារ 13 មេសា 2027 */
function fmtDate(s, style = 'medium') {
  const d = parseDate(s);
  if (!d) return '';
  const dayMonth = `${d.getDate()} ${KM_MONTHS[d.getMonth()]}`;
  if (style === 'short') return dayMonth;
  if (style === 'long') return `ថ្ងៃ${KM_DAYS[d.getDay()]} ${dayMonth} ${d.getFullYear()}`;
  return `${dayMonth} ${d.getFullYear()}`;
}

/** For guests: ថ្ងៃអង្គារ ទី១៣ ខែមេសា ឆ្នាំ២០២៧ */
function fmtDateFormal(s) {
  const d = parseDate(s);
  if (!d) return '';
  return `ថ្ងៃ${KM_DAYS[d.getDay()]} ទី${khmerDigits(String(d.getDate()).padStart(2, '0'))} ខែ${KM_MONTHS[d.getMonth()]} ឆ្នាំ${khmerDigits(d.getFullYear())}`;
}

const dayPeriod = (hour) => (hour < 5 ? 'យប់' : hour < 12 ? 'ព្រឹក' : hour < 13 ? 'ថ្ងៃត្រង់' : hour < 17 ? 'រសៀល' : hour < 19 ? 'ល្ងាច' : 'យប់');

/** 16:00 → 4:00 រសៀល */
function fmtTime(s) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s || '');
  if (!m) return s || '';
  const hour = Number(m[1]);
  return `${hour % 12 || 12}:${m[2]} ${dayPeriod(hour)}`;
}

/** For guests: ម៉ោង ៤:០០ រសៀល */
const fmtTimeFormal = (s) => (/^\d{1,2}:\d{2}$/.test(s || '') ? `ម៉ោង ${khmerDigits(fmtTime(s))}` : '');

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function daysUntil(s) {
  const d = parseDate(s);
  if (!d) return null;
  const now = new Date();
  return Math.round((d - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
}

function fmtRelative(iso) {
  const t = Date.parse(iso);
  if (!t) return '';
  const sec = Math.round((Date.now() - t) / 1000);
  if (sec < 45) return 'អម្បាញ់មិញ';
  const min = Math.round(sec / 60);
  if (min < 60) return `${min} នាទីមុន`;
  const hours = Math.round(min / 60);
  if (hours < 24) return `${hours} ម៉ោងមុន`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} ថ្ងៃមុន`;
  const d = new Date(t);
  return `${d.getDate()} ${KM_MONTHS[d.getMonth()]}`;
}

/* ---------- API, toast, clipboard ---------- */

async function api(method, url, body) {
  const options = { method, headers: {}, credentials: 'same-origin' };
  if (body !== undefined) {
    options.headers['content-type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  const res = await fetch(url, options);
  const payload = (res.headers.get('content-type') || '').includes('application/json') ? await res.json() : null;
  if (res.status === 401 && url !== '/api/login') {
    showLogin();
    throw new Error('សូមចូលម្តងទៀត។');
  }
  if (!res.ok) throw new Error(payload?.error || `សំណើមិនបានសម្រេច (${res.status})`);
  return payload;
}

let toastTimer;
function toast(message, isError = false) {
  const el = $('#toast');
  el.textContent = message;
  el.className = `toast${isError ? ' error' : ''}`;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, isError ? 5000 : 2600);
}

async function copyText(text, message = 'បានចម្លង') {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = h('textarea', { style: { position: 'fixed', opacity: '0' } });
    area.value = text;
    document.body.append(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  }
  toast(message);
}

/* ---------- Modal ---------- */

let modal = null;

function openModal({ title, body, footer, onSubmit }) {
  closeModal();
  const form = h(
    'form',
    { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'modal-title' },
    h('header', null, h('h2', { id: 'modal-title', text: title }), iconButton('x', 'បិទ', closeModal)),
    h('div', { class: 'modal-body' }, body),
    footer && h('footer', null, footer),
  );
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!onSubmit) return;
    const submit = form.querySelector('[type="submit"]');
    if (submit) submit.disabled = true;
    try {
      await onSubmit(form);
    } catch (err) {
      toast(err.message, true);
    } finally {
      if (submit) submit.disabled = false;
    }
  });
  const backdrop = h('div', { class: 'modal-backdrop' }, form);
  backdrop.addEventListener('mousedown', (event) => {
    if (event.target === backdrop) closeModal();
  });
  $('#modal-root').append(backdrop);
  modal = { backdrop, previousFocus: document.activeElement };
  (form.querySelector('.modal-body input:not([type="checkbox"]), .modal-body textarea, .modal-body select') || form).focus();
}

function closeModal() {
  if (!modal) return;
  const { backdrop, previousFocus } = modal;
  modal = null;
  backdrop.remove();
  if (previousFocus && document.contains(previousFocus)) previousFocus.focus();
}

/**
 * A yes/no question inside the page. The browser's own confirm() shows its buttons in the browser's
 * language and is blocked in some embedded viewers. It opens above any dialog that is already open.
 */
let asking = null;
function ask(message, { ok = 'បាទ/ចាស', danger = false } = {}) {
  asking?.finish(false);
  return new Promise((resolve) => {
    const previousFocus = document.activeElement;
    const self = {};
    const yes = h('button', { class: 'btn btn-primary', type: 'button', text: ok, onclick: () => self.finish(true) });
    const backdrop = h(
      'div',
      { class: 'modal-backdrop ask-backdrop' },
      h(
        'div',
        { class: 'modal modal-ask', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'ask-text' },
        h('div', { class: 'modal-body' }, h('p', { id: 'ask-text', class: danger ? 'ask-danger' : null, text: message })),
        h('footer', null, h('span', { class: 'spacer' }), button('បោះបង់', () => self.finish(false), { variant: 'ghost' }), yes),
      ),
    );
    self.finish = (answer) => {
      if (asking !== self) return;
      asking = null;
      backdrop.remove();
      if (previousFocus && document.contains(previousFocus)) previousFocus.focus();
      resolve(answer);
    };
    backdrop.addEventListener('mousedown', (event) => {
      if (event.target === backdrop) self.finish(false);
    });
    asking = self;
    $('#modal-root').append(backdrop);
    yes.focus();
  });
}

const modalFooter = (submitLabel, ...left) => [
  ...left,
  h('span', { class: 'spacer' }),
  button('បោះបង់', closeModal, { variant: 'ghost' }),
  h('button', { class: 'btn btn-primary', type: 'submit', text: submitLabel }),
];

/* ---------- Charts (validated palette, hover + keyboard tooltips, table view) ---------- */

function showTip(x, y, value, label) {
  const el = $('#tooltip');
  el.replaceChildren(h('strong', { text: value }), h('span', { text: label }));
  el.hidden = false;
  const r = el.getBoundingClientRect();
  let left = x + 14;
  let top = y - r.height - 10;
  if (left + r.width > window.innerWidth - 8) left = x - r.width - 14;
  if (top < 8) top = y + 18;
  el.style.left = `${Math.max(8, left)}px`;
  el.style.top = `${top}px`;
}
const hideTip = () => {
  $('#tooltip').hidden = true;
};

function tip(el, get) {
  el.addEventListener('pointermove', (event) => showTip(event.clientX, event.clientY, ...get()));
  el.addEventListener('pointerleave', hideTip);
  el.addEventListener('focus', () => {
    const r = el.getBoundingClientRect();
    showTip(r.left + Math.min(r.width / 2, 120), r.top, ...get());
  });
  el.addEventListener('blur', hideTip);
}

function dataTable(head, rows, numeric = []) {
  return h(
    'div',
    { class: 'table-wrap' },
    h(
      'table',
      { class: 'table' },
      h('thead', null, h('tr', null, head.map((text, i) => h('th', { scope: 'col', class: numeric.includes(i) ? 'num' : null, text })))),
      h('tbody', null, rows.map((row) => h('tr', null, row.map((cell, i) => h(i === 0 ? 'th' : 'td', { scope: i === 0 ? 'row' : null, class: numeric.includes(i) ? 'num' : null, text: cell }))))),
    ),
  );
}

/** A chart card with a Chart/Table toggle: every chart has an accessible table twin. */
function chartCard({ id, title, subtitle, chart, table, footer }) {
  const showTable = S.tableViews.has(id);
  const tableEl = dataTable(table.head, table.rows, table.numeric);
  chart.hidden = showTable;
  tableEl.hidden = !showTable;
  const toggle = h('button', {
    class: 'btn btn-ghost btn-sm',
    type: 'button',
    'aria-pressed': String(showTable),
    text: showTable ? 'ក្រាហ្វ' : 'តារាង',
    onclick: () => {
      const toTable = !chart.hidden;
      chart.hidden = toTable;
      tableEl.hidden = !toTable;
      toggle.textContent = toTable ? 'ក្រាហ្វ' : 'តារាង';
      toggle.setAttribute('aria-pressed', String(toTable));
      if (toTable) S.tableViews.add(id);
      else {
        S.tableViews.delete(id);
        fitSegLabels(chart);
      }
    },
  });
  return h('section', { class: 'card' }, cardHead(title, subtitle, table.rows.length ? toggle : null), chart, tableEl, footer);
}

/** One whole split into parts: tall segmented bar with shares printed where they fit. */
function segmentedBar(parts, total) {
  const bar = h('div', {
    class: 'seg-bar',
    role: 'group',
    'aria-label': parts.map((p) => `${p.label}: ${fmtInt(p.value)} (${pct(p.value, total)})`).join(', '),
  });
  for (const p of parts) {
    if (!p.value) continue;
    const block = h(
      'div',
      { class: 'seg-block', tabindex: '0', 'aria-label': `${p.label}: ${fmtInt(p.value)}, ${pct(p.value, total)}`, style: { flexGrow: String(p.value), background: p.color } },
      h('span', { class: 'seg-label', text: pct(p.value, total) }),
    );
    tip(block, () => [`${fmtInt(p.value)} · ${pct(p.value, total)}`, p.label]);
    bar.append(block);
  }
  const legend = h('ul', { class: 'legend' }, parts.map((p) => h('li', null, h('span', { class: 'swatch', style: { background: p.color } }), h('span', { text: p.label }))));
  return h('div', null, bar, legend);
}

/** Hide any in-bar label that does not fit inside its block (never clip text). */
function fitSegLabels(root = document) {
  for (const block of root.querySelectorAll('.seg-block')) {
    const label = block.querySelector('.seg-label');
    if (!label) continue;
    label.hidden = false;
    if (label.offsetWidth + 16 > block.clientWidth) label.hidden = true;
  }
}

/** Ranked horizontal bars, one hue, largest first, value at the tip. */
function rankedBars(items, emptyText, describe = (v) => fmtInt(v)) {
  if (!items.length) return empty(emptyText);
  const max = Math.max(...items.map((i) => i.value), 1);
  const total = items.reduce((n, i) => n + i.value, 0);
  return h(
    'div',
    { class: 'bars' },
    [...items]
      .sort((a, b) => b.value - a.value)
      .map((item) => {
        const row = h(
          'div',
          { class: 'bar-row', tabindex: '0', 'aria-label': `${item.label}: ${describe(item.value)}` },
          h('span', { class: 'bar-label', text: item.label, title: item.label }),
          h('span', { class: 'bar-track' }, h('span', { class: 'bar-fill', style: { width: `calc((100% - 3.5em) * ${item.value / max})` } }), h('span', { class: 'bar-value', text: fmtInt(item.value) })),
        );
        tip(row, () => [describe(item.value), `${item.label} · ${pct(item.value, total)}`]);
        return row;
      }),
  );
}

function meterRow({ label, valueText, ratio, severity = '', note }) {
  const clamped = Math.max(0, Math.min(1, ratio || 0));
  return h(
    'div',
    { class: 'meter' },
    h('div', { class: 'meter-head' }, h('span', { class: 'meter-label', text: label }), h('span', { class: 'meter-value', text: valueText })),
    h(
      'div',
      { class: 'meter-track', role: 'progressbar', 'aria-label': label, 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(clamped * 100)), 'aria-valuetext': valueText },
      h('div', { class: `meter-fill ${severity}`, style: { width: `${clamped * 100}%` } }),
    ),
    note && h('div', { class: 'meter-note' }, note),
  );
}

const severityFor = (ratio) => (ratio > 1 ? 'critical' : ratio > 0.9 ? 'warning' : '');

/** Label for the budget meter's warning and critical colors, so its state never relies on color alone. */
function budgetNote(projected, total) {
  if (!(total > 0)) return null;
  if (projected > total) return statusNote('critical', `លើសថវិកា ${fmtMoney(projected - total)}`);
  if (projected > total * 0.9) return statusNote('warning', `ជិតដល់កម្រិតថវិកា · នៅសល់ ${fmtMoney(total - projected)}`);
  return null;
}

/** Status always ships as icon + label, never color alone. */
function statusNote(kind, text) {
  const glyph = { critical: '⚠', warning: '●', ok: '✓' }[kind] || '•';
  return h('span', { class: 'pill' }, h('span', { class: `status-icon ${kind}`, 'aria-hidden': 'true', text: glyph }), h('span', { text }));
}

const statusBadge = (status) => {
  const s = STATUS[status] || STATUS.pending;
  return h('span', { class: 'badge' }, h('span', { class: 'dot', style: { background: s.color } }), s.label);
};

function tile(label, value, sub) {
  return h('div', { class: 'tile' }, h('div', { class: 'tile-label', text: label }), h('div', { class: 'tile-value', text: value }), sub && h('div', { class: 'tile-sub' }, sub));
}

/* ---------- Shared bits ---------- */

const inviteLinkFor = (g, d) => (d.bot.username ? `https://t.me/${d.bot.username}?start=${g.inviteCode}` : '');

/** The web invitation (ធៀបការ): personal when given a code, otherwise the one for everyone. */
function invitePage(code = '') {
  if (window.WEDDING_DEMO) return new URL(`invite.html${code ? `#${code}` : ''}`, window.location.href).href;
  return `${window.location.origin}/i${code ? `/${code}` : ''}`;
}

function inviteMessage(g, d) {
  const st = d.settings;
  const couple = st.coupleNames ? `របស់ ${st.coupleNames}` : 'របស់យើងខ្ញុំ';
  const when = st.weddingDate ? ` នា${fmtDateFormal(st.weddingDate)}` : '';
  return `សួស្តី ${g.name}! 💍\nយើងខ្ញុំមានកិត្តិយសសូមគោរពអញ្ជើញ ចូលរួមពិធីមង្គលអាពាហ៍ពិពាហ៍${couple}${when}។\nសូមបើកធៀបការ និងឆ្លើយតបនៅទីនេះ៖ ${invitePage(g.inviteCode)}`;
}

/** A QR code of a link: to print on paper invitations, or to show on a screen at the venue. */
const QR_COLOR = '#2b1a1f';

function openQr(title, url, fileName) {
  if (!window.WeddingQR) return toast('មិនអាចបង្កើត QR code បានទេ', true);
  return openModal({
    title,
    body: h(
      'div',
      { class: 'qr-box' },
      window.WeddingQR.svg(url, { label: `QR code៖ ${url}`, color: QR_COLOR }),
      h('p', { class: 'link-text muted small', text: url }),
      h('p', { class: 'muted small', text: 'ស្កេនដោយកាមេរ៉ាទូរស័ព្ទ ដើម្បីបើកតំណ។ ទាញយកជា PNG ដើម្បីបោះពុម្ពលើធៀបក្រដាស ឬផ្ញើជារូបភាព។' }),
    ),
    footer: [
      button('ចម្លងតំណ', () => copyText(url, 'បានចម្លងតំណ'), { iconName: 'copy' }),
      button('ទាញយក PNG', () => downloadQr(url, fileName), { variant: 'primary', iconName: 'download' }),
    ],
  });
}

function downloadQr(url, fileName) {
  const link = h('a', { href: window.WeddingQR.png(url, { size: 1200, color: QR_COLOR }), download: `${fileName.replace(/[\\/:*?"<>|]+/g, '-')}.png` });
  document.body.append(link);
  link.click();
  link.remove();
}

const qrButton = (title, url, fileName) => button('QR', () => openQr(title, url, fileName), { small: true, iconName: 'qr', title: 'បង្ហាញ QR code' });

function summarizeMeals(meals) {
  const counts = new Map();
  for (const meal of meals || []) counts.set(meal, (counts.get(meal) || 0) + 1);
  return [...counts].map(([meal, n]) => (n > 1 ? `${n}× ${meal}` : meal)).join(', ');
}

function dueChip(task, today) {
  if (!task.due) return null;
  const label = fmtDate(task.due, 'short');
  if (!task.done && task.due < today) return h('span', { class: 'chip-due' }, statusNote('critical', `ហួសកំណត់ · ${label}`));
  if (!task.done && daysUntil(task.due) <= 14) return h('span', { class: 'chip-due' }, statusNote('warning', `ជិតដល់កំណត់ · ${label}`));
  return h('span', { class: 'chip-due', text: `កំណត់ ${label}` });
}

function wishList(guests) {
  return h(
    'div',
    { class: 'wishes' },
    guests.map((g) => h('div', { class: 'wish' }, h('p', { text: g.message }), h('div', { class: 'cell-sub', text: `— ${g.name}${g.updatedAt ? ` · ${fmtRelative(g.updatedAt)}` : ''}` }))),
  );
}

const byUpdatedDesc = (a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));

function botLabel(bot) {
  return { online: 'បូតកំពុងដំណើរការ', starting: 'បូតកំពុងចាប់ផ្តើម…', error: 'បូតមិនដំណើរការ', disabled: 'មិនទាន់រៀបចំបូត' }[bot.status] || 'បូតមិនដំណើរការ';
}
function botColor(bot) {
  return { online: 'var(--good)', starting: 'var(--warning)', error: 'var(--critical)' }[bot.status] || 'var(--baseline)';
}

async function saveItem(kind, id, patch) {
  try {
    await api('PUT', `/api/${kind}/${id}`, patch);
  } catch (err) {
    toast(err.message, true);
  }
  await load();
}

async function removeItem(kind, id, label) {
  if (!(await ask(`លុប “${label}”?`, { ok: 'លុប', danger: true }))) return;
  try {
    await api('DELETE', `/api/${kind}/${id}`);
    toast('បានលុប');
  } catch (err) {
    toast(err.message, true);
  }
  await load();
}

async function saveSettings(patch) {
  try {
    await api('PUT', '/api/settings', patch);
    toast('បានរក្សាទុកការកំណត់');
    await load();
  } catch (err) {
    toast(err.message, true);
  }
}

/* ---------- Page: Overview ---------- */

function pageOverview(d) {
  const s = d.stats;
  const st = d.settings;
  const total = s.parties;

  const hero = h(
    'section',
    { class: 'card hero' },
    h('div', { class: 'hero-label', text: 'ភ្ញៀវមកចូលរួម (នាក់)' }),
    h('div', { class: 'hero-value', text: fmtInt(s.attendingPeople) }),
    h('div', {
      class: 'hero-sub',
      text: total
        ? `${fmtInt(s.attendingParties)} ការអញ្ជើញបានឆ្លើយថាមក · ${fmtInt(s.pendingParties)} មិនទាន់ឆ្លើយតប`
        : 'បន្ថែមភ្ញៀវ ឬចែករំលែកតំណធៀបការ ដើម្បីចាប់ផ្តើមទទួលការឆ្លើយតប។',
    }),
  );

  const days = s.daysToGo;
  const tiles = h(
    'div',
    { class: 'kpis' },
    tile('ការអញ្ជើញ', fmtInt(total), `${fmtInt(s.linked)} បានបើកបូត`),
    tile('បានឆ្លើយតប', fmtInt(s.respondedParties), total ? `${pct(s.respondedParties, total)} នៃការអញ្ជើញ` : 'មិនទាន់មានការអញ្ជើញ'),
    tile('មិនអាចមក', fmtInt(s.declinedParties), total ? `${pct(s.declinedParties, total)} នៃការអញ្ជើញ` : 'មិនទាន់មានការអញ្ជើញ'),
    tile('ថ្ងៃនៅសល់', days == null ? '—' : days < 0 ? 'រៀបការហើយ!' : fmtInt(days), st.weddingDate ? fmtDate(st.weddingDate, 'long') : 'កំណត់ថ្ងៃរៀបការ ក្នុងការកំណត់'),
  );

  const parts = ['attending', 'declined', 'pending'].map((key) => ({ key, label: STATUS[key].label, color: STATUS[key].color, value: s[`${key}Parties`] }));
  const rsvpCard = chartCard({
    id: 'rsvp',
    title: 'ការឆ្លើយតប',
    subtitle: total ? `ចែកតាមស្ថានភាព · ${fmtInt(total)} ការអញ្ជើញ` : 'មិនទាន់មានការអញ្ជើញ',
    chart: total ? segmentedBar(parts, total) : empty('ភ្ញៀវនឹងបង្ហាញនៅទីនេះ ពេលអ្នកបន្ថែមពួកគេ ឬពួកគេឆ្លើយតបតាម Telegram។'),
    table: { head: ['ស្ថានភាព', 'ការអញ្ជើញ', 'ភាគរយ'], rows: total ? parts.map((p) => [p.label, fmtInt(p.value), pct(p.value, total)]) : [], numeric: [1, 2] },
  });

  const mealTotal = s.meals.reduce((n, m) => n + m.value, 0);
  const mealsCard = chartCard({
    id: 'meals',
    title: 'ជម្រើសម្ហូប',
    subtitle: mealTotal ? `${fmtInt(mealTotal)} ចាន ដែលភ្ញៀវមកចូលរួមបានជ្រើសរើស` : 'ពីភ្ញៀវដែលមកចូលរួម',
    chart: rankedBars(s.meals, 'ជម្រើសម្ហូបនឹងបង្ហាញនៅទីនេះ ពេលភ្ញៀវឆ្លើយតប។', (v) => `${fmtInt(v)} ចាន`),
    table: { head: ['ម្ហូប', 'ចំនួន'], rows: s.meals.map((m) => [m.label, fmtInt(m.value)]), numeric: [1] },
    footer: s.dietaryCount ? h('p', { class: 'muted small', text: `🥗 ${fmtInt(s.dietaryCount)} ការអញ្ជើញ មានតម្រូវការអាហារពិសេស ឬអាឡែហ្ស៊ី — សូមមើលទំព័រភ្ញៀវ។` }) : null,
  });

  // Khmer receptions are usually set tables of ten, so the table count is what the venue needs.
  const seated = d.guests.filter((g) => g.status === 'attending' && g.table).length;
  const tablesCard = h(
    'section',
    { class: 'card' },
    cardHead('តុភ្ញៀវ', `គិត ${SEATS_PER_TABLE} នាក់ ក្នុងមួយតុ`, h('a', { class: 'btn btn-ghost btn-sm', href: '#guests', text: 'ភ្ញៀវ' })),
    h(
      'div',
      { class: 'stat-pair' },
      h('div', null, h('div', { class: 'tile-label', text: 'តុដែលត្រូវការ' }), h('div', { class: 'tile-value', text: fmtInt(Math.ceil(s.attendingPeople / SEATS_PER_TABLE)) }), h('div', { class: 'tile-sub', text: `សម្រាប់ ${fmtInt(s.attendingPeople)} នាក់ ដែលបានបញ្ជាក់` })),
      h('div', null, h('div', { class: 'tile-label', text: 'បានកំណត់តុ' }), h('div', { class: 'tile-value', text: `${fmtInt(seated)} / ${fmtInt(s.attendingParties)}` }), h('div', { class: 'tile-sub', text: 'ការអញ្ជើញដែលមកចូលរួម' })),
    ),
    s.pendingParties > 0 ? h('p', { class: 'muted small', text: `នៅមាន ${fmtInt(s.pendingParties)} ការអញ្ជើញ មិនទាន់ឆ្លើយតប — ចំនួនតុអាចកើនឡើង។` }) : null,
  );
  // Meal choices only matter when guests are asked for them (Settings → ការឆ្លើយតប).
  const showMeals = st.askMeal || s.meals.length > 0;

  const sidesCard = chartCard({
    id: 'sides',
    title: 'ភ្ញៀវតាមខាង',
    subtitle: 'ចំនួននាក់ រួមទាំងអ្នកមកជាមួយ',
    chart: rankedBars(s.sides, 'មិនទាន់មានភ្ញៀវមកចូលរួម។', (v) => `${fmtInt(v)} នាក់`),
    table: { head: ['ខាង', 'ចំនួននាក់'], rows: s.sides.map((x) => [x.label, fmtInt(x.value)]), numeric: [1] },
  });

  const b = s.budget;
  const budgetRatio = b.total > 0 ? b.projected / b.total : 0;
  const planning = h(
    'section',
    { class: 'card' },
    cardHead('ការរៀបចំ', `នៅសល់ ${fmtInt(s.tasksTotal - s.tasksDone)} ការងារ`, h('a', { class: 'btn btn-ghost btn-sm', href: '#checklist', text: 'បញ្ជីការងារ' })),
    h(
      'div',
      { class: 'meters' },
      meterRow({ label: 'បញ្ជីការងារ', valueText: `រួចរាល់ ${fmtInt(s.tasksDone)} / ${fmtInt(s.tasksTotal)}`, ratio: s.tasksTotal ? s.tasksDone / s.tasksTotal : 0 }),
      b.total > 0
        ? meterRow({
            label: 'ថវិកា',
            valueText: `គ្រោងចំណាយ ${fmtMoney(b.projected)} / ${fmtMoney(b.total)}`,
            ratio: budgetRatio,
            severity: severityFor(budgetRatio),
            note: budgetNote(b.projected, b.total),
          })
        : meterRow({ label: 'ថវិកា', valueText: `គ្រោងចំណាយ ${fmtMoney(b.projected)} · មិនទាន់កំណត់ថវិកាសរុប`, ratio: 0 }),
    ),
    nextTasks(d),
  );

  const activity = h(
    'section',
    { class: 'card' },
    cardHead('សកម្មភាពថ្មីៗ'),
    d.activity.length
      ? h(
          'ul',
          { class: 'list' },
          d.activity.slice(0, 8).map((a) =>
            h('li', null, h('span', { class: 'list-icon', 'aria-hidden': 'true', text: ACTIVITY_ICONS[a.type] || '•' }), h('div', { class: 'grow' }, h('div', { text: a.text }), h('div', { class: 'cell-sub', text: fmtRelative(a.at) }))),
          ),
        )
      : empty('មិនទាន់មានទេ។ ការឆ្លើយតប និងការផ្លាស់ប្តូរថ្មីៗ នឹងបង្ហាញនៅទីនេះ។'),
  );

  const wishes = d.guests.filter((g) => g.message).sort(byUpdatedDesc);
  const wishesCard = h(
    'section',
    { class: 'card' },
    cardHead('ពាក្យជូនពរពីភ្ញៀវ', wishes.length ? `${fmtInt(wishes.length)} សារ` : null, wishes.length > 3 && h('a', { class: 'btn btn-ghost btn-sm', href: '#messages', text: 'មើលទាំងអស់' })),
    wishes.length ? wishList(wishes.slice(0, 3)) : empty('ពាក្យជូនពរដែលភ្ញៀវផ្ញើមកជាមួយការឆ្លើយតប នឹងបង្ហាញនៅទីនេះ។'),
  );

  const thirdCard = showMeals ? mealsCard : tablesCard;
  [rsvpCard, planning, thirdCard, sidesCard, activity, wishesCard].forEach((card, i) => {
    card.style.order = String(i);
  });
  return {
    body: h(
      'div',
      { class: 'content' },
      h('div', { class: 'overview-top' }, hero, tiles),
      // Two independent columns, so a short card never leaves a gap beside a tall one.
      // On narrow screens the columns dissolve and `order` restores the reading order.
      h(
        'div',
        { class: 'grid grid-2 grid-start' },
        h('div', { class: 'stack' }, rsvpCard, thirdCard, activity),
        h('div', { class: 'stack' }, planning, sidesCard, wishesCard),
      ),
    ),
  };
}

function nextTasks(d) {
  const order = new Map(d.timeframes.map((tf, i) => [tf, i]));
  const open = d.tasks
    .filter((t) => !t.done)
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || (order.get(a.timeframe) ?? 99) - (order.get(b.timeframe) ?? 99))
    .slice(0, 4);
  if (!open.length) return h('p', { class: 'muted small', text: 'ការងារទាំងអស់រួចរាល់ហើយ — សូមរីករាយ! 🎉' });
  const today = todayStr();
  return h(
    'div',
    null,
    h('h3', { class: 'subhead', text: 'ការងារបន្ទាប់' }),
    h('ul', { class: 'list tasks' }, open.map((t) => h('li', null, h('div', { class: 'grow' }, h('div', { class: 'task-title', text: t.title }), h('div', { class: 'cell-sub', text: t.timeframe })), dueChip(t, today)))),
  );
}

/* ---------- Page: Guests ---------- */

function filterGuests(guests) {
  const f = S.filter;
  const q = f.q.trim().toLowerCase();
  const list = guests.filter(
    (g) =>
      (f.status === 'all' || g.status === f.status) &&
      (f.side === 'all' || (g.side || '') === f.side) &&
      (f.group === 'all' || (g.group || '') === f.group) &&
      (!q || [g.name, g.phone, g.group, g.table, g.side, g.telegramUsername, g.telegramName, g.dietary, ...(g.companions || [])].some((v) => String(v || '').toLowerCase().includes(q))),
  );
  const byName = (a, b) => byKhmer(sortName(a.name), sortName(b.name)) || byKhmer(a.name, b.name);
  const sorters = {
    name: byName,
    recent: (a, b) => String(b.respondedAt || '').localeCompare(String(a.respondedAt || '')) || byName(a, b),
    table: (a, b) => (a.table || '￿').localeCompare(b.table || '￿', undefined, { numeric: true }) || byName(a, b),
    status: (a, b) => Object.keys(STATUS).indexOf(a.status) - Object.keys(STATUS).indexOf(b.status) || byName(a, b),
  };
  return list.sort(sorters[f.sort] || byName);
}

function telegramCell(g) {
  if (g.telegramId) {
    if (g.telegramBlocked) return statusNote('warning', 'បានប្លុកបូត');
    return statusNote('ok', g.telegramUsername ? `@${g.telegramUsername}` : g.telegramName || 'បានភ្ជាប់');
  }
  return button('ចម្លងការអញ្ជើញ', () => copyText(inviteMessage(g, S.data), 'បានចម្លងការអញ្ជើញ — សូមបិទភ្ជាប់ (paste) ក្នុងការជជែក'), { small: true, iconName: 'copy' });
}

function guestRow(g, d) {
  const sub = [g.companions?.length ? `+ ${g.companions.join(', ')}` : '', g.group].filter(Boolean).join(' · ');
  const attending = g.status === 'attending';
  return h(
    'tr',
    {
      class: 'clickable',
      onclick: (event) => {
        if (!event.target.closest('button, a')) openGuestModal(g);
      },
    },
    h('td', null, h('div', { class: 'cell-title', text: g.name }), sub && h('div', { class: 'cell-sub', text: sub }), g.dietary && h('div', { class: 'cell-sub', text: `🥗 ${g.dietary}` })),
    h('td', null, statusBadge(g.status)),
    h('td', { class: 'num', text: attending ? fmtInt(g.partySize) : '—' }),
    showsMeals(d) && h('td', { text: (attending && summarizeMeals(g.meals)) || '—' }),
    h('td', { text: g.side || '—' }),
    h('td', { text: g.table || '—' }),
    h('td', null, telegramCell(g, d)),
    h(
      'td',
      { class: 'row-actions' },
      iconButton('edit', `កែប្រែ ${g.name}`, () => openGuestModal(g)),
      g.telegramId && !g.telegramBlocked && iconButton('message', `ផ្ញើសារទៅ ${g.name}`, () => openMessageGuest(g)),
      iconButton('trash', `លុប ${g.name}`, () => deleteGuest(g)),
    ),
  );
}

function pageGuests(d) {
  const f = S.filter;
  const counts = { all: d.guests.length };
  for (const g of d.guests) counts[g.status] = (counts[g.status] || 0) + 1;
  const sides = unique(d.guests.map((g) => g.side).filter(Boolean)).sort(byKhmer);
  const groups = unique(d.guests.map((g) => g.group).filter(Boolean)).sort(byKhmer);
  if (f.side !== 'all' && !sides.includes(f.side)) f.side = 'all';
  if (f.group !== 'all' && !groups.includes(f.group)) f.group = 'all';

  const tableBox = h('div', { class: 'table-wrap' });
  const summary = h('p', { class: 'muted small' });
  const draw = () => {
    const list = filterGuests(d.guests);
    const people = list.filter((g) => g.status === 'attending').reduce((n, g) => n + (g.partySize || 1), 0);
    summary.textContent = `បង្ហាញ ${fmtInt(list.length)} ក្នុងចំណោម ${fmtInt(d.guests.length)} ការអញ្ជើញ · ${fmtInt(people)} នាក់មកចូលរួម`;
    tableBox.replaceChildren(
      list.length
        ? h(
            'table',
            { class: 'table' },
            h('thead', null, h('tr', null, ['ភ្ញៀវ', 'ស្ថានភាព', 'ចំនួន', showsMeals(d) && 'ម្ហូប', 'ខាង', 'តុ', 'Telegram', ''].filter((t) => t !== false).map((t, i) => h('th', { scope: 'col', class: i === 2 ? 'num' : null, text: t })))),
            h('tbody', null, list.map((g) => guestRow(g, d))),
          )
        : empty(d.guests.length ? 'គ្មានភ្ញៀវណាត្រូវនឹងការច្រោះនេះទេ។' : 'មិនទាន់មានភ្ញៀវ។ បន្ថែមភ្ញៀវនៅទីនេះ ឬចែករំលែកតំណធៀបការ ហើយការឆ្លើយតបនឹងបង្ហាញដោយស្វ័យប្រវត្តិ។'),
    );
  };

  const filters = h(
    'div',
    { class: 'filters' },
    h('input', {
      class: 'input search',
      type: 'search',
      placeholder: 'ស្វែងរកឈ្មោះ លេខទូរស័ព្ទ ក្រុម តុ…',
      'aria-label': 'ស្វែងរកភ្ញៀវ',
      value: f.q,
      oninput: (event) => {
        f.q = event.target.value;
        draw();
      },
    }),
    h(
      'div',
      { class: 'chips', role: 'group', 'aria-label': 'ច្រោះតាមស្ថានភាព' },
      [
        ['all', 'ទាំងអស់'],
        ['attending', 'មក'],
        ['declined', 'មិនមក'],
        ['pending', 'មិនទាន់ឆ្លើយ'],
      ].map(([key, label]) =>
        h(
          'button',
          {
            class: 'chip',
            type: 'button',
            'aria-pressed': String(f.status === key),
            onclick: () => {
              f.status = key;
              render();
            },
          },
          label,
          h('span', { class: 'chip-count', text: ` ${counts[key] || 0}` }),
        ),
      ),
    ),
    sides.length > 0 &&
      select('side', [['all', 'គ្រប់ខាង'], ...sides.map((x) => [x, x])], f.side, {
        'aria-label': 'ច្រោះតាមខាង',
        onchange: (event) => {
          f.side = event.target.value;
          draw();
        },
      }),
    groups.length > 0 &&
      select('group', [['all', 'គ្រប់ក្រុម'], ...groups.map((x) => [x, x])], f.group, {
        'aria-label': 'ច្រោះតាមក្រុម',
        onchange: (event) => {
          f.group = event.target.value;
          draw();
        },
      }),
    select(
      'sort',
      [
        ['name', 'តម្រៀប៖ ឈ្មោះ'],
        ['status', 'តម្រៀប៖ ស្ថានភាព'],
        ['recent', 'តម្រៀប៖ ឆ្លើយតបចុងក្រោយ'],
        ['table', 'តម្រៀប៖ តុ'],
      ],
      f.sort,
      {
        'aria-label': 'តម្រៀបភ្ញៀវ',
        onchange: (event) => {
          f.sort = event.target.value;
          draw();
        },
      },
    ),
  );
  draw();

  const botLink = d.bot.username ? `https://t.me/${d.bot.username}` : '';
  const inviteAll = invitePage();
  const share = h(
    'section',
    { class: 'card share-grid' },
    h('strong', { text: 'តំណធៀបការ' }),
    h('a', { class: 'link-text', href: inviteAll, target: '_blank', rel: 'noopener', text: inviteAll }),
    h('div', { class: 'share-actions' }, button('ចម្លង', () => copyText(inviteAll, 'បានចម្លងតំណ'), { small: true, iconName: 'copy' }), qrButton('QR code ធៀបការ', inviteAll, 'QR-ធៀបការ')),
    h('strong', { text: 'តំណ Telegram' }),
    botLink ? h('a', { class: 'link-text', href: botLink, target: '_blank', rel: 'noopener', text: botLink }) : h('span', { class: 'muted', text: 'នឹងបង្ហាញ ពេលបូត Telegram ដំណើរការ។' }),
    botLink
      ? h('div', { class: 'share-actions' }, button('ចម្លង', () => copyText(botLink, 'បានចម្លងតំណ'), { small: true, iconName: 'copy' }), qrButton('QR code បូត Telegram', botLink, 'QR-Telegram'))
      : h('span'),
    h('p', { class: 'muted small span-all', text: 'អ្នកណាក៏អាចឆ្លើយតបតាមតំណទាំងពីរនេះបាន។ សម្រាប់ភ្ញៀវក្នុងបញ្ជី សូមប្រើប៊ូតុង “ចម្លងការអញ្ជើញ” ដើម្បីផ្ញើធៀបការដែលមានឈ្មោះភ្ញៀវផ្ទាល់ ហើយការឆ្លើយតបនឹងភ្ជាប់ទៅភ្ញៀវនោះ។' }),
  );

  return {
    actions: [
      button('ទាញយក CSV', exportCsv, { iconName: 'download' }),
      button('បន្ថែមច្រើននាក់', openBulkAdd),
      button('បន្ថែមភ្ញៀវ', () => openGuestModal(), { variant: 'primary', iconName: 'plus' }),
    ],
    body: h('div', { class: 'content' }, share, h('section', { class: 'card' }, filters, summary, tableBox)),
  };
}

function exportCsv() {
  if (window.WEDDING_DEMO) return toast('ការទាញយក CSV ដំណើរការក្នុងកម្មវិធីពិត។');
  window.location.href = '/api/guests.csv';
}

function telegramBox(g, d) {
  const link = inviteLinkFor(g, d);
  const page = invitePage(g.inviteCode);
  const linked = Boolean(g.telegramId);
  return h(
    'div',
    { class: 'tg-box' },
    h('strong', { text: 'ការអញ្ជើញ និង Telegram' }),
    linked
      ? h(
          'div',
          { class: 'row' },
          statusNote('ok', `បានភ្ជាប់ជាមួយ ${g.telegramName || 'គណនី Telegram'}${g.telegramUsername ? ` (@${g.telegramUsername})` : ''}`),
          g.telegramBlocked && statusNote('warning', 'បានប្លុកបូត'),
          h('span', { class: 'spacer' }),
          button(
            'ផ្តាច់',
            async () => {
              if (!(await ask(`ផ្តាច់គណនី Telegram របស់ ${g.name}?`, { ok: 'ផ្តាច់' }))) return;
              await api('POST', `/api/guests/${g.id}/unlink`, {});
              closeModal();
              toast('បានផ្តាច់');
              await load();
            },
            { small: true },
          ),
        )
      : h('div', { class: 'muted', text: 'មិនទាន់ភ្ជាប់។ ផ្ញើធៀបការផ្ទាល់ខ្លួនខាងក្រោម — ពេលភ្ញៀវបើកវា ហើយឆ្លើយតប ការឆ្លើយតបនឹងរក្សាទុកសម្រាប់ភ្ញៀវនេះ។' }),
    h('div', { class: 'row' }, h('span', { text: 'ធៀបការ' }), h('span', { class: 'link-text muted', text: page })),
    link && h('div', { class: 'row' }, h('span', { text: 'Telegram' }), h('span', { class: 'link-text muted', text: link })),
    h('div', { class: 'row' }, h('span', { text: 'លេខកូដអញ្ជើញ' }), h('code', { text: g.inviteCode })),
    h(
      'div',
      { class: 'row' },
      button('ចម្លងការអញ្ជើញ', () => copyText(inviteMessage(g, d), 'បានចម្លងការអញ្ជើញ'), { small: true, iconName: 'copy' }),
      linkButton('មើលធៀប', page, 'eye'),
      qrButton(`QR code ធៀបរបស់ ${g.name}`, page, `QR-ធៀប-${g.name}`),
      link && button('ចម្លងតំណ Telegram', () => copyText(link, 'បានចម្លងតំណ'), { small: true }),
      button(
        'លេខកូដថ្មី',
        async () => {
          if (!(await ask('បង្កើតលេខកូដអញ្ជើញថ្មី? តំណចាស់នឹងលែងដំណើរការ។', { ok: 'បង្កើតលេខកូដថ្មី' }))) return;
          await api('POST', `/api/guests/${g.id}/new-code`, {});
          closeModal();
          toast('បានបង្កើតលេខកូដថ្មី');
          await load();
        },
        { small: true, variant: 'ghost' },
      ),
    ),
  );
}

function sideChoices(st, current = '') {
  const options = [['', 'មិនបានកំណត់'], [st.sides[0], st.sides[0]], [st.sides[1], st.sides[1]], [BOTH_SIDES, BOTH_SIDES]];
  if (current && !options.some(([v]) => v === current)) options.push([current, current]);
  return options;
}

function openGuestModal(guest) {
  const d = S.data;
  const st = d.settings;
  const isNew = !guest;
  const g = guest || { name: '', phone: '', side: '', group: '', table: '', notes: '', maxPartySize: null, status: 'pending', partySize: null, companions: [], meals: [], dietary: '', message: '' };

  const body = [
    h(
      'div',
      { class: 'form-grid' },
      field('ឈ្មោះពេញ', input({ name: 'name', value: g.name, required: true, maxlength: 80, autocomplete: 'off' }), { span: true }),
      field('លេខទូរស័ព្ទ', input({ name: 'phone', type: 'tel', value: g.phone, maxlength: 30 })),
      field('ខាង', select('side', sideChoices(st, g.side), g.side)),
      field('ក្រុម', input({ name: 'group', value: g.group, list: 'group-options', maxlength: 40, placeholder: 'គ្រួសារ មិត្តភក្តិ ការងារ…' })),
      field('ចំនួនមនុស្សក្នុងការអញ្ជើញនេះ', input({ name: 'maxPartySize', type: 'number', min: 1, max: 20, value: g.maxPartySize ?? '', placeholder: `លំនាំដើម (${st.maxPartySize})` }), { hint: 'ចំនួនអតិបរមា រួមទាំងភ្ញៀវខ្លួនឯង' }),
      h('div', { class: 'form-section-title', text: 'ការឆ្លើយតប' }),
      field('ស្ថានភាព', select('status', Object.entries(STATUS).map(([v, s]) => [v, s.label]), g.status)),
      field('ចំនួនអ្នកមក', input({ name: 'partySize', type: 'number', min: 0, max: 20, value: g.partySize ?? '' }), { hint: 'រួមទាំងភ្ញៀវខ្លួនឯង' }),
      field('អ្នកមកជាមួយ', textarea({ name: 'companions', value: (g.companions || []).join('\n'), rows: 2, placeholder: 'មួយឈ្មោះក្នុងមួយបន្ទាត់' }), { span: true }),
      field('ម្ហូប', input({ name: 'meals', value: (g.meals || []).join(', '), placeholder: 'ឧ. សាច់មាន់, ត្រី' }), { span: true, hint: 'មួយមុខក្នុងម្នាក់ ញែកដោយសញ្ញាក្បៀស (,)' }),
      field('តម្រូវការអាហារ', input({ name: 'dietary', value: g.dietary, maxlength: 300 }), { span: true }),
      field('តុ', input({ name: 'table', value: g.table, maxlength: 20, placeholder: 'ឧ. 5' })),
      h('div'),
      field('ពាក្យជូនពរដល់គូស្វាមីភរិយា', textarea({ name: 'message', value: g.message, rows: 2 }), { span: true }),
      field('កំណត់សម្គាល់ឯកជន', textarea({ name: 'notes', value: g.notes, rows: 2, placeholder: 'មានតែអ្នកទេដែលមើលឃើញ' }), { span: true }),
      h('datalist', { id: 'group-options' }, unique(d.guests.map((x) => x.group).filter(Boolean)).map((x) => h('option', { value: x }))),
    ),
    !isNew && telegramBox(guest, d),
  ];

  openModal({
    title: isNew ? 'បន្ថែមភ្ញៀវ' : 'កែប្រែព័ត៌មានភ្ញៀវ',
    body,
    footer: modalFooter(isNew ? 'បន្ថែមភ្ញៀវ' : 'រក្សាទុក', !isNew && button('លុប', () => deleteGuest(guest), { variant: 'ghost', className: 'btn-danger', iconName: 'trash' })),
    onSubmit: async (form) => {
      const v = formValues(form);
      if (!v.name.trim()) throw new Error('សូមបញ្ចូលឈ្មោះ');
      if (isNew) await api('POST', '/api/guests', v);
      else await api('PUT', `/api/guests/${guest.id}`, v);
      closeModal();
      toast(isNew ? 'បានបន្ថែមភ្ញៀវ' : 'បានរក្សាទុក');
      await load();
    },
  });
}

function openBulkAdd() {
  const st = S.data.settings;
  openModal({
    title: 'បន្ថែមភ្ញៀវច្រើននាក់',
    body: h(
      'div',
      { class: 'form-grid' },
      field('ភ្ញៀវ', textarea({ name: 'text', rows: 8, required: true, placeholder: 'មួយនាក់ក្នុងមួយបន្ទាត់ អាចដាក់លេខទូរស័ព្ទក្រោយសញ្ញាក្បៀស៖\nសុខ ដារ៉ា, 012 345 678\nចាន់ សុភា' }), { span: true }),
      field('ខាង', select('side', sideChoices(st), '')),
      field('ក្រុម', input({ name: 'group', maxlength: 40, placeholder: 'ឧ. គ្រួសារ' })),
      field('ចំនួនមនុស្សក្នុងមួយការអញ្ជើញ', input({ name: 'maxPartySize', type: 'number', min: 1, max: 20, placeholder: `លំនាំដើម (${st.maxPartySize})` })),
    ),
    footer: modalFooter('បន្ថែមភ្ញៀវ'),
    onSubmit: async (form) => {
      const result = await api('POST', '/api/guests/bulk', formValues(form));
      closeModal();
      toast(`បានបន្ថែម ${fmtInt(result.added)} ការអញ្ជើញ${result.skipped ? ` · ${fmtInt(result.skipped)} មានក្នុងបញ្ជីរួចហើយ` : ''}`);
      await load();
    },
  });
}

function openMessageGuest(g) {
  openModal({
    title: `ផ្ញើសារទៅ ${g.name}`,
    body: h('div', { class: 'form-grid' }, field('សារ', textarea({ name: 'text', rows: 5, required: true, maxlength: 4000 }), { span: true, hint: 'ផ្ញើដោយបូតរបស់អ្នក ក្នុង Telegram។' })),
    footer: modalFooter('ផ្ញើ'),
    onSubmit: async (form) => {
      await api('POST', `/api/guests/${g.id}/message`, { text: formValues(form).text });
      closeModal();
      toast('បានផ្ញើសារ');
      await load();
    },
  });
}

async function deleteGuest(g) {
  if (!(await ask(`លុប ${g.name} ចេញពីបញ្ជីភ្ញៀវ? មិនអាចត្រឡប់វិញបានទេ។`, { ok: 'លុប', danger: true }))) return;
  try {
    await api('DELETE', `/api/guests/${g.id}`);
    closeModal();
    toast('បានលុបភ្ញៀវ');
  } catch (err) {
    toast(err.message, true);
  }
  await load();
}

/* ---------- Page: Messages ---------- */

function messageTemplates(d) {
  const st = d.settings;
  const when = st.weddingDate ? ` នា${fmtDateFormal(st.weddingDate)}` : '';
  const at = st.ceremonyTime ? ` វេលា${fmtTimeFormal(st.ceremonyTime)}` : '';
  const where = st.venueName ? ` នៅ${st.venueName}` : '';
  return [
    {
      label: 'រំលឹកឱ្យឆ្លើយតប',
      audience: 'pending',
      rsvpButton: true,
      text: `សួស្តី {name}! 💌 សូមរំលឹកដោយក្តីគោរព៖ សូមជួយប្រាប់យើងខ្ញុំផង ថាតើអ្នកអាចអញ្ជើញចូលរួមពិធីមង្គលការរបស់យើងខ្ញុំ${when} បានដែរឬទេ។ សូមចុចប៊ូតុងខាងក្រោមដើម្បីឆ្លើយតប — ចំណាយពេលតែមួយនាទីប៉ុណ្ណោះ។`,
    },
    {
      label: 'ទីកន្លែង និងម៉ោង',
      audience: 'attending',
      rsvpButton: false,
      text: `សួស្តី {name}! យើងខ្ញុំទន្ទឹងរង់ចាំជួបអ្នក${when}${at}${where}។ សូមចុច 📍 ទីតាំង ក្នុងការជជែកនេះ ដើម្បីមើលផែនទី។`,
    },
    { label: 'សារអរគុណ', audience: 'attending', rsvpButton: false, text: 'ជូនចំពោះ {name}៖ សូមអរគុណយ៉ាងជ្រាលជ្រៅ ដែលបានអញ្ជើញមកចូលរួមអបអរសាទរជាមួយយើងខ្ញុំ! 💕' },
  ];
}

function pageMessages(d) {
  const c = S.compose;
  const online = d.bot.status === 'online';
  const reach = (key) => d.guests.filter((g) => g.telegramId && !g.telegramBlocked && (key === 'all' || g.status === key)).length;
  const count = h('span', { class: 'muted small' });
  const updateCount = () => {
    const n = reach(c.audience);
    count.textContent = n ? `នឹងផ្ញើទៅ ${fmtInt(n)} ការអញ្ជើញ តាម Telegram។` : 'មិនទាន់មាននរណាម្នាក់ក្នុងក្រុមនេះ បើកបូតនៅឡើយ។';
  };
  updateCount();

  const form = h(
    'form',
    {
      class: 'card',
      onsubmit: async (event) => {
        event.preventDefault();
        if (!c.text.trim()) return toast('សូមសរសេរសារ', true);
        const n = reach(c.audience);
        if (!(await ask(`ផ្ញើសារនេះទៅ ${fmtInt(n)} ការអញ្ជើញ តាម Telegram?`, { ok: 'ផ្ញើ' }))) return;
        try {
          await api('POST', '/api/broadcast', { audience: c.audience, text: c.text, rsvpButton: c.rsvpButton });
          c.text = '';
          toast('កំពុងផ្ញើ…');
          await load();
          scheduleRefresh(2000);
        } catch (err) {
          toast(err.message, true);
        }
      },
    },
    cardHead('ផ្ញើសារ', 'ផ្ញើដល់ភ្ញៀវដែលបានបើកបូតរបស់អ្នក ក្នុង Telegram'),
    h(
      'div',
      { class: 'form-grid' },
      field(
        'ផ្ញើទៅ',
        select('audience', Object.entries(d.audiences).map(([key, label]) => [key, `${label} (${reach(key)})`]), c.audience, {
          onchange: (event) => {
            c.audience = event.target.value;
            updateCount();
          },
        }),
      ),
      h(
        'div',
        { class: 'field' },
        h('span', { text: 'ចាប់ផ្តើមពីគំរូសារ' }),
        h(
          'div',
          { class: 'row-wrap' },
          messageTemplates(d).map((t) =>
            button(
              t.label,
              () => {
                Object.assign(c, { text: t.text, audience: t.audience, rsvpButton: t.rsvpButton });
                render();
              },
              { small: true },
            ),
          ),
        ),
      ),
      field(
        'សារ',
        textarea({
          name: 'text',
          rows: 6,
          maxlength: 4000,
          value: c.text,
          placeholder: 'សួស្តី {name}! …',
          oninput: (event) => {
            c.text = event.target.value;
          },
        }),
        { span: true, hint: 'សរសេរ {name} ដើម្បីដាក់ឈ្មោះភ្ញៀវម្នាក់ៗ ដោយស្វ័យប្រវត្តិ។' },
      ),
      h(
        'label',
        { class: 'check span-2' },
        h('input', {
          type: 'checkbox',
          name: 'rsvpButton',
          checked: c.rsvpButton,
          onchange: (event) => {
            c.rsvpButton = event.target.checked;
          },
        }),
        h('span', null, 'បន្ថែមប៊ូតុង “ឆ្លើយតបឥឡូវ”', h('small', { text: 'ល្អសម្រាប់ការរំលឹក៖ ភ្ញៀវចុចដើម្បីឆ្លើយតបភ្លាមៗ។' })),
      ),
    ),
    h('div', { class: 'form-actions' }, count, h('span', { class: 'spacer' }), h('button', { class: 'btn btn-primary', type: 'submit', disabled: !online }, icon('send'), h('span', { text: 'ផ្ញើសារ' }))),
    !online && h('p', { class: 'form-error', text: 'បូតមិនដំណើរការ ដូច្នេះមិនអាចផ្ញើសារបានទេពេលនេះ។' }),
  );

  const delivery = (b) => {
    if (b.status === 'sending') return `កំពុងផ្ញើ… ${b.sent}/${b.total}`;
    const base = `${b.sent}/${b.total}`;
    if (b.status === 'interrupted') return statusNote('warning', `ត្រូវបានផ្អាក · ${base}`);
    return b.failed ? statusNote('warning', `${base} · បរាជ័យ ${b.failed}`) : base;
  };
  const history = h(
    'section',
    { class: 'card' },
    cardHead('សារដែលបានផ្ញើ'),
    d.broadcasts.length
      ? h(
          'div',
          { class: 'table-wrap' },
          h(
            'table',
            { class: 'table' },
            h('thead', null, h('tr', null, ['ពេលផ្ញើ', 'ផ្ញើទៅ', 'សារ', 'បានទទួល'].map((t, i) => h('th', { scope: 'col', class: i === 3 ? 'num' : null, text: t })))),
            h(
              'tbody',
              null,
              d.broadcasts.map((b) => h('tr', null, h('td', { class: 'nowrap', text: fmtRelative(b.createdAt) }), h('td', { text: d.audiences[b.audience] || b.audience }), h('td', { text: truncate(b.text, 90) }), h('td', { class: 'num' }, delivery(b)))),
            ),
          ),
        )
      : empty('សារដែលអ្នកផ្ញើ នឹងបង្ហាញនៅទីនេះ។'),
  );

  const wishes = d.guests.filter((g) => g.message).sort(byUpdatedDesc);
  const wishesCard = h('section', { class: 'card' }, cardHead('ពាក្យជូនពរពីភ្ញៀវ', wishes.length ? `${fmtInt(wishes.length)} សារ` : null), wishes.length ? wishList(wishes) : empty('ពាក្យជូនពរដែលភ្ញៀវផ្ញើមកជាមួយការឆ្លើយតប នឹងបង្ហាញនៅទីនេះ។'));

  return { body: h('div', { class: 'content' }, h('div', { class: 'grid grid-2 grid-start' }, form, wishesCard), history) };
}

/* ---------- Page: Checklist ---------- */

function openTaskModal(task) {
  const d = S.data;
  const isNew = !task;
  const timeframes = unique([...d.timeframes, ...d.tasks.map((t) => t.timeframe)]);
  openModal({
    title: isNew ? 'បន្ថែមការងារ' : 'កែប្រែការងារ',
    body: h(
      'div',
      { class: 'form-grid' },
      field('ការងារ', input({ name: 'title', value: task?.title || '', required: true, maxlength: 200 }), { span: true }),
      field('ពេលវេលា', select('timeframe', timeframes.map((x) => [x, x]), task?.timeframe || d.timeframes[5] || timeframes[0])),
      field('ថ្ងៃកំណត់', input({ name: 'due', type: 'date', value: task?.due || '' })),
      field('កំណត់សម្គាល់', textarea({ name: 'notes', value: task?.notes || '', rows: 3 }), { span: true }),
      !isNew && check('done', task.done, 'រួចរាល់'),
    ),
    footer: modalFooter(isNew ? 'បន្ថែមការងារ' : 'រក្សាទុក', !isNew && button('លុប', () => { closeModal(); removeItem('tasks', task.id, task.title); }, { variant: 'ghost', className: 'btn-danger', iconName: 'trash' })),
    onSubmit: async (form) => {
      const v = formValues(form);
      if (isNew) await api('POST', '/api/tasks', v);
      else await api('PUT', `/api/tasks/${task.id}`, v);
      closeModal();
      toast('បានរក្សាទុក');
      await load();
    },
  });
}

function pageChecklist(d) {
  const today = todayStr();
  const done = d.tasks.filter((t) => t.done).length;
  const overdue = d.tasks.filter((t) => !t.done && t.due && t.due < today).length;
  const progress = h(
    'section',
    { class: 'card' },
    meterRow({ label: 'បញ្ជីការងាររៀបការ', valueText: `រួចរាល់ ${fmtInt(done)} នៃ ${fmtInt(d.tasks.length)} ការងារ`, ratio: d.tasks.length ? done / d.tasks.length : 0, note: overdue ? statusNote('critical', `${fmtInt(overdue)} ការងារហួសកំណត់`) : null }),
  );

  const order = unique([...d.timeframes, ...d.tasks.map((t) => t.timeframe)]);
  const cards = order
    .map((tf) => [tf, d.tasks.filter((t) => t.timeframe === tf)])
    .filter(([, list]) => list.length)
    .map(([tf, list]) =>
      h(
        'section',
        { class: 'card' },
        h('div', { class: 'group-head' }, h('h2', { text: tf }), h('span', { class: 'muted small', text: `${list.filter((t) => t.done).length}/${list.length}` })),
        h(
          'ul',
          { class: 'list tasks' },
          list.map((t) => {
            const box = h('input', { type: 'checkbox', checked: t.done, 'aria-label': `រួចរាល់៖ ${t.title}`, onchange: () => saveItem('tasks', t.id, { done: box.checked }) });
            return h(
              'li',
              { class: t.done ? 'done' : null },
              box,
              h('div', { class: 'grow' }, h('div', { class: 'task-title', text: t.title }), t.notes && h('div', { class: 'cell-sub', text: t.notes })),
              dueChip(t, today),
              iconButton('edit', `កែប្រែ ${t.title}`, () => openTaskModal(t)),
            );
          }),
        ),
      ),
    );

  return {
    actions: [button('បន្ថែមការងារ', () => openTaskModal(), { variant: 'primary', iconName: 'plus' })],
    body: h('div', { class: 'content' }, progress, cards.length ? h('div', { class: 'grid grid-2 grid-start' }, cards) : h('section', { class: 'card' }, empty('មិនទាន់មានការងារ។'))),
  };
}

/* ---------- Page: Budget ---------- */

function openBudgetModal(item) {
  const isNew = !item;
  const categories = unique(S.data.budget.map((b) => b.category));
  openModal({
    title: isNew ? 'បន្ថែមការចំណាយ' : 'កែប្រែការចំណាយ',
    body: h(
      'div',
      { class: 'form-grid' },
      field('ប្រភេទ', input({ name: 'category', value: item?.category || '', list: 'category-options', maxlength: 60, required: true })),
      field('មុខចំណាយ', input({ name: 'item', value: item?.item || '', maxlength: 120 })),
      field('អ្នកផ្គត់ផ្គង់', input({ name: 'vendor', value: item?.vendor || '', maxlength: 120 }), { span: true }),
      field('តម្លៃប៉ាន់ស្មាន', input({ name: 'estimated', type: 'number', min: 0, step: '0.01', value: item?.estimated || '' })),
      field('តម្លៃជាក់ស្តែង', input({ name: 'actual', type: 'number', min: 0, step: '0.01', value: item?.actual || '' }), { hint: 'ទុកទំនេរ រហូតដល់ដឹងតម្លៃពិត' }),
      field('បានបង់រួច', input({ name: 'paid', type: 'number', min: 0, step: '0.01', value: item?.paid || '' })),
      h('div'),
      field('កំណត់សម្គាល់', textarea({ name: 'notes', value: item?.notes || '', rows: 2 }), { span: true }),
      h('datalist', { id: 'category-options' }, categories.map((c) => h('option', { value: c }))),
    ),
    footer: modalFooter(isNew ? 'បន្ថែម' : 'រក្សាទុក', !isNew && button('លុប', () => { closeModal(); removeItem('budget', item.id, item.item || item.category); }, { variant: 'ghost', className: 'btn-danger', iconName: 'trash' })),
    onSubmit: async (form) => {
      const v = formValues(form);
      if (isNew) await api('POST', '/api/budget', v);
      else await api('PUT', `/api/budget/${item.id}`, v);
      closeModal();
      toast('បានរក្សាទុក');
      await load();
    },
  });
}

function pageBudget(d) {
  const st = d.settings;
  const b = d.stats.budget;
  const remaining = b.total - b.projected;
  const ratio = b.total > 0 ? b.projected / b.total : 0;
  const money = (v) => (v ? fmtMoney(v) : '—');

  const tiles = h(
    'div',
    { class: 'kpis kpis-4' },
    tile('ថវិកាសរុប', b.total ? fmtMoney(b.total) : 'មិនទាន់កំណត់', b.total ? 'ថវិកាដែលអ្នកគ្រោងចំណាយ' : 'កំណត់នៅខាងក្រោម'),
    tile('ចំណាយគ្រោងទុក', fmtMoney(b.projected), 'តម្លៃពិតបើដឹង បើមិនទាន់ដឹង ប្រើតម្លៃប៉ាន់ស្មាន'),
    tile('បានបង់រួច', fmtMoney(b.paid), b.projected ? `${pct(b.paid, b.projected)} នៃចំណាយគ្រោងទុក` : 'មិនទាន់មានការគ្រោងចំណាយ'),
    b.total && remaining < 0
      ? tile('លើសថវិកា', fmtMoney(-remaining), statusNote('critical', 'ចំណាយគ្រោងទុកលើសថវិកា'))
      : tile('ថវិកានៅសល់', b.total ? fmtMoney(remaining) : '—', b.total ? `${pct(remaining, b.total)} នៃថវិកា` : 'កំណត់ថវិកាសរុប'),
  );

  const settingsForm = h(
    'form',
    {
      class: 'card',
      onsubmit: async (event) => {
        event.preventDefault();
        const v = formValues(event.target);
        await saveSettings({ totalBudget: v.totalBudget, currency: v.currency });
      },
    },
    cardHead('ថវិកា'),
    b.total > 0 &&
      meterRow({
        label: 'ចំណាយគ្រោងទុក ធៀបនឹងថវិកា',
        valueText: `${fmtMoney(b.projected)} / ${fmtMoney(b.total)}`,
        ratio,
        severity: severityFor(ratio),
        note: budgetNote(b.projected, b.total),
      }),
    h(
      'div',
      { class: 'form-grid', style: { marginTop: b.total > 0 ? '18px' : '0' } },
      field('ថវិកាសរុប', input({ name: 'totalBudget', type: 'number', min: 0, step: '0.01', value: st.totalBudget || '' })),
      field('និមិត្តសញ្ញារូបិយប័ណ្ណ', input({ name: 'currency', value: st.currency, maxlength: 5, list: 'currency-options' }), { hint: '$ ឬ ៛' }),
      h('datalist', { id: 'currency-options' }, h('option', { value: '$' }), h('option', { value: '៛' })),
    ),
    h('div', { class: 'form-actions' }, h('button', { class: 'btn btn-primary', type: 'submit', text: 'រក្សាទុក' })),
  );

  const table = d.budget.length
    ? h(
        'div',
        { class: 'table-wrap' },
        h(
          'table',
          { class: 'table' },
          h('thead', null, h('tr', null, ['ប្រភេទ', 'មុខចំណាយ', 'អ្នកផ្គត់ផ្គង់', 'ប៉ាន់ស្មាន', 'ជាក់ស្តែង', 'បានបង់', ''].map((t, i) => h('th', { scope: 'col', class: i >= 3 && i <= 5 ? 'num' : null, text: t })))),
          h(
            'tbody',
            null,
            d.budget.map((item) =>
              h(
                'tr',
                {
                  class: 'clickable',
                  onclick: (event) => {
                    if (!event.target.closest('button')) openBudgetModal(item);
                  },
                },
                h('td', { text: item.category }),
                h('td', { text: item.item || '—' }),
                h('td', { text: item.vendor || '—' }),
                h('td', { class: 'num', text: money(item.estimated) }),
                h('td', { class: 'num', text: money(item.actual) }),
                h('td', { class: 'num', text: money(item.paid) }),
                h('td', { class: 'row-actions' }, iconButton('edit', `កែប្រែ ${item.item || item.category}`, () => openBudgetModal(item)), iconButton('trash', `លុប ${item.item || item.category}`, () => removeItem('budget', item.id, item.item || item.category))),
              ),
            ),
          ),
          h('tfoot', null, h('tr', null, h('td', { colspan: '3', text: 'សរុប' }), h('td', { class: 'num', text: fmtMoney(b.estimated) }), h('td', { class: 'num', text: fmtMoney(b.actual) }), h('td', { class: 'num', text: fmtMoney(b.paid) }), h('td'))),
        ),
      )
    : empty('មិនទាន់មានការចំណាយ។');

  return {
    actions: [button('បន្ថែមការចំណាយ', () => openBudgetModal(), { variant: 'primary', iconName: 'plus' })],
    body: h('div', { class: 'content' }, tiles, settingsForm, h('section', { class: 'card' }, cardHead('ការចំណាយ', 'ចុចលើជួរណាមួយ ដើម្បីកែប្រែ'), table)),
  };
}

/* ---------- Page: Schedule ---------- */

function openScheduleModal(item) {
  const isNew = !item;
  openModal({
    title: isNew ? 'បន្ថែមទៅកម្មវិធី' : 'កែប្រែកម្មវិធី',
    body: h(
      'div',
      { class: 'form-grid' },
      field('ថ្ងៃ', input({ name: 'date', type: 'date', value: item?.date || '' }), { hint: 'ទុកទំនេរ សម្រាប់ថ្ងៃរៀបការ។ កម្មវិធីពីរថ្ងៃ៖ ដាក់ថ្ងៃនីមួយៗ។' }),
      field('ម៉ោង', input({ name: 'time', type: 'time', value: item?.time || '' })),
      field('ចំណងជើង', input({ name: 'title', value: item?.title || '', required: true, maxlength: 120 }), { span: true }),
      field('ការពិពណ៌នា', input({ name: 'description', value: item?.description || '', maxlength: 300 }), { span: true }),
    ),
    footer: modalFooter(isNew ? 'បន្ថែម' : 'រក្សាទុក', !isNew && button('លុប', () => { closeModal(); removeItem('schedule', item.id, item.title); }, { variant: 'ghost', className: 'btn-danger', iconName: 'trash' })),
    onSubmit: async (form) => {
      const v = formValues(form);
      if (isNew) await api('POST', '/api/schedule', v);
      else await api('PUT', `/api/schedule/${item.id}`, v);
      closeModal();
      toast('បានរក្សាទុក');
      await load();
    },
  });
}

/** The program by day (an item without a date is on the wedding day), then by time. */
function scheduleDays(d) {
  const days = [];
  const key = (it) => `${it.date || d.settings.weddingDate || '9999'} ${it.time || '99:99'}`;
  for (const item of [...d.schedule].sort((a, b) => key(a).localeCompare(key(b)))) {
    const date = item.date || d.settings.weddingDate || '';
    let day = days.find((x) => x.date === date);
    if (!day) days.push((day = { date, items: [] }));
    day.items.push(item);
  }
  return days;
}

function pageSchedule(d) {
  return {
    actions: [button('បន្ថែម', () => openScheduleModal(), { variant: 'primary', iconName: 'plus' })],
    body: h(
      'div',
      { class: 'content' },
      h(
        'section',
        { class: 'card' },
        cardHead('កម្មវិធីថ្ងៃមង្គល', `ភ្ញៀវមើលឃើញក្នុងធៀបការ និងក្នុងបូត ត្រង់ 🕐 កម្មវិធី${d.settings.weddingDate ? ` · ${fmtDate(d.settings.weddingDate, 'long')}` : ''}`),
        d.schedule.length
          ? scheduleDays(d).map((day, i, days) => [
              days.length > 1 && h('div', { class: 'form-section-title', text: `ថ្ងៃទី${i + 1} · ${day.date ? fmtDate(day.date, 'long') : 'មិនទាន់កំណត់ថ្ងៃ'}` }),
              h(
                'ul',
                { class: 'timeline' },
                day.items.map((item) =>
                  h(
                    'li',
                    null,
                    h('span', { class: 'time', text: fmtTime(item.time) || '—' }),
                    h('div', null, h('div', { class: 'cell-title', text: item.title }), item.description && h('div', { class: 'cell-sub', text: item.description })),
                    h('div', { class: 'row-actions' }, iconButton('edit', `កែប្រែ ${item.title}`, () => openScheduleModal(item)), iconButton('trash', `លុប ${item.title}`, () => removeItem('schedule', item.id, item.title))),
                  ),
                ),
              ),
            ])
          : empty('មិនទាន់មានកម្មវិធី។'),
      ),
    ),
  };
}

/* ---------- Photos, gift QR codes, music (Settings) ---------- */

function dressColorsEditor(colors) {
  const list = h('div', { class: 'color-list' });
  const add = button('+ បន្ថែមពណ៌', () => addColor('#c9a45c'), { small: true });
  function addColor(value) {
    if (list.children.length >= 6) return;
    const remove = iconButton('x', 'ដកពណ៌នេះចេញ', () => {
      row.remove();
      add.hidden = false;
    });
    const row = h('span', { class: 'color-item' }, h('input', { type: 'color', name: 'dressColor', value, 'aria-label': 'ពណ៌សម្លៀកបំពាក់' }), remove);
    list.append(row);
    add.hidden = list.children.length >= 6;
  }
  colors.forEach(addColor);
  return h('div', { class: 'row-wrap' }, list, add);
}

/** Photos are made smaller in the browser before upload (quicker for guests to load). */
function shrinkImage(file, maxSide, type = 'image/jpeg') {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = h('canvas');
      canvas.width = Math.round(img.naturalWidth * scale);
      canvas.height = Math.round(img.naturalHeight * scale);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL(type, 0.85));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('មិនអាចអានរូបភាពនេះបានទេ'));
    };
    img.src = url;
  });
}

const readDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('មិនអាចអានឯកសារនេះបានទេ'));
    reader.readAsDataURL(file);
  });

async function uploadMedia(slot, file) {
  let dataUrl;
  if (slot === 'music') {
    if (file.size > 8_000_000) throw new Error('ឯកសារតន្ត្រីធំពេក (យ៉ាងច្រើន 8 MB)');
    dataUrl = await readDataUrl(file);
  } else if (slot === 'giftKhr' || slot === 'giftUsd') {
    // QR codes must stay sharp: send them as they are unless they are very large.
    dataUrl = file.size <= 1_500_000 ? await readDataUrl(file) : await shrinkImage(file, 1400, 'image/png');
  } else {
    dataUrl = await shrinkImage(file, slot === 'cover' ? 1800 : 1600);
  }
  return api('POST', `/api/media/${slot}`, { dataUrl });
}

function mediaUrl(item) {
  return item ? (item.url || `/media/${item.id}`) : '';
}

function mediaCard(d) {
  const media = d.media || { gallery: [] };
  const pick = (slot, { multiple = false, accept = 'image/*' } = {}) => {
    const fileInput = h('input', { type: 'file', accept, multiple, hidden: true });
    fileInput.addEventListener('change', async () => {
      const files = [...fileInput.files];
      fileInput.value = '';
      if (!files.length) return;
      toast('កំពុងបង្ហោះ…');
      try {
        for (const file of files) await uploadMedia(slot, file);
        toast('បានបង្ហោះ');
      } catch (err) {
        toast(err.message, true);
      }
      await load();
    });
    return fileInput;
  };
  const remove = (slot, item, label) =>
    iconButton('trash', `លុប ${label}`, async () => {
      if (!(await ask(`លុប ${label}?`, { ok: 'លុប', danger: true }))) return;
      try {
        await api('DELETE', `/api/media/${slot}/${item.id}`);
        toast('បានលុប');
        await load();
      } catch (err) {
        toast(err.message, true);
      }
    });
  const chooser = (slot, label, options) => {
    const input = pick(slot, options);
    return [input, button(media[slot] ? `ប្តូរ${label}` : `ជ្រើស${label}…`, () => input.click(), { small: true, iconName: 'plus' })];
  };
  const single = (slot, title, label, hint) =>
    h(
      'div',
      { class: 'media-row' },
      h('div', { class: 'media-thumb' }, media[slot] ? h('img', { src: mediaUrl(media[slot]), alt: '' }) : h('span', { class: 'muted small', text: 'មិនទាន់មាន' })),
      h('div', { class: 'grow' }, h('strong', { text: title }), h('div', { class: 'cell-sub', text: hint }), h('div', { class: 'row-wrap' }, chooser(slot, label), media[slot] && remove(slot, media[slot], title))),
    );
  const galleryInput = pick('gallery', { multiple: true });
  return h(
    'section',
    { class: 'card' },
    cardHead('រូបភាព តន្ត្រី និង QR ចំណងដៃ', 'បង្ហាញលើធៀបការ'),
    single('cover', 'រូបគម្របធៀប', 'រូប', 'រូបគូស្នេហ៍ពេញអេក្រង់ នៅលើគម្របធៀប (រូបបញ្ឈរល្អបំផុត)'),
    h(
      'div',
      { class: 'media-block' },
      h('strong', { text: `កម្រងរូបភាព (${media.gallery.length}/12)` }),
      media.gallery.length
        ? h('div', { class: 'media-grid' }, media.gallery.map((item, i) => h('div', { class: 'media-thumb' }, h('img', { src: mediaUrl(item), alt: `រូបទី${i + 1}` }), remove('gallery', item, `រូបទី${i + 1}`))))
        : h('div', { class: 'cell-sub', text: 'មិនទាន់មានរូបភាព។ អាចជ្រើសច្រើនសន្លឹកក្នុងពេលតែមួយ។' }),
      media.gallery.length < 12 && h('div', null, galleryInput, button('បន្ថែមរូបភាព…', () => galleryInput.click(), { small: true, iconName: 'plus' })),
    ),
    single('giftKhr', 'QR ចំណងដៃ ប្រាក់រៀល (៛)', 'QR', 'QR ABA / KHQR ជាប្រាក់រៀល'),
    single('giftUsd', 'QR ចំណងដៃ ប្រាក់ដុល្លារ ($)', 'QR', 'QR ABA / KHQR ជាប្រាក់ដុល្លារ'),
    h(
      'div',
      { class: 'media-block' },
      h('strong', { text: 'តន្ត្រី' }),
      h('div', { class: 'cell-sub', text: 'ចាក់ពេលភ្ញៀវចុច «បើកធៀប» ហើយភ្ញៀវអាចផ្អាកបាន។ MP3 ឬ M4A យ៉ាងច្រើន 8 MB។' }),
      media.music && h('audio', { src: mediaUrl(media.music), controls: true, preload: 'none', class: 'media-audio' }),
      h('div', { class: 'row-wrap' }, chooser('music', 'តន្ត្រី', { accept: 'audio/mpeg,audio/mp4,audio/aac,audio/ogg,.mp3,.m4a' }), media.music && remove('music', media.music, 'តន្ត្រី')),
    ),
  );
}

/* ---------- Page: Settings ---------- */

function pageSettings(d) {
  const st = d.settings;
  const bot = d.bot;
  const botLink = bot.username ? `https://t.me/${bot.username}` : '';

  const form = h(
    'form',
    {
      class: 'card',
      onsubmit: async (event) => {
        event.preventDefault();
        const v = formValues(event.target);
        v.sides = [v.side0, v.side1];
        delete v.side0;
        delete v.side1;
        v.dressColors = [...event.target.querySelectorAll('input[name="dressColor"]')].map((el) => el.value);
        delete v.dressColor;
        await saveSettings(v);
      },
    },
    cardHead('ព័ត៌មានពិធីមង្គល', 'ភ្ញៀវមើលឃើញព័ត៌មានទាំងនេះ ក្នុងធៀបការ និងក្នុងបូត ត្រង់ 📅 ព័ត៌មាន និង 📍 ទីតាំង', linkButton('មើលធៀបការ', invitePage(), 'eye')),
    h(
      'div',
      { class: 'form-grid' },
      field('ឈ្មោះកូនកំលោះ និងកូនក្រមុំ', input({ name: 'coupleNames', value: st.coupleNames, maxlength: 100, placeholder: 'ឧ. សុខ ដារ៉ា & ចាន់ សុភា' }), { span: true, hint: 'ដាក់សញ្ញា & នៅចន្លោះឈ្មោះទាំងពីរ។ ធៀបការបង្ហាញឈ្មោះមួយបន្ទាត់ម្នាក់។' }),
      field('ថ្ងៃរៀបការ', input({ name: 'weddingDate', type: 'date', value: st.weddingDate })),
      field('ម៉ោងកម្មវិធី', input({ name: 'ceremonyTime', type: 'time', value: st.ceremonyTime }), { hint: 'ម៉ោងដែលបង្ហាញលើធៀបការ' }),
      field('ឈ្មោះទីកន្លែង', input({ name: 'venueName', value: st.venueName, maxlength: 120, placeholder: 'ឧ. ភោជនីយដ្ឋាន…' })),
      field('សម្លៀកបំពាក់', input({ name: 'dressCode', value: st.dressCode, maxlength: 200, placeholder: 'ឧ. ពណ៌ស និងមាស' })),
      field('ថ្ងៃតាមច័ន្ទគតិ', input({ name: 'lunarDate', value: st.lunarDate || '', maxlength: 200, placeholder: 'ឧ. ថ្ងៃសៅរ៍ ១១កើត ខែផល្គុន ឆ្នាំមមែ សប្តស័ក ព.ស. ២៥៧០' }), { span: true, hint: 'បង្ហាញនៅក្រោមថ្ងៃរៀបការ លើធៀបការ។' }),
      field('ពណ៌សម្លៀកបំពាក់', dressColorsEditor(st.dressColors || []), { span: true, hint: 'រហូតដល់ ៦ ពណ៌ បង្ហាញជារង្វង់ពណ៌ លើធៀបការ។' }),
      field('អាសយដ្ឋាន', textarea({ name: 'venueAddress', value: st.venueAddress, rows: 2 }), { span: true }),
      field('តំណផែនទី', input({ name: 'mapUrl', type: 'url', value: st.mapUrl, placeholder: 'https://maps.app.goo.gl/…' }), { span: true, hint: 'មិនចាំបាច់។ បើគ្មាន ភ្ញៀវនឹងទទួលបានការស្វែងរកអាសយដ្ឋានក្នុង Google Maps។' }),
      field('រយៈទទឹង (Latitude)', input({ name: 'latitude', type: 'number', step: 'any', value: st.latitude ?? '' }), { hint: 'មិនចាំបាច់៖ ផ្ញើទីតាំងលើផែនទី ក្នុង Telegram' }),
      field('រយៈបណ្តោយ (Longitude)', input({ name: 'longitude', type: 'number', step: 'any', value: st.longitude ?? '' })),
      field('សេចក្តីអញ្ជើញ', textarea({ name: 'inviteText', value: st.inviteText, rows: 4, placeholder: 'ទុកទំនេរ ដើម្បីប្រើសេចក្តីអញ្ជើញលំនាំដើម' }), { span: true, hint: 'អត្ថបទលើធៀបការ ឧ. ឈ្មោះមាតាបិតា និងពាក្យអញ្ជើញ។' }),
      field('ចំណងដៃ', textarea({ name: 'giftNote', value: st.giftNote, rows: 2, placeholder: 'ឧ. ABA៖ 000 000 000 (ឈ្មោះគណនី)' }), { span: true }),
      field('ព័ត៌មានទំនាក់ទំនង', textarea({ name: 'contactInfo', value: st.contactInfo, rows: 2, placeholder: 'ឧ. ទូរស័ព្ទមកបង ដារ៉ា៖ 012 345 678' }), { span: true }),
      field('ព័ត៌មានបន្ថែម', textarea({ name: 'extraInfo', value: st.extraInfo, rows: 2, placeholder: 'ចំណតរថយន្ត កន្លែងស្នាក់នៅ…' }), { span: true }),
      field('សារស្វាគមន៍ក្នុងបូត', textarea({ name: 'welcomeMessage', value: st.welcomeMessage, rows: 3, placeholder: 'ទុកទំនេរ ដើម្បីប្រើសារស្វាគមន៍លំនាំដើម' }), { span: true }),
      h('div', { class: 'form-section-title', text: 'ការឆ្លើយតប' }),
      check('rsvpOpen', st.rsvpOpen, 'បើកទទួលការឆ្លើយតប', 'បិទ ដើម្បីឈប់ទទួលការឆ្លើយតប'),
      check('inviteOnly', st.inviteOnly, 'សម្រាប់តែភ្ញៀវដែលបានអញ្ជើញ', 'មានតែភ្ញៀវក្នុងបញ្ជី (តំណ ឬលេខកូដអញ្ជើញ) ទេ ដែលអាចឆ្លើយតប'),
      field('ថ្ងៃផុតកំណត់ឆ្លើយតប', input({ name: 'rsvpDeadline', type: 'date', value: st.rsvpDeadline }), { hint: 'មិនចាំបាច់។ បិទការឆ្លើយតប ក្រោយថ្ងៃនេះ។' }),
      field('ចំនួនមនុស្សក្នុងមួយការអញ្ជើញ', input({ name: 'maxPartySize', type: 'number', min: 1, max: 20, value: st.maxPartySize }), { hint: 'លំនាំដើម រួមទាំងភ្ញៀវ។ អាចប្តូរសម្រាប់ភ្ញៀវម្នាក់ៗបាន។' }),
      field('ខាងទីមួយ', input({ name: 'side0', value: st.sides[0], maxlength: 30 })),
      field('ខាងទីពីរ', input({ name: 'side1', value: st.sides[1], maxlength: 30 })),
      check('askMeal', st.askMeal, 'សួរជម្រើសម្ហូប', 'មួយមុខក្នុងម្នាក់'),
      check('askPhone', st.askPhone, 'សួរលេខទូរស័ព្ទ', 'ភ្ញៀវអាចចែករំលែកដោយចុចតែម្តង ឬរំលង'),
      field('ជម្រើសម្ហូប', textarea({ name: 'mealOptions', value: st.mealOptions.join('\n'), rows: 4 }), { span: true, hint: 'មួយមុខក្នុងមួយបន្ទាត់' }),
    ),
    h('div', { class: 'form-actions' }, h('button', { class: 'btn btn-primary', type: 'submit', text: 'រក្សាទុកការកំណត់' })),
  );

  const botCard = h(
    'section',
    { class: 'card' },
    cardHead('បូត Telegram'),
    h('div', { class: 'pill' }, h('span', { class: 'dot', style: { background: botColor(bot) } }), h('strong', { text: botLabel(bot) }), bot.username && h('span', { class: 'muted', text: `@${bot.username}` })),
    bot.error && h('p', { class: 'form-error', text: bot.error }),
    botLink &&
      h(
        'div',
        { class: 'share-row', style: { marginTop: '12px' } },
        h('a', { class: 'link-text', href: botLink, target: '_blank', rel: 'noopener', text: botLink }),
        button('ចម្លង', () => copyText(botLink, 'បានចម្លងតំណ'), { small: true, iconName: 'copy' }),
        qrButton('QR code បូត Telegram', botLink, 'QR-Telegram'),
      ),
    h('p', { class: 'muted small', text: 'ចែករំលែកតំណនេះគ្រប់ទីកន្លែង៖ ធៀបការ QR code ក្រុមជជែក។ ដើម្បីឱ្យការឆ្លើយតបត្រូវនឹងបញ្ជីភ្ញៀវ សូមផ្ញើធៀបការផ្ទាល់ខ្លួនពីទំព័រភ្ញៀវ។' }),
  );

  const command = `/admin ${d.adminLinkCode}`;
  const adminCard = h(
    'section',
    { class: 'card' },
    cardHead('ការជូនដំណឹង', 'ទទួលសារក្នុង Telegram រាល់ពេលភ្ញៀវឆ្លើយតប ឬកែប្រែការឆ្លើយតប'),
    h(
      'ol',
      { class: 'steps' },
      h('li', null, 'បើក ', botLink ? h('a', { href: botLink, target: '_blank', rel: 'noopener', text: `@${bot.username}` }) : 'បូតរបស់អ្នក', ' ក្នុង Telegram។'),
      h('li', null, 'ផ្ញើសារនេះ៖ ', h('code', { text: command }), ' ', button('ចម្លង', () => copyText(command, 'បានចម្លង — សូមបិទភ្ជាប់ក្នុងការជជែកជាមួយបូត'), { small: true, iconName: 'copy' })),
    ),
    h('p', { class: 'muted small', text: 'លេខកូដនីមួយៗប្រើបានតែម្តង។ អ្នកទាំងពីរអាចភ្ជាប់គណនីរៀងៗខ្លួន ហើយអាចផ្ញើ /stats ដើម្បីមើលសង្ខេប។' }),
    d.admins.length
      ? h(
          'ul',
          { class: 'list' },
          d.admins.map((a) =>
            h(
              'li',
              null,
              h('span', { class: 'list-icon', 'aria-hidden': 'true', text: '🔔' }),
              h('div', { class: 'grow' }, h('div', { text: a.name || 'អ្នកប្រើ Telegram' }), h('div', { class: 'cell-sub', text: a.username ? `@${a.username}` : `ID ${a.chatId}` })),
              button(
                'ដកចេញ',
                async () => {
                  if (!(await ask(`បញ្ឈប់ការជូនដំណឹងសម្រាប់ ${a.name || 'គណនីនេះ'}?`, { ok: 'ដកចេញ' }))) return;
                  await api('DELETE', `/api/admins/${encodeURIComponent(a.chatId)}`);
                  toast('បានដកចេញ');
                  await load();
                },
                { small: true, variant: 'ghost' },
              ),
            ),
          ),
        )
      : h('p', { class: 'muted small', text: 'មិនទាន់មាននរណាម្នាក់ភ្ជាប់នៅឡើយ។' }),
    h(
      'div',
      { class: 'form-actions' },
      button(
        'លេខកូដថ្មី',
        async () => {
          await api('POST', '/api/admins/code', {});
          toast('បានបង្កើតលេខកូដថ្មី');
          await load();
        },
        { small: true },
      ),
    ),
  );

  const fileInput = h('input', {
    type: 'file',
    accept: 'application/json,.json',
    hidden: true,
    onchange: (event) => restoreBackup(event.target.files[0]),
  });
  const backupCard = h(
    'section',
    { class: 'card' },
    cardHead('ការបម្រុងទុក', 'ទាញយកទិន្នន័យទាំងអស់ ឬផ្ទេររវាងកុំព្យូទ័រ និង Cloudflare'),
    h('div', { class: 'row-wrap' }, button('ទាញយកច្បាប់បម្រុងទុក', downloadBackup, { small: true, iconName: 'download' }), button('ស្តារពីឯកសារ…', () => fileInput.click(), { small: true }), fileInput),
    h('p', { class: 'muted small', text: 'ការស្តារនឹងជំនួសភ្ញៀវ ផែនការ និងការកំណត់ទាំងអស់ ដោយទិន្នន័យក្នុងឯកសារ។' }),
  );

  return { body: h('div', { class: 'settings-grid' }, form, h('div', { class: 'content' }, mediaCard(d), botCard, adminCard, backupCard)) };
}

function downloadBackup() {
  if (window.WEDDING_DEMO) return toast('ការបម្រុងទុកដំណើរការក្នុងកម្មវិធីពិត។');
  window.location.href = '/api/backup';
}

async function restoreBackup(file) {
  if (!file) return;
  if (!(await ask(`ជំនួសទិន្នន័យទាំងអស់ ដោយ “${file.name}”? មិនអាចត្រឡប់វិញបានទេ។`, { ok: 'ស្តារ', danger: true }))) return;
  try {
    const result = await api('POST', '/api/restore', JSON.parse(await file.text()));
    toast(`បានស្តារ ${fmtInt(result.guests)} ការអញ្ជើញ`);
    await load();
  } catch (err) {
    toast(err instanceof SyntaxError ? 'ឯកសារនេះមិនមែនជាច្បាប់បម្រុងទុកត្រឹមត្រូវទេ។' : err.message, true);
  }
}

/* ---------- App shell ---------- */

function pageFromHash() {
  const key = window.location.hash.slice(1);
  return PAGES[key] ? key : 'overview';
}

function buildNav() {
  $('#nav').replaceChildren(
    ...Object.entries(PAGES).map(([key, p]) =>
      h('a', { href: `#${key}`, dataset: { page: key } }, icon(p.icon), h('span', { text: p.title }), key === 'guests' && h('span', { class: 'nav-count' })),
    ),
  );
}

function renderChrome(d) {
  const st = d.settings;
  const days = d.stats.daysToGo;
  // Keep each person's name on one line: "សុខ ដារ៉ា &" / "ចាន់ សុភា", never "… ចាន់" / "សុភា".
  const names = (st.coupleNames || 'អាពាហ៍ពិពាហ៍របស់យើង').split(/\s*&\s*/);
  $('#brand-names').replaceChildren(...names.flatMap((name, i) => [i ? ' & ' : '', h('span', { class: 'nowrap', text: name })]));
  $('#brand-date').textContent = st.weddingDate
    ? `${fmtDate(st.weddingDate, 'medium')}${days > 0 ? ` · នៅសល់ ${fmtInt(days)} ថ្ងៃ` : days === 0 ? ' · ថ្ងៃនេះហើយ!' : ''}`
    : 'មិនទាន់កំណត់ថ្ងៃ';
  for (const a of $('#nav').querySelectorAll('a')) {
    if (a.dataset.page === S.page) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  const count = $('#nav .nav-count');
  if (count) count.textContent = d.guests.length ? fmtInt(d.guests.length) : '';

  const bot = d.bot;
  $('#bot-status').replaceChildren(
    h('span', { class: 'dot', style: { background: botColor(bot), marginTop: '7px' } }),
    h('div', null, h('strong', { text: botLabel(bot) }), h('span', { text: bot.status === 'online' ? `@${bot.username}` : bot.error || '' })),
  );

  const needsSetup = !st.coupleNames || !st.weddingDate;
  $('#banner').replaceChildren(
    needsSetup && S.page !== 'settings'
      ? h('div', { class: 'banner' }, h('p', null, h('strong', { text: 'បំពេញការរៀបចំ៖ ' }), 'បញ្ចូលឈ្មោះ ថ្ងៃរៀបការ និងទីកន្លែង ដើម្បីឱ្យភ្ញៀវឃើញព័ត៌មានត្រឹមត្រូវ។'), h('a', { class: 'btn btn-sm', href: '#settings', text: 'បើកការកំណត់' }))
      : '',
  );
}

function render() {
  const d = S.data;
  if (!d) return;
  hideTip();
  const page = PAGES[S.page] || PAGES.overview;
  document.title = `${page.title} · ${d.settings.coupleNames || 'ផ្ទាំងគ្រប់គ្រងអាពាហ៍ពិពាហ៍'}`;
  renderChrome(d);
  const view = page.render(d);
  $('#page-title').textContent = page.title;
  $('#page-actions').replaceChildren(...(view.actions || []).filter(Boolean));
  $('#content').replaceChildren(view.body);
  fitSegLabels($('#content'));
}

async function load() {
  S.data = await api('GET', '/api/state');
  render();
}

/* Keep live pages fresh without clobbering anything the user is typing. */
function isEditing() {
  const el = document.activeElement;
  return Boolean(el && el.closest('#content') && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
}

function scheduleRefresh(ms) {
  clearTimeout(S.timer);
  S.timer = setTimeout(async () => {
    const sending = S.data?.broadcasts?.some((b) => b.status === 'sending');
    if (!document.hidden && !modal && !isEditing() && (PAGES[S.page]?.live || sending)) {
      try {
        await load();
      } catch {
        /* a failed refresh is retried on the next tick */
      }
    }
    if (!$('#app').hidden) scheduleRefresh(S.data?.broadcasts?.some((b) => b.status === 'sending') ? 2000 : 15000);
  }, ms);
}

function showLogin() {
  clearTimeout(S.timer);
  closeModal();
  S.data = null;
  $('#app').hidden = true;
  $('#login').hidden = false;
  $('#login-form').elements.password.focus();
}

async function enterApp() {
  $('#login').hidden = true;
  $('#app').hidden = false;
  S.page = pageFromHash();
  buildNav();
  await load();
  scheduleRefresh(15000);
}

const THEMES = { auto: '◐ ស្វ័យប្រវត្តិ', light: '☀ ភ្លឺ', dark: '☾ ងងឹត' };
function currentTheme() {
  try {
    return localStorage.getItem('theme') || 'auto';
  } catch {
    return 'auto';
  }
}
function applyTheme() {
  const theme = currentTheme();
  if (theme === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  const btn = $('#theme-btn');
  btn.textContent = THEMES[theme];
  btn.title = 'ប្តូររវាង ស្វ័យប្រវត្តិ ភ្លឺ និងងងឹត';
}

function wireChrome() {
  $('#login-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.target;
    const error = $('#login-error');
    try {
      await api('POST', '/api/login', { password: form.elements.password.value });
      form.reset();
      error.hidden = true;
      await enterApp();
    } catch (err) {
      error.textContent = err.message;
      error.hidden = false;
    }
  });
  $('#logout-btn').addEventListener('click', async () => {
    try {
      await api('POST', '/api/logout', {});
    } finally {
      showLogin();
    }
  });
  $('#theme-btn').addEventListener('click', () => {
    const keys = Object.keys(THEMES);
    const next = keys[(keys.indexOf(currentTheme()) + 1) % keys.length];
    try {
      localStorage.setItem('theme', next);
    } catch {
      /* private mode: theme just won't persist */
    }
    applyTheme();
  });
  window.addEventListener('hashchange', () => {
    S.page = pageFromHash();
    closeModal();
    render();
    window.scrollTo(0, 0);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && asking) asking.finish(false);
    else if (event.key === 'Escape' && modal) closeModal();
  });
  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => fitSegLabels($('#content')), 120);
  });
}

async function boot() {
  applyTheme();
  wireChrome();
  try {
    const session = await api('GET', '/api/session');
    if (session.authenticated) return await enterApp();
  } catch {
    /* fall through to the login form */
  }
  showLogin();
}

boot();
