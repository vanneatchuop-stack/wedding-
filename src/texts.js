/**
 * Everything guests read in Telegram lives here (in Khmer), so the bot is easy to reword.
 * Messages use Telegram's HTML mode: wrap anything a person typed in esc().
 * Numbers guests read are written with Khmer numerals (km), like a printed invitation.
 */
import { formatDate, formatTime, khmerDigits as km } from './util.js';

export const esc = (value) =>
  String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const coupleName = (st) => (st.coupleNames ? `<b>${esc(st.coupleNames)}</b>` : 'កូនកំលោះ និងកូនក្រមុំ');

export const MENU = {
  rsvp: '💌 ឆ្លើយតប',
  my: '📋 ការឆ្លើយតបរបស់ខ្ញុំ',
  details: '📅 ព័ត៌មាន',
  location: '📍 ទីតាំង',
  schedule: '🕐 កម្មវិធី',
  contact: '💬 ទំនាក់ទំនង',
};

export const BUTTONS = {
  rsvpNow: '💌 ឆ្លើយតបឥឡូវ',
  change: '✏️ កែប្រែការឆ្លើយតប',
  yes: '🥂 បាទ/ចាស ខ្ញុំនឹងមក',
  no: '😢 សូមទោស ខ្ញុំមិនអាចមកបាន',
  both: 'ទាំងពីរខាង', // also the value saved as the guest's side (public/app.js BOTH_SIDES)
  skip: 'រំលង',
  noDiet: 'គ្មានតម្រូវការពិសេស',
  sharePhone: '📱 ចែករំលែកលេខទូរស័ព្ទ',
  confirm: '✅ បញ្ជាក់',
  restart: '🔄 ចាប់ផ្តើមឡើងវិញ',
  cancel: '✖️ បោះបង់',
  map: '🗺 បើកផែនទី',
  openApp: '💒 បើកធៀបការ', // opens the Mini App (the invitation with a reply form)
  dashboard: '⚙️ បើកផ្ទាំងគ្រប់គ្រង', // the couple's dashboard inside Telegram
};

// The button beside the message box that opens the Mini App (keep it short).
export const MENU_APP = 'ធៀបការ';

// Mini App messages: plain text (the page shows them with textContent, not Telegram HTML).
export const APP = {
  badCode: 'រកមិនឃើញលេខកូដអញ្ជើញនេះទេ។ សូមពិនិត្យលេខកូដ ហើយសាកម្តងទៀត។',
  inviteUsed: 'ការអញ្ជើញនេះ បានភ្ជាប់ជាមួយគណនី Telegram ផ្សេងរួចហើយ។ បើជាការភ្លាំងភ្លាត់ សូមទាក់ទងម្ចាស់កម្មវិធី។',
  needCode: 'សូមបញ្ចូលលេខកូដអញ្ជើញរបស់អ្នកជាមុនសិន។',
  closed: 'ការឆ្លើយតបត្រូវបានបិទហើយ។',
  needName: 'សូមបញ្ចូលឈ្មោះពេញរបស់អ្នក។',
  needStatus: 'សូមជ្រើសរើសថា អ្នកអាចមក ឬមិនអាចមក។',
  needMeals: 'សូមជ្រើសរើសម្ហូបសម្រាប់មនុស្សម្នាក់ៗ។',
  badPhone: 'លេខទូរស័ព្ទនេះ ហាក់ដូចជាមិនត្រឹមត្រូវ។ សូមពិនិត្យម្តងទៀត ឬទុកចន្លោះទទេ។',
};

export const COMMANDS = [
  { command: 'rsvp', description: 'ឆ្លើយតបការអញ្ជើញ' },
  { command: 'myrsvp', description: 'មើល ឬកែប្រែការឆ្លើយតប' },
  { command: 'details', description: 'ថ្ងៃ ម៉ោង និងទីកន្លែង' },
  { command: 'location', description: 'ទីតាំងកម្មវិធី' },
  { command: 'schedule', description: 'កម្មវិធីថ្ងៃមង្គល' },
  { command: 'contact', description: 'ទំនាក់ទំនងម្ចាស់កម្មវិធី' },
  { command: 'cancel', description: 'បញ្ឈប់ការឆ្លើយតបដែលកំពុងធ្វើ' },
  { command: 'help', description: 'អ្វីដែលបូតនេះអាចធ្វើបាន' },
];

