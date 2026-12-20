import { newId, randomCode } from './util.js';

/** Planning checklist groups, in the order they appear on the dashboard. */
export const TIMEFRAMES = [
  'មុន ១២ ខែ ឬច្រើនជាងនេះ',
  'មុន ៩–១២ ខែ',
  'មុន ៦–៩ ខែ',
  'មុន ៣–៦ ខែ',
  'មុន ១–៣ ខែ',
  'ខែចុងក្រោយ',
  'សប្តាហ៍រៀបការ',
  'ក្រោយរៀបការ',
];

/** A starting checklist for a Khmer wedding. Everything can be edited, removed or added to. */
const CHECKLIST = {
  'មុន ១២ ខែ ឬច្រើនជាងនេះ': [
    'ពិភាក្សាថវិកាសរុប ជាមួយគ្រួសារទាំងពីរខាង',
    'សួរលោកអាចារ្យ ដើម្បីជ្រើសរើសថ្ងៃមង្គល',
    'រៀបចំបញ្ជីភ្ញៀវបឋម',
    'កក់ភោជនីយដ្ឋាន ឬទីតាំងរៀបការ',
    'រៀបចំពិធីភ្ជាប់ពាក្យ (ស្តីដណ្តឹង)',
  ],
  'មុន ៩–១២ ខែ': [
    'កក់ហាងកូនក្រមុំ (សម្លៀកបំពាក់ និងតុបតែងមុខ)',
    'កក់អ្នកថតរូប និងវីដេអូ',
    'កក់លោកអាចារ្យ និងពិធីករ',
    'កក់ភ្លេងការ និងក្រុមតន្ត្រី',
    'ជ្រើសរើសអ្នកកំដរកូនកំលោះ និងកូនក្រមុំ',
  ],
  'មុន ៦–៩ ខែ': [
    'ថតរូបអនុស្សាវរីយ៍មុនថ្ងៃរៀបការ',
    'កក់អ្នកតុបតែងរោងការ និងផ្កា',
    'រៀបចំធៀបការ',
    'ផ្ញើតំណធៀបការទៅភ្ញៀវ ដើម្បីទុកថ្ងៃ',
    'គ្រោងដំណើរក្រេបទឹកឃ្មុំ',
  ],
  'មុន ៣–៦ ខែ': [
    'ទិញចិញ្ចៀនរៀបការ',
    'កុម្ម៉ង់ផ្លែឈើ និងជំនូនសម្រាប់ពិធីហែជំនូន',
    'និមន្តព្រះសង្ឃ សម្រាប់ពិធីសូត្រមន្ត',
    'កក់រថយន្ត សម្រាប់កូនកំលោះ កូនក្រមុំ និងភ្ញៀវ',
    'សាកល្បងម្ហូប និងជ្រើសរើសម៉ឺនុយ',
  ],
  'មុន ១–៣ ខែ': [
    'ផ្ញើធៀបការផ្ទាល់ខ្លួន ដល់ភ្ញៀវម្នាក់ៗ',
    'សាកសម្លៀកបំពាក់ចុងក្រោយ',
    'រៀបចំលំដាប់ពិធីទាំងមូល ជាមួយលោកអាចារ្យ',
    'ចុះបញ្ជីអាពាហ៍ពិពាហ៍ នៅសាលាឃុំ ឬសង្កាត់',
    'បញ្ជាក់ការកក់ ជាមួយអ្នកផ្គត់ផ្គង់ទាំងអស់',
  ],
  'ខែចុងក្រោយ': [
    'ផ្ញើសាររំលឹក ទៅភ្ញៀវដែលមិនទាន់ឆ្លើយតប',
    'ប្រាប់ចំនួនតុភ្ញៀវចុងក្រោយ ទៅភោជនីយដ្ឋាន',
    'រៀបចំប្លង់តុ និងកំណត់តុឱ្យភ្ញៀវ',
    'រៀបចំប្រអប់ចំណងដៃ និងសៀវភៅកត់ត្រា',
    'រៀបចំប្រាក់ទូទាត់ចុងក្រោយ ឱ្យអ្នកផ្គត់ផ្គង់',
  ],
  'សប្តាហ៍រៀបការ': [
    'បញ្ជាក់ម៉ោងមកដល់ ជាមួយអ្នកផ្គត់ផ្គង់ទាំងអស់',
    'ផ្ញើទីតាំង និងកម្មវិធី ទៅភ្ញៀវ',
    'ប្រគល់ការងារថ្ងៃមង្គល ឱ្យអ្នកជំនួយដែលទុកចិត្ត',
    'រៀបចំកាបូប សម្រាប់ដំណើរក្រេបទឹកឃ្មុំ',
    'សម្រាក និងរីករាយ!',
  ],
  'ក្រោយរៀបការ': [
    'រាប់ និងកត់ត្រាចំណងដៃ',
    'ផ្ញើសារអរគុណ ទៅភ្ញៀវ',
    'ប្រគល់សម្ភារៈជួលវិញ',
    'រក្សាទុករូបថត និងវីដេអូ',
  ],
};

