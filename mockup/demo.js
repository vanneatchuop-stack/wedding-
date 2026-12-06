/* Mockup mode: runs the real dashboard (../public/app.js) and the guests' invitation (../public/invite.js)
   on made-up sample data, with no server. Every /api call is answered here, in memory.
   Nothing is saved; reload to start over. The couple, guests and businesses are fictional. */
(() => {
  window.WEDDING_DEMO = true;

  const DAY = 86_400_000;
  const HOUR = 3_600_000;
  const ago = (ms) => new Date(Date.now() - ms).toISOString();
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const inDays = (n) => ymd(new Date(Date.now() + n * DAY));
  let seq = 0;
  const id = () => `demo${(seq += 1)}`;

  // Seeded, so every guest keeps the same invitation code on each reload (invite.html#CODE links keep working).
  // preview.html opens three guests by code (T3JSCKMD, XE6JAZKS, 97CB3U5P), so those are written out below.
  let seed = 20270425;
  const random = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const code = () => Array.from({ length: 8 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(random() * 32)]).join('');
  const chatId = () => 100000 + Math.floor(random() * 900000);

  // Same as src/defaults.js and src/model.js.
  const TIMEFRAMES = ['មុន ១២ ខែ ឬច្រើនជាងនេះ', 'មុន ៩–១២ ខែ', 'មុន ៦–៩ ខែ', 'មុន ៣–៦ ខែ', 'មុន ១–៣ ខែ', 'ខែចុងក្រោយ', 'សប្តាហ៍រៀបការ', 'ក្រោយរៀបការ'];
  const AUDIENCES = { all: 'ភ្ញៀវទាំងអស់', attending: 'មកចូលរួម', declined: 'មិនអាចមក', pending: 'មិនទាន់ឆ្លើយតប' };
  const BRIDE = 'ខាងកូនក្រមុំ';
  const GROOM = 'ខាងកូនកំលោះ';
  const FAMILY = 'គ្រួសារ';
  const FRIENDS = 'មិត្តភក្តិ';
  const WORK = 'ការងារ';

  function guest(name, fields = {}) {
    return {
      id: id(), name, phone: '', side: '', group: '', table: '', notes: '', maxPartySize: null,
      status: 'pending', partySize: null, companions: [], meals: [], dietary: '', message: '',
      inviteCode: code(), telegramId: null, telegramUsername: '', telegramName: '', telegramBlocked: false,
      source: 'dashboard', createdAt: ago(30 * DAY), updatedAt: ago(10 * DAY), respondedAt: null,
      ...fields,
    };
  }
  const yes = (hoursAgo, fields) => ({ status: 'attending', respondedAt: ago(hoursAgo * HOUR), updatedAt: ago(hoursAgo * HOUR), telegramId: chatId(), ...fields });
  const no = (hoursAgo, fields) => ({ status: 'declined', partySize: 0, respondedAt: ago(hoursAgo * HOUR), updatedAt: ago(hoursAgo * HOUR), telegramId: chatId(), ...fields });

  const db = {
    settings: {
      coupleNames: 'សុខ ដារ៉ា & ចាន់ សុភា',
      weddingDate: inDays(140),
      ceremonyTime: '17:00',
      venueName: 'សាលមង្គលការ ផ្កាឈូកមាស',
      venueAddress: 'ផ្លូវលេខ ១២៣ សង្កាត់ទួលទំពូង ខណ្ឌចំការមន រាជធានីភ្នំពេញ',
      mapUrl: '',
      latitude: null,
      longitude: null,
      dressCode: 'សម្លៀកបំពាក់ប្រពៃណីខ្មែរ ឬសម្លៀកបំពាក់ផ្លូវការ',
      giftNote: 'វត្តមានរបស់លោកអ្នក គឺជាកាដូដ៏មានតម្លៃបំផុតសម្រាប់យើងខ្ញុំ។',
      contactInfo: 'ព័ត៌មានបន្ថែម សូមទាក់ទង ដារ៉ា៖ ០១២ ៣៤៥ ៦៧៨',
      extraInfo: 'មានចំណតរថយន្តដោយឥតគិតថ្លៃ នៅមុខសាល។',
      welcomeMessage: '',
      inviteText: '',
      rsvpOpen: true,
      rsvpDeadline: inDays(110),
      inviteOnly: false,
      maxPartySize: 4,
      askMeal: false,
      mealOptions: ['សាច់មាន់', 'សាច់គោ', 'ត្រី', 'បួស'],
      askPhone: true,
      sides: [BRIDE, GROOM],
      currency: '$',
      totalBudget: 28000,
    },
    guests: [
      guest('លោក ហេង សុវណ្ណារ៉ា', yes(2, { inviteCode: 'T3JSCKMD', partySize: 2, companions: ['លោកស្រី ហេង ចន្ថា'], side: BRIDE, group: FAMILY, table: '1', telegramUsername: 'sovannara_h', message: 'សូមជូនពរឱ្យប្អូនទាំងពីរ មានសុភមង្គល និងស្រឡាញ់គ្នារហូតដល់ចាស់ជរា! 💐' })),
      guest('កញ្ញា លី ស្រីនាង', yes(30, { partySize: 1, side: GROOM, group: FRIENDS, table: '4', telegramUsername: 'sreyneang_l', message: 'អបអរសាទរ!! 🎉 រង់ចាំរាំជាមួយគ្នា!' })),
      guest('លោក ឈឹម វិសាល', yes(50, { partySize: 3, companions: ['អ្នកស្រី ឈឹម សុគន្ធា', 'ឈឹម ពិសិដ្ឋ'], side: BRIDE, group: FAMILY, table: '2', telegramUsername: 'visal_c' })),
      guest('លោកយាយ ម៉ៅ សារ៉ន', yes(70, { partySize: 1, side: GROOM, group: FAMILY, table: '1', telegramName: 'យាយ សារ៉ន', message: 'ចៅសម្លាញ់ យាយសប្បាយចិត្តណាស់។ សូមឱ្យចៅទាំងពីរ រស់នៅជាមួយគ្នាដោយសុខសាន្ត។' })),
      guest('លោក ពេជ្រ រតនា', no(26, { inviteCode: 'XE6JAZKS', side: GROOM, group: WORK, telegramUsername: 'ratana_p', message: 'សូមអភ័យទោស ដែលមិនអាចចូលរួមបាន។ សូមជូនពរឱ្យថ្ងៃមង្គលប្រព្រឹត្តទៅដោយរលូន!' })),
      guest('លោក ស៊ុន វណ្ណៈ', yes(90, { partySize: 2, companions: ['ស៊ុន ម៉ាលីស'], side: GROOM, group: FRIENDS, table: '4', telegramUsername: 'vannak_s' })),
      guest('កញ្ញា អ៊ុក សុធារី', { side: BRIDE, group: FRIENDS, telegramId: chatId(), telegramUsername: 'sotheary_o' }),
      guest('លោក គឹម សុខា', { inviteCode: '97CB3U5P', side: GROOM, group: WORK }),
      guest('អ្នកស្រី ទេព បុប្ផា', yes(5, { partySize: 2, companions: ['លោក ទេព វិចិត្រ'], dietary: 'មិនហូបគ្រឿងសមុទ្រ', side: BRIDE, group: FRIENDS, table: '3', telegramUsername: 'bopha_t' })),
      guest('លោក ណុប សំណាង', no(120, { side: BRIDE, group: WORK, telegramUsername: 'samnang_n' })),
      guest('កញ្ញា សៅ ច័ន្ទមុនី', yes(140, { partySize: 1, side: BRIDE, group: FRIENDS, table: '3', telegramUsername: 'chanmony_s' })),
      guest('លោក ផល្លា ប៊ុនថន', { side: GROOM, group: FRIENDS }),
      guest('លោក អ៊ឹង សុផល', yes(72, { partySize: 4, companions: ['អ្នកស្រី អ៊ឹង ស្រីពៅ', 'អ៊ឹង ដាវីត', 'អ៊ឹង ម៉ានិត'], side: GROOM, group: FAMILY, table: '2', telegramUsername: 'sophal_u', message: 'ក្មេងៗរំភើបណាស់ ដែលនឹងបានទៅចូលរួម!' })),
      guest('កញ្ញា យិន ស្រីល័ក្ខ', yes(160, { partySize: 1, side: BRIDE, group: WORK, table: '5', telegramUsername: 'sreyleak_y' })),
      guest('លោក ជា វុទ្ធី', { side: GROOM, group: FAMILY }),
      guest('អ្នកស្រី សំ គន្ធា', yes(180, { partySize: 2, companions: ['លោក សំ ពិសី'], side: BRIDE, group: FAMILY, table: '1', telegramUsername: 'kunthea_s' })),
      guest('លោក ឡុង ពិសិដ្ឋ', no(200, { side: GROOM, group: FRIENDS, telegramUsername: 'piseth_l' })),
      guest('កញ្ញា ហ៊ាង ម៉ានី', { side: BRIDE, group: WORK, telegramId: chatId(), telegramUsername: 'many_h' }),
      guest('លោក ខៀវ សម្បត្តិ', yes(210, { partySize: 1, side: GROOM, group: WORK, table: '5', telegramUsername: 'sambath_k' })),
      guest('កញ្ញា ទូច ស្រីពេជ្រ', { side: BRIDE, group: FRIENDS }),
      guest('លោក រស់ ចំរើន', yes(230, { partySize: 2, companions: ['អ្នកស្រី រស់ សុខលី'], dietary: 'ហូបបួស', side: GROOM, group: FRIENDS, telegramUsername: 'chamroeun_r' })),
      guest('អ្នកស្រី ឆាយ សុខុម', { side: BRIDE, group: FAMILY }),
    ],
    tasks: [],
    budget: [
      ['ទីកន្លែង', 'ភោជនីយដ្ឋាន ឬរោងការ', 'សាលមង្គលការ ផ្កាឈូកមាស', 3000, 3200, 1500],
      ['ម្ហូបអាហារ', 'តុភ្ញៀវ និងភេសជ្ជៈ', 'សាលមង្គលការ ផ្កាឈូកមាស', 9000, 9600, 3000],
      ['ថតរូប', 'អ្នកថតរូប', 'ស្ទូឌីយោ ពន្លឺថ្ងៃ', 1500, 1400, 700],
      ['វីដេអូ', 'អ្នកថតវីដេអូ', '', 1000, 0, 0],
      ['ហាងកូនក្រមុំ', 'សម្លៀកបំពាក់ និងតុបតែងមុខ', 'ហាងកូនក្រមុំ ស្រីស្រស់', 2500, 2500, 1250],
      ['តុបតែង', 'រោងការ ផ្កា និងការតុបតែង', '', 1500, 0, 0],
      ['តន្ត្រី', 'ភ្លេងការ និងក្រុមតន្ត្រី', 'ក្រុមភ្លេងការ ដួងចិត្ត', 800, 750, 300],
      ['ពិធីប្រពៃណី', 'លោកអាចារ្យ និងបច្ច័យព្រះសង្ឃ', '', 500, 450, 450],
      ['ជំនូន', 'ផ្លែឈើ និងជំនូនហែ', '', 1200, 0, 0],
      ['ធៀបការ', 'បោះពុម្ពធៀបការ', 'រោងពុម្ព អក្សរមាស', 300, 280, 280],
      ['ចិញ្ចៀន', 'ចិញ្ចៀនរៀបការ', '', 2000, 2100, 2100],
      ['ពិធីករ', 'ពិធីករ', '', 300, 0, 0],
      ['ការធ្វើដំណើរ', 'រថយន្ត', '', 400, 0, 0],
      ['ក្រេបទឹកឃ្មុំ', 'ការធ្វើដំណើរ និងកន្លែងស្នាក់នៅ', '', 2500, 0, 0],
    ].map(([category, item, vendor, estimated, actual, paid]) => ({ id: id(), category, item, vendor, estimated, actual, paid, notes: '' })),
    schedule: [
      ['06:30', 'ជួបជុំភ្ញៀវកិត្តិយស', 'រៀបចំពិធីហែជំនូន'],
      ['07:00', 'ពិធីហែជំនូន', 'ហែជំនូនចូលរោងជ័យ និងពិសាអាហារពេលព្រឹក'],
      ['08:00', 'ពិធីជូនបណ្តាការ និងបំពាក់ចិញ្ចៀន', ''],
      ['09:00', 'ពិធីសូត្រមន្តចម្រើនព្រះបរិត្ត', ''],
      ['10:00', 'ពិធីកាត់សក់បង្កក់សិរី', ''],
      ['11:00', 'ពិធីសំពះផ្ទឹម និងចងដៃ', ''],
      ['12:00', 'អាហារថ្ងៃត្រង់', ''],
      ['17:00', 'ពិធីជប់លៀងអាពាហ៍ពិពាហ៍', 'អញ្ជើញភ្ញៀវកិត្តិយសពិសាភោជនាហារ'],
    ].map(([time, title, description]) => ({ id: id(), time, title, description })),
    broadcasts: [
      { id: id(), audience: 'pending', text: 'សួស្តី {name}! 💌 សូមរំលឹកដោយក្តីគោរព៖ សូមជួយប្រាប់យើងខ្ញុំផង ថាតើអ្នកអាចអញ្ជើញចូលរួមពិធីមង្គលការរបស់យើងខ្ញុំ បានដែរឬទេ។ សូមចុចប៊ូតុងខាងក្រោមដើម្បីឆ្លើយតប — ចំណាយពេលតែមួយនាទីប៉ុណ្ណោះ។', rsvpButton: true, total: 5, sent: 5, failed: 0, status: 'done', createdAt: ago(2 * DAY), finishedAt: ago(2 * DAY) },
      { id: id(), audience: 'all', text: 'សូមរក្សាទុកថ្ងៃនេះ! 💍 សុខ ដារ៉ា & ចាន់ សុភា នឹងរៀបមង្គលការ។ សូមចុច 💌 ឆ្លើយតប ក្នុងការជជែកនេះ ដើម្បីឆ្លើយតប។', rsvpButton: true, total: 14, sent: 13, failed: 1, status: 'done', createdAt: ago(40 * DAY), finishedAt: ago(40 * DAY) },
    ],
    activity: [
      ['rsvp', 'លោក ហេង សុវណ្ណារ៉ា បានឆ្លើយតប៖ មកចូលរួម (2 នាក់)', 2 * HOUR],
      ['rsvp', 'អ្នកស្រី ទេព បុប្ផា បានកែប្រែការឆ្លើយតប៖ មកចូលរួម (2 នាក់)', 5 * HOUR],
      ['link', 'កញ្ញា ហ៊ាង ម៉ានី បានបើកការអញ្ជើញ', 20 * HOUR],
      ['rsvp', 'លោក ពេជ្រ រតនា បានឆ្លើយតប៖ មិនអាចមក', 26 * HOUR],
      ['broadcast', 'បានផ្ញើសារដល់ 5 នៃ 5 ការអញ្ជើញ', 2 * DAY],
      ['rsvp', 'លោក អ៊ឹង សុផល បានឆ្លើយតប៖ មកចូលរួម (4 នាក់)', 3 * DAY],
      ['guest', 'បានបន្ថែមភ្ញៀវ 6 នាក់ ទៅក្នុងបញ្ជី', 6 * DAY],
      ['admin', 'ដារ៉ា បានភ្ជាប់ Telegram ជាម្ចាស់កម្មវិធី', 10 * DAY],
    ].map(([type, text, msAgo]) => ({ id: id(), type, text, at: ago(msAgo) })),
    admins: [{ chatId: 1001, name: 'ដារ៉ា', username: 'dara_example', linkedAt: ago(10 * DAY) }],
    adminLinkCode: code(),
  };

  // The starter checklist from src/defaults.js: early planning is done, a few current tasks have due dates.
  const CHECKLIST = {
    'មុន ១២ ខែ ឬច្រើនជាងនេះ': ['ពិភាក្សាថវិកាសរុប ជាមួយគ្រួសារទាំងពីរខាង', 'សួរលោកអាចារ្យ ដើម្បីជ្រើសរើសថ្ងៃមង្គល', 'រៀបចំបញ្ជីភ្ញៀវបឋម', 'កក់ភោជនីយដ្ឋាន ឬទីតាំងរៀបការ', 'រៀបចំពិធីភ្ជាប់ពាក្យ (ស្តីដណ្តឹង)'],
    'មុន ៩–១២ ខែ': ['កក់ហាងកូនក្រមុំ (សម្លៀកបំពាក់ និងតុបតែងមុខ)', 'កក់អ្នកថតរូប និងវីដេអូ', 'កក់លោកអាចារ្យ និងពិធីករ', 'កក់ភ្លេងការ និងក្រុមតន្ត្រី', 'ជ្រើសរើសអ្នកកំដរកូនកំលោះ និងកូនក្រមុំ'],
    'មុន ៦–៩ ខែ': ['ថតរូបអនុស្សាវរីយ៍មុនថ្ងៃរៀបការ', 'កក់អ្នកតុបតែងរោងការ និងផ្កា', 'រៀបចំធៀបការ', 'ផ្ញើតំណធៀបការទៅភ្ញៀវ ដើម្បីទុកថ្ងៃ', 'គ្រោងដំណើរក្រេបទឹកឃ្មុំ'],
    'មុន ៣–៦ ខែ': ['ទិញចិញ្ចៀនរៀបការ', 'កុម្ម៉ង់ផ្លែឈើ និងជំនូនសម្រាប់ពិធីហែជំនូន', 'និមន្តព្រះសង្ឃ សម្រាប់ពិធីសូត្រមន្ត', 'កក់រថយន្ត សម្រាប់កូនកំលោះ កូនក្រមុំ និងភ្ញៀវ', 'សាកល្បងម្ហូប និងជ្រើសរើសម៉ឺនុយ'],
    'មុន ១–៣ ខែ': ['ផ្ញើធៀបការផ្ទាល់ខ្លួន ដល់ភ្ញៀវម្នាក់ៗ', 'សាកសម្លៀកបំពាក់ចុងក្រោយ', 'រៀបចំលំដាប់ពិធីទាំងមូល ជាមួយលោកអាចារ្យ', 'ចុះបញ្ជីអាពាហ៍ពិពាហ៍ នៅសាលាឃុំ ឬសង្កាត់', 'បញ្ជាក់ការកក់ ជាមួយអ្នកផ្គត់ផ្គង់ទាំងអស់'],
    'ខែចុងក្រោយ': ['ផ្ញើសាររំលឹក ទៅភ្ញៀវដែលមិនទាន់ឆ្លើយតប', 'ប្រាប់ចំនួនតុភ្ញៀវចុងក្រោយ ទៅភោជនីយដ្ឋាន', 'រៀបចំប្លង់តុ និងកំណត់តុឱ្យភ្ញៀវ', 'រៀបចំប្រអប់ចំណងដៃ និងសៀវភៅកត់ត្រា', 'រៀបចំប្រាក់ទូទាត់ចុងក្រោយ ឱ្យអ្នកផ្គត់ផ្គង់'],
    'សប្តាហ៍រៀបការ': ['បញ្ជាក់ម៉ោងមកដល់ ជាមួយអ្នកផ្គត់ផ្គង់ទាំងអស់', 'ផ្ញើទីតាំង និងកម្មវិធី ទៅភ្ញៀវ', 'ប្រគល់ការងារថ្ងៃមង្គល ឱ្យអ្នកជំនួយដែលទុកចិត្ត', 'រៀបចំកាបូប សម្រាប់ដំណើរក្រេបទឹកឃ្មុំ', 'សម្រាក និងរីករាយ!'],
    'ក្រោយរៀបការ': ['រាប់ និងកត់ត្រាចំណងដៃ', 'ផ្ញើសារអរគុណ ទៅភ្ញៀវ', 'ប្រគល់សម្ភារៈជួលវិញ', 'រក្សាទុករូបថត និងវីដេអូ'],
  };
  const open = new Set(['កក់អ្នកតុបតែងរោងការ និងផ្កា', 'គ្រោងដំណើរក្រេបទឹកឃ្មុំ', 'កុម្ម៉ង់ផ្លែឈើ និងជំនូនសម្រាប់ពិធីហែជំនូន', 'និមន្តព្រះសង្ឃ សម្រាប់ពិធីសូត្រមន្ត', 'កក់រថយន្ត សម្រាប់កូនកំលោះ កូនក្រមុំ និងភ្ញៀវ', 'សាកល្បងម្ហូប និងជ្រើសរើសម៉ឺនុយ']);
  const due = { 'កក់អ្នកតុបតែងរោងការ និងផ្កា': -3, 'សាកល្បងម្ហូប និងជ្រើសរើសម៉ឺនុយ': 6, 'និមន្តព្រះសង្ឃ សម្រាប់ពិធីសូត្រមន្ត': 12, 'កក់រថយន្ត សម្រាប់កូនកំលោះ កូនក្រមុំ និងភ្ញៀវ': 30 };
  for (const timeframe of TIMEFRAMES) {
    const early = TIMEFRAMES.indexOf(timeframe) <= 3;
    for (const title of CHECKLIST[timeframe]) {
      db.tasks.push({ id: id(), title, timeframe, due: due[title] != null ? inDays(due[title]) : '', done: early && !open.has(title), notes: '' });
    }
  }

  // ---------- Same numbers the real server computes (src/model.js) ----------
  function stats() {
    const attending = db.guests.filter((g) => g.status === 'attending');
    const count = (pairs) => [...pairs.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
    const meals = new Map();
    const sides = new Map();
    for (const g of attending) {
      for (const m of g.meals) meals.set(m, (meals.get(m) || 0) + 1);
      const side = g.side || 'មិនបានបញ្ជាក់';
      sides.set(side, (sides.get(side) || 0) + (g.partySize || 1));
    }
    const money = { estimated: 0, actual: 0, paid: 0, projected: 0 };
    for (const b of db.budget) {
      money.estimated += b.estimated;
      money.actual += b.actual;
      money.paid += b.paid;
      money.projected += b.actual || b.estimated;
    }
    const wedding = new Date(`${db.settings.weddingDate}T00:00:00`);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return {
      parties: db.guests.length,
      attendingParties: attending.length,
      declinedParties: db.guests.filter((g) => g.status === 'declined').length,
      pendingParties: db.guests.filter((g) => g.status === 'pending').length,
      respondedParties: db.guests.filter((g) => g.status !== 'pending').length,
      attendingPeople: attending.reduce((n, g) => n + (g.partySize || 1), 0),
      linked: db.guests.filter((g) => g.telegramId).length,
      dietaryCount: attending.filter((g) => g.dietary).length,
      meals: count(meals),
      sides: count(sides),
      tasksDone: db.tasks.filter((t) => t.done).length,
      tasksTotal: db.tasks.length,
      budget: { ...money, total: db.settings.totalBudget },
      daysToGo: db.settings.weddingDate ? Math.round((wedding - today) / DAY) : null,
    };
  }

  const BOT = { status: 'online', username: 'your_wedding_bot', name: 'បូតមង្គលការ', error: null, appUrl: new URL('miniapp.html', window.location.href).href };
  const state = () => ({ ...db, timeframes: TIMEFRAMES, audiences: AUDIENCES, stats: stats(), bot: BOT });

  /** What GET /api/invite[/CODE] returns (src/model.js inviteInfo). */
  function inviteInfo(rawCode) {
    const st = db.settings;
    const clean = String(rawCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const g = clean.length >= 4 ? db.guests.find((x) => x.inviteCode === clean) : null;
    const query = st.venueAddress ? `${st.venueName} ${st.venueAddress}`.trim() : st.venueName;
    return {
      coupleNames: st.coupleNames,
      weddingDate: st.weddingDate,
      ceremonyTime: st.ceremonyTime,
      venueName: st.venueName,
      venueAddress: st.venueAddress,
      mapUrl: st.mapUrl || (query ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}` : ''),
      dressCode: st.dressCode,
      giftNote: st.giftNote,
      contactInfo: st.contactInfo,
      extraInfo: st.extraInfo,
      inviteText: st.inviteText,
      schedule: db.schedule.map(({ time, title, description }) => ({ time, title, description })),
      rsvpOpen: Boolean(st.rsvpOpen) && (!st.rsvpDeadline || ymd(new Date()) <= st.rsvpDeadline),
      rsvpDeadline: st.rsvpDeadline,
      rsvpLink: `https://t.me/${BOT.username}${g ? `?start=${g.inviteCode}` : ''}`,
      guest: g ? { name: g.name, status: g.status, partySize: g.partySize } : null,
    };
  }

  // ---------- A tiny in-memory version of the API ----------
  const list = (v, sep = /\n/) => (Array.isArray(v) ? v : String(v ?? '').split(sep)).map((s) => String(s).trim()).filter(Boolean);
  const numOrNull = (v) => (v === '' || v == null ? null : Number(v));
  const money = (v) => Math.max(0, Number(v) || 0);
  const log = (type, text) => db.activity.unshift({ id: id(), type, text, at: new Date().toISOString() });

  function applyGuest(g, b) {
    for (const k of ['name', 'phone', 'side', 'group', 'table', 'dietary', 'message', 'notes']) if (k in b) g[k] = String(b[k] ?? '').trim();
    if ('status' in b) g.status = b.status;
    if ('maxPartySize' in b) g.maxPartySize = numOrNull(b.maxPartySize);
    if ('partySize' in b) g.partySize = numOrNull(b.partySize);
    if ('companions' in b) g.companions = list(b.companions);
    if ('meals' in b) g.meals = list(b.meals, /,/);
    if (g.status === 'attending' && !(g.partySize >= 1)) g.partySize = 1;
    if (g.status === 'declined') g.partySize = 0;
    if (g.status === 'pending') g.partySize = null;
    if (g.status !== 'pending' && !g.respondedAt) g.respondedAt = new Date().toISOString();
    g.updatedAt = new Date().toISOString();
  }

  function applySettings(b) {
    const s = db.settings;
    for (const [k, v] of Object.entries(b)) {
      if (k === 'mealOptions' || k === 'sides') s[k] = list(v);
      else if (k === 'maxPartySize') s.maxPartySize = Number(v) || 1;
      else if (k === 'totalBudget') s.totalBudget = money(v);
      else if (k === 'latitude' || k === 'longitude') s[k] = numOrNull(v);
      else s[k] = v;
    }
  }

  function normalize(kind, b) {
    const out = { ...b };
    if (kind === 'tasks' && 'done' in b) out.done = Boolean(b.done);
    if (kind === 'budget') for (const k of ['estimated', 'actual', 'paid']) if (k in b) out[k] = money(b[k]);
    return out;
  }

  // ---------- The Telegram Mini App (src/bot.js webApp) ----------
  // There is no Telegram sign-in here: ?c=CODE picks the guest, ?c=HOST shows the couple's summary,
  // and no code is a new guest who types their own name.
  let appGuest = null;
  let appHost = false;

  function appView() {
    const st = db.settings;
    const g = appGuest;
    const s = stats();
    const recent = db.guests
      .filter((x) => x.status !== 'pending' && x.respondedAt)
      .sort((a, b) => (a.respondedAt < b.respondedAt ? 1 : -1))
      .slice(0, 5)
      .map((x) => ({ name: x.name, status: x.status, partySize: x.partySize || 0 }));
    return {
      ...inviteInfo(g ? g.inviteCode : ''),
      app: {
        notice: '',
        needsCode: false,
        askName: !g,
        reply: {
          name: g?.name || '',
          status: g?.status || 'pending',
          side: g?.side || '',
          partySize: g?.partySize || 1,
          companions: g?.companions || [],
          meals: g?.meals || [],
          dietary: g?.dietary || '',
          phone: g?.phone || '',
          message: g?.message || '',
        },
        sides: [...st.sides, 'ទាំងពីរខាង'],
        maxParty: Math.min(20, Math.max(1, g?.maxPartySize || st.maxPartySize || 1)),
        mealOptions: st.askMeal ? st.mealOptions : [],
        askPhone: Boolean(st.askPhone),
        summary: appHost
          ? { parties: s.parties, attendingParties: s.attendingParties, attendingPeople: s.attendingPeople, declinedParties: s.declinedParties, pendingParties: s.pendingParties, recent }
          : null,
      },
    };
  }

  function appReply(b) {
    if (b.status !== 'attending' && b.status !== 'declined') return { error: 'សូមជ្រើសរើសថា អ្នកអាចមក ឬមិនអាចមក។' };
    const attending = b.status === 'attending';
    const size = attending ? Math.min(20, Math.max(1, Number(b.partySize) || 1)) : 0;
    const meals = (b.meals || []).filter(Boolean);
    if (attending && db.settings.askMeal && meals.length < size) return { error: 'សូមជ្រើសរើសម្ហូបសម្រាប់មនុស្សម្នាក់ៗ។' };
    let g = appGuest;
    if (!g) {
      const name = String(b.name || '').trim();
      if (Array.from(name).length < 2) return { error: 'សូមបញ្ចូលឈ្មោះពេញរបស់អ្នក។' };
      g = guest(name, { source: 'bot', telegramId: chatId(), createdAt: new Date().toISOString() });
      db.guests.push(g);
      appGuest = g;
    }
    const first = g.status === 'pending';
    Object.assign(g, {
      status: b.status,
      partySize: size,
      companions: attending && size > 1 ? list(b.companions, /[,;\n]+/).slice(0, size - 1) : [],
      meals: attending && db.settings.askMeal ? meals.slice(0, size) : [],
      dietary: attending ? String(b.dietary || '').trim() : '',
      side: g.side || (attending ? String(b.side || '') : ''),
      phone: String(b.phone || '').trim() || g.phone,
      message: String(b.message || '').trim(),
      respondedAt: g.respondedAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    log('rsvp', `${g.name} ${first ? 'បានឆ្លើយតប' : 'បានកែប្រែការឆ្លើយតប'}៖ ${attending ? `មកចូលរួម (${g.partySize} នាក់)` : 'មិនអាចមក'}`);
    return appView();
  }

  const defaults = { tasks: { done: false, due: '', notes: '' }, budget: { estimated: 0, actual: 0, paid: 0, notes: '', vendor: '', item: '' }, schedule: { description: '' } };

  window.fetch = async (input, options = {}) => {
    const method = (options.method || 'GET').toUpperCase();
    const body = options.body ? JSON.parse(options.body) : {};
    const path = new URL(String(input), 'http://mockup.local').pathname;
    const reply = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
    const missing = () => reply({ error: 'មិនមាននៅក្នុងគំរូនេះទេ' }, 404);
    await new Promise((resolve) => setTimeout(resolve, 80)); // feel like a real network
    let m;

    if ((m = path.match(/^\/api\/invite(?:\/([^/]+))?$/))) return reply(inviteInfo(m[1] && decodeURIComponent(m[1])));
    if (path === '/api/app') {
      const wanted = String(body.code || '').toUpperCase();
      appHost = wanted === 'HOST';
      appGuest = db.guests.find((x) => x.inviteCode === wanted) || null;
      return reply(appView());
    }
    if (path === '/api/app/rsvp') {
      const result = appReply(body);
      return reply(result, result.error ? 400 : 200);
    }
    if (path === '/api/session') return reply({ authenticated: true });
    if (path === '/api/login' || path === '/api/logout') return reply({ ok: true });
    if (path === '/api/state') return reply(state());
    if (path === '/api/settings' && method === 'PUT') {
      applySettings(body);
      return reply(db.settings);
    }
    if (path === '/api/guests' && method === 'POST') {
      const g = guest('');
      applyGuest(g, body);
      if (!g.name) return reply({ error: 'សូមបញ្ចូលឈ្មោះភ្ញៀវ' }, 400);
      db.guests.push(g);
      log('guest', `បានបន្ថែម ${g.name} ទៅក្នុងបញ្ជីភ្ញៀវ`);
      return reply(g, 201);
    }
    if (path === '/api/guests/bulk') {
      let added = 0;
      for (const line of list(body.text)) {
        const [name, phone = ''] = line.split(/\t|,|;/);
        if (!name.trim()) continue;
        db.guests.push(guest(name.trim(), { phone: phone.trim(), side: body.side || '', group: body.group || '', maxPartySize: numOrNull(body.maxPartySize) }));
        added += 1;
      }
      if (added) log('guest', `បានបន្ថែមភ្ញៀវ ${added} នាក់ ទៅក្នុងបញ្ជី`);
      return reply({ added, skipped: 0 });
    }
    if ((m = path.match(/^\/api\/guests\/([^/]+)$/))) {
      const g = db.guests.find((x) => x.id === m[1]);
      if (!g) return missing();
      if (method === 'PUT') {
        applyGuest(g, body);
        return reply(g);
      }
      if (method === 'DELETE') {
        db.guests.splice(db.guests.indexOf(g), 1);
        log('guest', `បានដក ${g.name} ចេញពីបញ្ជីភ្ញៀវ`);
        return reply({ ok: true });
      }
    }
    if ((m = path.match(/^\/api\/guests\/([^/]+)\/(unlink|new-code|message)$/))) {
      const g = db.guests.find((x) => x.id === m[1]);
      if (!g) return missing();
      if (m[2] === 'unlink') Object.assign(g, { telegramId: null, telegramUsername: '', telegramName: '' });
      if (m[2] === 'new-code') g.inviteCode = code();
      if (m[2] === 'message') log('message', `បានផ្ញើសារទៅ ${g.name}`);
      return reply(m[2] === 'message' ? { ok: true } : g);
    }
    if (path === '/api/broadcast') {
      const reach = db.guests.filter((g) => g.telegramId && (body.audience === 'all' || g.status === body.audience)).length;
      if (!reach) return reply({ error: 'មិនទាន់មាននរណាម្នាក់ក្នុងក្រុមនេះ អាចទទួលសារតាម Telegram បានទេ' }, 400);
      const record = { id: id(), audience: body.audience, text: body.text, rsvpButton: body.rsvpButton, total: reach, sent: reach, failed: 0, status: 'done', createdAt: new Date().toISOString(), finishedAt: new Date().toISOString() };
      db.broadcasts.unshift(record);
      log('broadcast', `បានផ្ញើសារដល់ ${reach} នៃ ${reach} ការអញ្ជើញ`);
      return reply(record);
    }
    if (path === '/api/admins/code') {
      db.adminLinkCode = code();
      return reply({ adminLinkCode: db.adminLinkCode });
    }
    if ((m = path.match(/^\/api\/admins\/(.+)$/)) && method === 'DELETE') {
      db.admins = db.admins.filter((a) => String(a.chatId) !== decodeURIComponent(m[1]));
      return reply({ ok: true });
    }
    if ((m = path.match(/^\/api\/(tasks|budget|schedule)(?:\/([^/]+))?$/))) {
      const items = db[m[1]];
      const resort = () => m[1] === 'schedule' && items.sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
      if (method === 'POST') {
        const item = { id: id(), ...defaults[m[1]], ...normalize(m[1], body) };
        items.push(item);
        resort();
        return reply(item, 201);
      }
      const item = items.find((x) => x.id === m[2]);
      if (!item) return missing();
      if (method === 'PUT') {
        Object.assign(item, normalize(m[1], body));
        resort();
        return reply(item);
      }
      if (method === 'DELETE') {
        items.splice(items.indexOf(item), 1);
        return reply({ ok: true });
      }
    }
    if (path === '/api/restore') return reply({ error: 'ការស្តារទិន្នន័យដំណើរការក្នុងកម្មវិធីពិត។' }, 400);
    return missing();
  };

  // The sample bot (@your_wedding_bot) is not a real bot of this wedding, and may belong to a stranger:
  // a Telegram link shows a short note instead of leaving the mockup.
  let note = null;
  let noteTimer = 0;
  document.addEventListener(
    'click',
    (event) => {
      if (!event.target.closest?.('a[href^="https://t.me/"]')) return;
      event.preventDefault();
      if (!note) {
        note = document.createElement('div');
        note.setAttribute('role', 'status');
        Object.assign(note.style, {
          position: 'fixed', left: '50%', bottom: 'max(20px, env(safe-area-inset-bottom))', transform: 'translateX(-50%)',
          zIndex: '100', width: 'max-content', maxWidth: 'calc(100% - 32px)', padding: '10px 18px', borderRadius: '14px',
          background: '#2a1a1d', color: '#fff8ec', boxShadow: '0 8px 24px rgba(0, 0, 0, 0.25)',
          fontFamily: 'inherit', fontSize: '14px', lineHeight: '1.7', textAlign: 'center',
        });
        document.body.append(note);
      }
      note.hidden = false;
      note.textContent = '';
      requestAnimationFrame(() => {
        note.textContent = 'នេះជាគំរូប៉ុណ្ណោះ — ក្នុងកម្មវិធីពិត តំណនេះបើកបូត Telegram។';
      });
      clearTimeout(noteTimer);
      noteTimer = setTimeout(() => {
        note.hidden = true;
      }, 4000);
    },
    true,
  );
})();