// Shown in Telegram before a guest presses Start (only if the couple has not written their own in @BotFather).
export const BOT_DESCRIPTION =
  'សូមស្វាគមន៍! 💍 នេះជាជំនួយការពិធីមង្គលការ។ ចុច «ចាប់ផ្តើម» ដើម្បីឆ្លើយតបការអញ្ជើញ និងមើលថ្ងៃ ម៉ោង ទីកន្លែង និងកម្មវិធី។';
export const BOT_SHORT_DESCRIPTION = 'ជំនួយការពិធីមង្គលការ — ឆ្លើយតបការអញ្ជើញ និងមើលព័ត៌មានកម្មវិធី 💍';

// ---------- Welcome & menu ----------

export function welcome(st, firstName) {
  const intro = st.welcomeMessage
    ? esc(st.welcomeMessage)
    : `សូមស្វាគមន៍មកកាន់ជំនួយការពិធីមង្គលការ របស់ ${coupleName(st)} 💍\n\n` +
      'នៅទីនេះ អ្នកអាចឆ្លើយតបការអញ្ជើញ និងមើលព័ត៌មានទាំងអស់សម្រាប់ថ្ងៃមង្គល។ សូមប្រើប៊ូតុងខាងក្រោមគ្រប់ពេល។';
  return `សួស្តី${firstName ? ` ${esc(firstName)}` : ''}! 👋\n\n${intro}`;
}

export const invitedHello = (name) => `💌 រកឃើញការអញ្ជើញរបស់អ្នកហើយ — សូមស្វាគមន៍ <b>${esc(name)}</b>!`;
export const ctaPending = 'តើអ្នកអាចអញ្ជើញមកចូលរួមអបអរសាទរជាមួយយើងខ្ញុំបានទេ? សូមចុចខាងក្រោម ដើម្បីឆ្លើយតប 👇';
export const ctaResponded = (status) =>
  status === 'attending'
    ? `អ្នកមានឈ្មោះក្នុងបញ្ជីភ្ញៀវរបស់យើងខ្ញុំហើយ ✅ ចុច ${MENU.my} ដើម្បីមើល ឬកែប្រែការឆ្លើយតប។`
    : `សូមអរគុណដែលបានប្រាប់ថា អ្នកមិនអាចមកបាន។ បើមានការផ្លាស់ប្តូរ សូមចុច ${MENU.my}។`;
export const badInvite =
  'តំណអញ្ជើញនេះ ហាក់ដូចជាមិនត្រឹមត្រូវ 🤔 អ្នកនៅតែអាចឆ្លើយតប តាមប៊ូតុងខាងក្រោម ឬសុំតំណថ្មីពីម្ចាស់កម្មវិធី។';
export const inviteUsed =
  'ការអញ្ជើញនេះ បានភ្ជាប់ជាមួយគណនី Telegram ផ្សេងរួចហើយ។ បើជាការភ្លាំងភ្លាត់ សូមទាក់ទងម្ចាស់កម្មវិធី។';

export function help(st) {
  return [
    `ខ្ញុំជាជំនួយការពិធីមង្គលការ របស់ ${coupleName(st)} 💍`,
    '',
    `${MENU.rsvp} — ឆ្លើយតបការអញ្ជើញ`,
    `${MENU.my} — មើល ឬកែប្រែការឆ្លើយតប`,
    `${MENU.details} — ថ្ងៃ ម៉ោង និងទីកន្លែង`,
    `${MENU.location} — ផ្លូវទៅកាន់ទីកន្លែង`,
    `${MENU.schedule} — កម្មវិធីថ្ងៃមង្គល`,
    `${MENU.contact} — ទំនាក់ទំនងម្ចាស់កម្មវិធី`,
  ].join('\n');
}