const BUDGET = [
  ['ទីកន្លែង', 'ភោជនីយដ្ឋាន ឬរោងការ'],
  ['ម្ហូបអាហារ', 'តុភ្ញៀវ និងភេសជ្ជៈ'],
  ['ថតរូប', 'អ្នកថតរូប'],
  ['វីដេអូ', 'អ្នកថតវីដេអូ'],
  ['ហាងកូនក្រមុំ', 'សម្លៀកបំពាក់ និងតុបតែងមុខ'],
  ['តុបតែង', 'រោងការ ផ្កា និងការតុបតែង'],
  ['តន្ត្រី', 'ភ្លេងការ និងក្រុមតន្ត្រី'],
  ['ពិធីប្រពៃណី', 'លោកអាចារ្យ និងបច្ច័យព្រះសង្ឃ'],
  ['ជំនូន', 'ផ្លែឈើ និងជំនូនហែ'],
  ['ធៀបការ', 'បោះពុម្ពធៀបការ'],
  ['ចិញ្ចៀន', 'ចិញ្ចៀនរៀបការ'],
  ['ពិធីករ', 'ពិធីករ'],
  ['ការធ្វើដំណើរ', 'រថយន្ត'],
  ['ក្រេបទឹកឃ្មុំ', 'ការធ្វើដំណើរ និងកន្លែងស្នាក់នៅ'],
];

/** A traditional wedding day: ceremonies in the morning, the reception in the evening. */
const SCHEDULE = [
  ['06:30', 'ជួបជុំភ្ញៀវកិត្តិយស', 'រៀបចំពិធីហែជំនូន'],
  ['07:00', 'ពិធីហែជំនូន', 'ហែជំនូនចូលរោងជ័យ និងពិសាអាហារពេលព្រឹក'],
  ['08:00', 'ពិធីជូនបណ្តាការ និងបំពាក់ចិញ្ចៀន', ''],
  ['09:00', 'ពិធីសូត្រមន្តចម្រើនព្រះបរិត្ត', ''],
  ['10:00', 'ពិធីកាត់សក់បង្កក់សិរី', ''],
  ['11:00', 'ពិធីសំពះផ្ទឹម និងចងដៃ', ''],
  ['12:00', 'អាហារថ្ងៃត្រង់', ''],
  ['17:00', 'ពិធីជប់លៀងអាពាហ៍ពិពាហ៍', 'អញ្ជើញភ្ញៀវកិត្តិយសពិសាភោជនាហារ'],
];

export function defaultSettings() {
  return {
    coupleNames: '',
    weddingDate: '',
    ceremonyTime: '17:00',
    venueName: '',
    venueAddress: '',
    mapUrl: '',
    latitude: null,
    longitude: null,
    dressCode: '',
    dressColors: [], // dress-code colour swatches, #rrggbb
    lunarDate: '', // the Khmer lunar date line, as the couple writes it
    giftNote: '',
    contactInfo: '',
    extraInfo: '',
    welcomeMessage: '',
    inviteText: '', // wording on the web invitation; empty means the standard Khmer invitation text
    rsvpOpen: true,
    rsvpDeadline: '',
    inviteOnly: false,
    maxPartySize: 4,
    askMeal: false, // Khmer receptions usually serve set tables; turn on to ask each guest
    mealOptions: ['សាច់មាន់', 'សាច់គោ', 'ត្រី', 'បួស'],
    askPhone: true,
    sides: ['ខាងកូនក្រមុំ', 'ខាងកូនកំលោះ'],
    currency: '$',
    totalBudget: 0,
  };
}

export function defaultData() {
  return {
    version: 1,
    settings: defaultSettings(),
    guests: [],
    tasks: TIMEFRAMES.flatMap((timeframe) =>
      (CHECKLIST[timeframe] || []).map((title) => ({ id: newId(), title, timeframe, due: '', done: false, notes: '' })),
    ),
    budget: BUDGET.map(([category, item]) => ({
      id: newId(),
      category,
      item,
      vendor: '',
      estimated: 0,
      actual: 0,
      paid: 0,
      notes: '',
    })),
    schedule: SCHEDULE.map(([time, title, description]) => ({ id: newId(), time, title, description })),
    broadcasts: [],
    activity: [],
    admins: [],
    adminLinkCode: randomCode(8),
    sessions: {}, // RSVP conversations in progress, by Telegram chat id
    authSessions: {}, // dashboard logins: sha256(token) -> expiry time
    media: emptyMedia(), // photos, gift QR codes and music: { id, type } each; the bytes are stored apart
  };
}

export const MEDIA_SLOTS = ['cover', 'gallery', 'giftKhr', 'giftUsd', 'music'];
export const emptyMedia = () => ({ cover: null, gallery: [], giftKhr: null, giftUsd: null, music: null });

/** Fill in anything missing from older saved data. */
export function migrateData(saved) {
  const data = { ...defaultData(), ...saved, settings: { ...defaultSettings(), ...(saved.settings || {}) } };
  for (const key of ['guests', 'tasks', 'budget', 'schedule', 'broadcasts', 'activity', 'admins']) {
    if (!Array.isArray(data[key])) data[key] = [];
  }
  data.media = { ...emptyMedia(), ...(saved.media && typeof saved.media === 'object' ? saved.media : {}) };
  if (!Array.isArray(data.media.gallery)) data.media.gallery = [];
  if (!Array.isArray(data.settings.dressColors)) data.settings.dressColors = [];
  for (const key of ['sessions', 'authSessions']) {
    if (!data[key] || typeof data[key] !== 'object' || Array.isArray(data[key])) data[key] = {};
  }
  return data;
}
