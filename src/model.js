import { newId, randomCode, daysUntil, todayString } from './util.js';

export const STATUSES = ['pending', 'attending', 'declined'];
export const STATUS_LABELS = { pending: 'មិនទាន់ឆ្លើយតប', attending: 'មកចូលរួម', declined: 'មិនអាចមក' };
export const AUDIENCES = { all: 'ភ្ញៀវទាំងអស់', attending: 'មកចូលរួម', declined: 'មិនអាចមក', pending: 'មិនទាន់ឆ្លើយតប' };

export function uniqueInviteCode(data) {
  let code;
  do code = randomCode(8);
  while (data.guests.some((g) => g.inviteCode === code));
  return code;
}

export function createGuest(data, fields = {}) {
  const now = new Date().toISOString();
  const guest = {
    id: newId(),
    name: '',
    phone: '',
    side: '',
    group: '',
    table: '',
    notes: '',
    maxPartySize: null,
    status: 'pending',
    partySize: null,
    companions: [],
    meals: [],
    dietary: '',
    message: '',
    inviteCode: uniqueInviteCode(data),
    telegramId: null,
    telegramUsername: '',
    telegramName: '',
    telegramBlocked: false,
    source: 'dashboard',
    createdAt: now,
    updatedAt: now,
    respondedAt: null,
    ...fields,
  };
  data.guests.push(guest);
  return guest;
}

export const findGuest = (data, id) => data.guests.find((g) => g.id === id) || null;

export const findGuestByTelegram = (data, telegramId) =>
  data.guests.find((g) => g.telegramId != null && String(g.telegramId) === String(telegramId)) || null;

export function findGuestByCode(data, code) {
  const clean = String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length < 4) return null;
  return data.guests.find((g) => g.inviteCode === clean) || null;
}

export function addActivity(data, type, text) {
  data.activity.unshift({ id: newId(), type, text, at: new Date().toISOString() });
  if (data.activity.length > 200) data.activity.length = 200;
}

export function isRsvpOpen(settings, now = new Date()) {
  if (!settings.rsvpOpen) return false;
  return !settings.rsvpDeadline || todayString(now) <= settings.rsvpDeadline;
}

/** Guests a broadcast can reach: they opened the bot and have not blocked it. */
export function audienceGuests(data, audience) {
  return data.guests.filter(
    (g) => g.telegramId && !g.telegramBlocked && (audience === 'all' || g.status === audience),
  );
}

export const inviteLink = (botUsername, code) => (botUsername ? `https://t.me/${botUsername}?start=${code}` : '');

/** Where the 📍 button points: the couple's map link, or a Google Maps search for the venue. */
export function mapLink(settings) {
  if (settings.mapUrl) return settings.mapUrl;
  const hasCoords = Number.isFinite(settings.latitude) && Number.isFinite(settings.longitude);
  const query = settings.venueAddress
    ? `${settings.venueName} ${settings.venueAddress}`.trim()
    : hasCoords
      ? `${settings.latitude},${settings.longitude}`
      : settings.venueName;
  return query ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}` : '';
}

const mediaUrl = (item) => (item ? `/media/${item.id}` : '');

/**
 * What the web invitation (ធៀបការ) shows: the public wedding details, plus the guest's own name and
 * reply when the link carries their invite code. Nothing private (phones, notes, other guests).
 */
export function inviteInfo(data, code, botUsername) {
  const st = data.settings;
  const guest = code ? findGuestByCode(data, code) : null;
  return {
    coupleNames: st.coupleNames,
    weddingDate: st.weddingDate,
    ceremonyTime: st.ceremonyTime,
    venueName: st.venueName,
    venueAddress: st.venueAddress,
    mapUrl: mapLink(st),
    dressCode: st.dressCode,
    giftNote: st.giftNote,
    contactInfo: st.contactInfo,
    extraInfo: st.extraInfo,
    inviteText: st.inviteText,
    schedule: data.schedule.map(({ date, time, title, description }) => ({ date: date || '', time, title, description })),
    rsvpOpen: isRsvpOpen(st),
    rsvpDeadline: st.rsvpDeadline,
    rsvpLink: botUsername ? `https://t.me/${botUsername}${guest ? `?start=${guest.inviteCode}` : ''}` : '',
    guest: guest ? { name: guest.name, status: guest.status, partySize: guest.partySize } : null,
    lunarDate: st.lunarDate || '',
    dressColors: st.dressColors || [],
    photos: { cover: mediaUrl(data.media?.cover), gallery: (data.media?.gallery || []).map(mediaUrl) },
    gift: { khr: mediaUrl(data.media?.giftKhr), usd: mediaUrl(data.media?.giftUsd) },
    music: mediaUrl(data.media?.music),
  };
}

/** The program in order: by day (an empty date is the wedding day), then by time. */
export function sortProgram(items, weddingDate = '') {
  const key = (it) => `${it.date || weddingDate || '9999-99-99'} ${it.time || '99:99'}`;
  return items.sort((a, b) => key(a).localeCompare(key(b)));
}

/** The program as days: [{ date, items }], one day when nothing has its own date. */
export function programDays(items, weddingDate = '') {
  const days = [];
  for (const it of sortProgram([...items], weddingDate)) {
    const date = it.date || weddingDate || '';
    let day = days.find((d) => d.date === date);
    if (!day) days.push((day = { date, items: [] }));
    day.items.push(it);
  }
  return days;
}

export function computeStats(data) {
  const { guests, settings, tasks, budget } = data;
  const attending = guests.filter((g) => g.status === 'attending');
  const declined = guests.filter((g) => g.status === 'declined');
  const pending = guests.filter((g) => g.status === 'pending');

  const meals = new Map();
  const sides = new Map();
  for (const g of attending) {
    for (const meal of g.meals || []) if (meal) meals.set(meal, (meals.get(meal) || 0) + 1);
    const side = g.side || 'មិនបានបញ្ជាក់';
    sides.set(side, (sides.get(side) || 0) + (g.partySize || 1));
  }
  const toItems = (map) =>
    [...map.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);

  const money = { estimated: 0, actual: 0, paid: 0, projected: 0 };
  for (const item of budget) {
    money.estimated += item.estimated || 0;
    money.actual += item.actual || 0;
    money.paid += item.paid || 0;
    money.projected += item.actual || item.estimated || 0;
  }

  return {
    parties: guests.length,
    attendingParties: attending.length,
    declinedParties: declined.length,
    pendingParties: pending.length,
    respondedParties: attending.length + declined.length,
    attendingPeople: attending.reduce((n, g) => n + (g.partySize || 1), 0),
    linked: guests.filter((g) => g.telegramId).length,
    dietaryCount: attending.filter((g) => g.dietary).length,
    meals: toItems(meals),
    sides: toItems(sides),
    tasksDone: tasks.filter((t) => t.done).length,
    tasksTotal: tasks.length,
    budget: { ...money, total: settings.totalBudget || 0 },
    daysToGo: daysUntil(settings.weddingDate),
  };
}