export const fallback = 'ខ្ញុំជាជំនួយការពិធីមង្គលការ 🤖 សូមប្រើប៊ូតុងខាងក្រោម ដើម្បីឆ្លើយតប ឬមើលព័ត៌មាន។';
export const unknownCommand = 'សូមទោស ខ្ញុំមិនស្គាល់ពាក្យបញ្ជានេះទេ។ សូមសាកប៊ូតុងខាងក្រោម 👇';
export const textOnly = 'សូមឆ្លើយជាអក្សរ 🙂';

// ---------- RSVP flow ----------

export const rsvpClosed = (st) =>
  st.contactInfo
    ? `ការឆ្លើយតបត្រូវបានបិទហើយ។ បើចង់ផ្លាស់ប្តូរអ្វីមួយ សូមទាក់ទងមកយើងខ្ញុំ៖\n\n${esc(st.contactInfo)}`
    : 'ការឆ្លើយតបត្រូវបានបិទហើយ។ បើមានការផ្លាស់ប្តូរ សូមទាក់ទងម្ចាស់កម្មវិធីដោយផ្ទាល់។';
export const askCode =
  'ការឆ្លើយតបនេះ សម្រាប់តែភ្ញៀវដែលបានអញ្ជើញ 💌\n\nសូមវាយ <b>លេខកូដអញ្ជើញ</b> ដែលមាននៅលើធៀបការរបស់អ្នក (ឧ. <code>K7M2XQ9P</code>)។';
export const badCode = 'សូមទោស រកមិនឃើញលេខកូដនេះទេ។ សូមពិនិត្យ ហើយសាកម្តងទៀត ឬវាយ /cancel ។';
export const rsvpStartNew = 'ល្អណាស់! តោះឆ្លើយតបការអញ្ជើញ — ចំណាយពេលតែមួយនាទីប៉ុណ្ណោះ ✨\n(វាយ /cancel គ្រប់ពេល ដើម្បីបញ្ឈប់។)';
export const rsvpStartKnown = (name, responded) =>
  responded
    ? `សួស្តី <b>${esc(name)}</b>! តោះកែប្រែការឆ្លើយតបរបស់អ្នក ✏️`
    : `សួស្តី <b>${esc(name)}</b>! តោះឆ្លើយតបការអញ្ជើញ — ចំណាយពេលតែមួយនាទីប៉ុណ្ណោះ ✨`;
export const askName = 'តើអ្នកឈ្មោះអ្វី? សូមវាយ <b>ឈ្មោះពេញ</b> របស់អ្នក។';
export const nameTooShort = 'សូមវាយឈ្មោះពេញរបស់អ្នក (យ៉ាងហោចណាស់ ២ តួអក្សរ)។';
export const askAttend = (st) =>
  `តើអ្នកអាចអញ្ជើញមកចូលរួម${st.weddingDate ? ` នា<b>${esc(formatDate(st.weddingDate))}</b>` : ''} បានទេ?`;
export const askSide = (st) => `តើអ្នកជាភ្ញៀវ <b>${esc(st.sides[0])}</b> ឬ <b>${esc(st.sides[1])}</b>?`;
export const askParty = (max) => `តើមានប៉ុន្មាននាក់ នឹងមកចូលរួម <b>រួមទាំងអ្នកផង</b>? (រហូតដល់ ${km(max)} នាក់)`;
export const askCompanions = (n) =>
  n === 1
    ? 'តើ <b>អ្នកមកជាមួយ</b> ឈ្មោះអ្វី?'
    : `សូមវាយ <b>ឈ្មោះអ្នកមកជាមួយទាំង ${km(n)} នាក់</b> ដោយញែកដោយសញ្ញាក្បៀស (,)។`;
export const partyLabel = (n) => `${km(n)} នាក់`;

export function personLabel(d, index) {
  if (index === 0) return 'អ្នក';
  return d.companions?.[index - 1] || `ភ្ញៀវទី ${km(index + 1)}`;
}

export function askMeal(d, index) {
  const progress = d.partySize > 1 ? ` (${km(index + 1)}/${km(d.partySize)})` : '';
  return index === 0
    ? `🍽 តើ <b>អ្នក</b> ចង់បានម្ហូបអ្វី?${progress}`
    : `🍽 ចុះសម្រាប់ <b>${esc(personLabel(d, index))}</b> វិញ?${progress}`;
}

export const askDietary =
  'តើមាន <b>អាឡែហ្ស៊ី ឬតម្រូវការអាហារពិសេស</b> ដែលយើងខ្ញុំគួរដឹងទេ? សូមវាយខាងក្រោម ឬចុចប៊ូតុង។';
export const askPhone =
  'សូមចែករំលែក <b>លេខទូរស័ព្ទ</b> ក្នុងករណីយើងខ្ញុំត្រូវទាក់ទងអ្នក។ ចុចប៊ូតុងខាងក្រោម វាយលេខ ឬចុច «រំលង»។';
export const badPhone = 'នេះមិនដូចលេខទូរស័ព្ទទេ។ សូមវាយដូចជា <code>012 345 678</code> ឬចុច «រំលង»។';
export const thanksPhone = 'សូមអរគុណ! 📱';
export const ok = '👍';
export const askMessage = (hasPrevious) =>
  `💌 តើអ្នកចង់ផ្ញើ <b>ពាក្យជូនពរ</b> ដល់កូនកំលោះ និងកូនក្រមុំទេ?${hasPrevious ? ' (ចុច «រំលង» ដើម្បីរក្សាសារមុនរបស់អ្នក។)' : ''}`;
export const useButtons = 'សូមចុចប៊ូតុងណាមួយខាងលើ 👆';
export const continueRsvp = '↩️ តោះបន្តការឆ្លើយតបរបស់អ្នក៖';
export const expired = 'ប៊ូតុងនេះលែងប្រើបានហើយ។';
export const cancelled = `បានបោះបង់ការឆ្លើយតប។ អ្នកអាចចាប់ផ្តើមម្តងទៀតគ្រប់ពេល ដោយចុច ${MENU.rsvp}។`;
export const nothingToCancel = 'គ្មានអ្វីត្រូវបោះបង់ទេ 🙂';
export const confirmed = '✅ បានបញ្ជាក់';

export function summary(d, { title = '📝 <b>សូមពិនិត្យការឆ្លើយតបរបស់អ្នក</b>', table = '' } = {}) {
  const lines = [title, '', `👤 <b>ឈ្មោះ៖</b> ${esc(d.name)}`];
  if (d.status === 'attending') {
    lines.push('✅ <b>មកចូលរួម៖</b> បាទ/ចាស');
    lines.push(`👥 <b>ចំនួន៖</b> ${partyLabel(d.partySize || 1)}`);
    if (d.companions?.length) lines.push(`🧑‍🤝‍🧑 <b>អ្នកមកជាមួយ៖</b> ${esc(d.companions.join(', '))}`);
    if (d.meals?.length) {
      lines.push(`🍽 <b>ម្ហូប៖</b> ${d.meals.map((m, i) => `${esc(personLabel(d, i))}៖ ${esc(m)}`).join(' · ')}`);
    }
    lines.push(`🥗 <b>តម្រូវការអាហារ៖</b> ${d.dietary ? esc(d.dietary) : 'គ្មាន'}`);
  } else if (d.status === 'declined') {
    lines.push('❌ <b>មកចូលរួម៖</b> មិនអាចមកបាន');
  }
  if (d.side) lines.push(`💞 <b>ភ្ញៀវ៖</b> ${esc(d.side)}`);
  if (d.phone) lines.push(`📱 <b>លេខទូរស័ព្ទ៖</b> ${esc(d.phone)}`);
  if (d.message) lines.push(`💌 <b>ពាក្យជូនពរ៖</b> ${esc(d.message)}`);
  if (table) lines.push('', `🪑 <b>តុរបស់អ្នក៖</b> ${esc(table)}`);
  return lines.join('\n');
}

export function thanks(g, st) {
  const until = st.rsvpDeadline ? ` មុន${esc(formatDate(st.rsvpDeadline, 'dayMonth'))}` : '';
  if (g.status === 'attending') {
    return (
      `🎉 សូមអរគុណ <b>${esc(g.name)}</b>! ការឆ្លើយតបរបស់អ្នកត្រូវបានបញ្ជាក់ — យើងខ្ញុំទន្ទឹងរង់ចាំអបអរសាទរជាមួយអ្នក` +
      `${g.partySize > 1 ? ' និងអ្នកមកជាមួយ' : ''}!\n\nអ្នកអាចមើល ឬកែប្រែការឆ្លើយតប${until} ដោយចុច ${MENU.my}។`
    );
  }
  return `💐 សូមអរគុណដែលបានប្រាប់យើងខ្ញុំ <b>${esc(g.name)}</b>។ យើងខ្ញុំនឹងនឹកអ្នក!\n\nបើមានការផ្លាស់ប្តូរ សូមចុច ${MENU.rsvp} ម្តងទៀត${until}។`;
}

export const notReplied = 'អ្នកមិនទាន់បានឆ្លើយតបនៅឡើយ។ សូមចុចខាងក្រោម ដើម្បីឆ្លើយតប 👇';
export const notRepliedNamed = (name) => `សួស្តី <b>${esc(name)}</b>! អ្នកមិនទាន់បានឆ្លើយតបនៅឡើយ។ សូមចុចខាងក្រោម ដើម្បីឆ្លើយតប 👇`;
export const myRsvpTitle = '📋 <b>ការឆ្លើយតបរបស់អ្នក</b>';

// ---------- Event information ----------

export function details(st, days, rsvpOpen) {
  const lines = [st.coupleNames ? `💍 <b>សិរីមង្គលអាពាហ៍ពិពាហ៍</b>\n<b>${esc(st.coupleNames)}</b>` : '💍 <b>ព័ត៌មានពិធីមង្គលការ</b>', ''];
  const before = lines.length;
  if (st.weddingDate) lines.push(`📅 <b>កាលបរិច្ឆេទ៖</b> ${esc(formatDate(st.weddingDate))}`);
  if (st.ceremonyTime) lines.push(`🕓 <b>ម៉ោង៖</b> ${esc(formatTime(st.ceremonyTime))}`);
  if (st.venueName) lines.push(`🏛 <b>ទីកន្លែង៖</b> ${esc(st.venueName)}`);
  if (st.venueAddress) lines.push(`📍 ${esc(st.venueAddress)}`);
  if (st.dressCode) lines.push(`👗 <b>សម្លៀកបំពាក់៖</b> ${esc(st.dressCode)}`);
  if (lines.length === before) lines.push('ព័ត៌មាននឹងប្រកាសឆាប់ៗនេះ ✨');
  if (st.giftNote) lines.push('', `🎁 <b>ចំណងដៃ៖</b> ${esc(st.giftNote)}`);
  if (st.extraInfo) lines.push('', esc(st.extraInfo));
  if (days != null && days > 0) lines.push('', `⏳ <b>នៅសល់ ${km(days)} ថ្ងៃទៀត!</b>`);
  if (days === 0) lines.push('', '🎉 <b>ថ្ងៃនេះហើយ!</b>');
  if (rsvpOpen && st.rsvpDeadline) lines.push(`📝 សូមឆ្លើយតបមុន${esc(formatDate(st.rsvpDeadline, 'dayMonth'))}។`);
  return lines.join('\n');
}

export const venueFallback = 'ទីកន្លែងកម្មវិធី';
export const locationSoon = 'ទីតាំងនឹងប្រកាសឆាប់ៗនេះ 📍';
export const location = (st) =>
  [`📍 <b>${esc(st.venueName || venueFallback)}</b>`, st.venueAddress ? esc(st.venueAddress) : ''].filter(Boolean).join('\n');

export function schedule(items) {
  if (!items.length) return 'កម្មវិធីនឹងចែករំលែកឆាប់ៗនេះ 🕐';
  const rows = items.map(
    (it) =>
      `<b>${esc(formatTime(it.time) || '—')}</b>  ${esc(it.title)}${it.description ? `\n<i>${esc(it.description)}</i>` : ''}`,
  );
  return `🕐 <b>កម្មវិធីថ្ងៃមង្គល</b>\n\n${rows.join('\n\n')}`;
}

export const contact = (st) =>
  st.contactInfo
    ? `💬 <b>មានសំណួរ?</b>\n\n${esc(st.contactInfo)}`
    : '💬 បើមានសំណួរ សូមទាក់ទងកូនកំលោះ ឬកូនក្រមុំដោយផ្ទាល់។';

// ---------- Admins (the couple) ----------

export const myId = (id) => `លេខសម្គាល់ Telegram របស់អ្នកគឺ <code>${esc(id)}</code>`;
export const notAdmin = 'ពាក្យបញ្ជានេះ សម្រាប់តែម្ចាស់កម្មវិធីប៉ុណ្ណោះ។';
export const adminLinked = (hasDashboard) =>
  '🔔 បានភ្ជាប់រួចរាល់! អ្នកនឹងទទួលសារនៅទីនេះ រាល់ពេលភ្ញៀវឆ្លើយតប។ ផ្ញើ /stats គ្រប់ពេល ដើម្បីមើលសង្ខេប។' +
  (hasDashboard ? '\n\n⚙️ អ្នកក៏អាចគ្រប់គ្រងអ្វីៗទាំងអស់ក្នុង Telegram ផងដែរ៖ ចុចប៊ូតុងខាងក្រោម ឬប៊ូតុង «ធៀបការ» ក្បែរប្រអប់សរសេរសារ។' : '');
export const adminBadCode = 'លេខកូដមិនត្រឹមត្រូវទេ។ សូមចម្លងលេខកូដបច្ចុប្បន្ន ពីទំព័រ «ការកំណត់» ក្នុងផ្ទាំងគ្រប់គ្រង។';
export const adminLocked = 'វាយលេខកូដខុសច្រើនដងពេក។ សូមព្យាយាមម្តងទៀត ក្នុងរយៈពេលមួយម៉ោង។';

export function adminRsvp(g, isFirst) {
  const lines = [isFirst ? '🔔 <b>ការឆ្លើយតបថ្មី</b>' : '✏️ <b>ការឆ្លើយតបត្រូវបានកែប្រែ</b>', ''];
  if (g.status === 'attending') {
    lines.push(`✅ <b>${esc(g.name)}</b> នឹងមកចូលរួម — ${partyLabel(g.partySize)}`);
    if (g.companions.length) lines.push(`👥 ជាមួយ ${esc(g.companions.join(', '))}`);
    if (g.meals.length) lines.push(`🍽 ${esc(g.meals.join(', '))}`);
    if (g.dietary) lines.push(`🥗 ${esc(g.dietary)}`);
  } else {
    lines.push(`❌ <b>${esc(g.name)}</b> មិនអាចមកបាន`);
  }
  if (g.message) lines.push(`💌 “${esc(g.message)}”`);
  return lines.join('\n');
}

export function stats(s) {
  const lines = [
    '📊 <b>សង្ខេបការឆ្លើយតប</b>',
    '',
    `✅ មកចូលរួម៖ <b>${partyLabel(s.attendingPeople)}</b> (${km(s.attendingParties)} ការអញ្ជើញ)`,
    `❌ មិនអាចមក៖ ${km(s.declinedParties)}`,
    `⏳ មិនទាន់ឆ្លើយតប៖ ${km(s.pendingParties)}`,
  ];
  if (s.meals.length) lines.push('', `🍽 ${s.meals.map((m) => `${esc(m.label)}៖ ${km(m.value)}`).join(' · ')}`);
  if (s.daysToGo != null && s.daysToGo >= 0) lines.push('', `💍 នៅសល់ ${km(s.daysToGo)} ថ្ងៃ`);
  return lines.join('\n');
}
