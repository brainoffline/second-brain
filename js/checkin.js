// Brain mood: any number of entries a day, each its own item
// `{ id: 'mood-<compact ISO>-<rand4>', kind: 'mood', at, day, … }`, so two
// devices capturing offline make two entries and never overwrite each other.
// Older `kind: 'checkin'` items (one per day, id `checkin-YYYY-MM-DD`) are
// read as one entry each and never rewritten. Pure logic, no I/O, no
// mutation: every change takes `now`.
import { localDay } from './model.js';

export const FEELINGS = Object.freeze([
  ['joy', 'Joy', 'positive'], ['energy', 'Energy', 'positive'], ['confidence', 'Confidence', 'positive'],
  ['connected', 'Connected', 'positive'], ['peaceful', 'Peaceful', 'positive'], ['open', 'Open', 'positive'],
  ['creative', 'Creative', 'positive'],
  ['tired', 'Tired', 'hard'], ['sad', 'Sad', 'hard'], ['depressed', 'Depressed', 'hard'], ['anxious', 'Anxious', 'hard'],
  ['overwhelmed', 'Overwhelmed', 'hard'], ['frustrated', 'Frustrated', 'hard'],
].map(([id, label, tone]) => Object.freeze({ id, label, tone })));

// 0–4; blank (null) means "not answered", which is not the same as 0.
export const LEVELS = Object.freeze(['none', 'a little', 'some', 'a lot', 'very']);

// The one-tap answer: 1 (rough) – 5 (great). Optional; null means not given.
export const OVERALL = Object.freeze([
  Object.freeze({ value: 1, face: '😞', label: 'Rough' }),
  Object.freeze({ value: 2, face: '🙁', label: 'Low' }),
  Object.freeze({ value: 3, face: '😐', label: 'Okay' }),
  Object.freeze({ value: 4, face: '🙂', label: 'Good' }),
  Object.freeze({ value: 5, face: '😄', label: 'Great' }),
]);
export const overallOf = (v) => (Number.isInteger(v) && v >= 1 && v <= 5 ? v : null);
export const overallFace = (v) => OVERALL.find((o) => o.value === overallOf(v)) ?? null;

export const DEFAULT_DIET = Object.freeze([
  Object.freeze({ id: 'healthy', emoji: '🥗', name: 'Healthy' }),
  Object.freeze({ id: 'takeaway', emoji: '🍔', name: 'Takeaway' }),
  Object.freeze({ id: 'caffeine', emoji: '☕', name: 'Caffeine' }),
  Object.freeze({ id: 'sugar', emoji: '🍬', name: 'Sugar' }),
  Object.freeze({ id: 'alcohol', emoji: '🍷', name: 'Alcohol' }),
  Object.freeze({ id: 'water', emoji: '💧', name: 'Water' }),
]);

export function dietList(settings) {
  return settings && Array.isArray(settings.dietOptions) ? settings.dietOptions : DEFAULT_DIET;
}

export const dayKey = (date) => localDay(date);
export const checkinId = (day) => `checkin-${day}`;

const FEELING_IDS = new Set(FEELINGS.map((f) => f.id));
const level = (v) => {
  if (v === null) return null;
  if (!Number.isInteger(v) || v < 0 || v > 4) throw new RangeError(`A level is 0–4 or null, not ${v}`);
  return v;
};
// A stored value as a level: only 0–4 whole numbers count; anything else is blank.
export const levelOf = (v) => (Number.isInteger(v) && v >= 0 && v <= 4 ? v : null);
const timeOf = (t) => (typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t) ? t : null);

const stamp = (c, patch, now) => ({ ...c, ...patch, updatedAt: now.toISOString() });

export function newCheckin(day, now) {
  const iso = now.toISOString();
  return {
    id: checkinId(day), kind: 'checkin', day,
    moods: Object.fromEntries(FEELINGS.map((f) => [f.id, null])),
    comedown: null, comedownAt: null, notes: '', diet: [], dietNote: '',
    createdAt: iso, updatedAt: iso,
  };
}

// 'mood-20261206T143000000Z-k3f9': when, to the millisecond, plus 4 random
// characters, so two captures in the same instant still differ. No ':' or '.',
// so it is safe as a file name.
export function moodId(now, rand = Math.random) {
  const tail = Array.from({ length: 4 }, () => '0123456789abcdefghijklmnopqrstuvwxyz'[Math.floor(rand() * 36) % 36]).join('');
  return `mood-${now.toISOString().replace(/[-:.]/g, '')}-${tail}`;
}

// A blank mood entry for now. opts.day ('YYYY-MM-DD') adds one for an earlier
// day instead: it is marked `timeless` (no real time of day; `at` is midday only
// so it sorts sensibly) and shown as "Added later". Saved only once answered.
export function newMood(now, { day = null, rand = Math.random } = {}) {
  const iso = now.toISOString();
  const today = dayKey(now);
  const onDay = day && day !== today ? day : today;
  const [y, m, d] = onDay.split('-').map(Number);
  const at = onDay === today ? iso : new Date(y, m - 1, d, 12).toISOString();
  return {
    id: moodId(now, rand), kind: 'mood', at, day: onDay, ...(onDay === today ? {} : { timeless: true }),
    overall: null,
    moods: Object.fromEntries(FEELINGS.map((f) => [f.id, null])),
    comedown: null, comedownAt: null, notes: '', diet: [], dietNote: '',
    createdAt: iso, updatedAt: iso,
  };
}

export function setMood(c, id, value, now) {
  if (!FEELING_IDS.has(id)) throw new RangeError(`Unknown feeling ${id}`);
  return stamp(c, { moods: { ...c.moods, [id]: level(value) } }, now);
}

export function setOverall(c, value, now) {
  if (value !== null && overallOf(value) === null) throw new RangeError(`Overall is 1–5 or null, not ${value}`);
  return stamp(c, { overall: value }, now);
}

// The quick sheet's feeling chips step blank → 2 → 3 → 4 → blank.
export const nextQuickLevel = (v) => (v == null ? 2 : v >= 4 || v < 2 ? null : v + 1);

// The feelings this person logs most (answered above 0), most first, topped up
// from `fallback` so there are always `n`.
export const QUICK_DEFAULT = Object.freeze(['tired', 'anxious', 'energy', 'joy', 'overwhelmed']);
export function topFeelings(items, n = 5, fallback = QUICK_DEFAULT) {
  const counts = new Map();
  for (const i of items) {
    if (!isEntry(i)) continue;
    for (const [id, v] of Object.entries(i.moods ?? {})) {
      if (FEELING_IDS.has(id) && (levelOf(v) ?? 0) > 0) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  const order = FEELINGS.map((f) => f.id);
  const ranked = [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a) || order.indexOf(a) - order.indexOf(b));
  return [...new Set([...ranked, ...fallback])].slice(0, n);
}

export function setComedown(c, value, at, now) {
  if (at != null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(at)) throw new RangeError(`A time is HH:MM, not ${at}`);
  return stamp(c, { comedown: level(value), comedownAt: at || null }, now);
}

export const setNotes = (c, notes, now) => stamp(c, { notes: String(notes ?? '') }, now);

// A voice note on a mood: { type: 'audio', file }, or null to take it off.
export function setVoice(c, media, now) {
  if (media && media.type !== 'audio') throw new RangeError('A mood takes a voice note only');
  if (media) return stamp(c, { media }, now);
  const { media: _gone, ...rest } = c;
  return stamp(rest, {}, now);
}
export const hasVoice = (c) => c?.media?.type === 'audio' && typeof c.media.file === 'string';
export const setDietNote = (c, dietNote, now) => stamp(c, { dietNote: String(dietNote ?? '') }, now);

export function toggleDiet(c, dietId, now) {
  const list = c.diet ?? [];
  return stamp(c, { diet: list.includes(dietId) ? list.filter((d) => d !== dietId) : [...list, dietId] }, now);
}

const blank = (s) => !String(s ?? '').trim();

// True when nothing has been answered (a 0 is an answer).
export function isEmpty(c) {
  return !hasVoice(c) && overallOf(c.overall) === null && Object.values(c.moods ?? {}).every((v) => levelOf(v) === null)
    && levelOf(c.comedown) === null && !timeOf(c.comedownAt) && blank(c.notes) && !(c.diet ?? []).length && blank(c.dietNote);
}

// A mood entry or an old check-in: both are entries for their `day`.
export const isEntry = (i) => (i?.kind === 'mood' || i?.kind === 'checkin') && typeof i.day === 'string';

const pad = (n) => String(n).padStart(2, '0');
// 'HH:MM' local for an entry, or null when it has no real time: an old
// check-in, or a mood added later for an earlier day.
export function entryTime(e) {
  if (e?.kind !== 'mood' || e.timeless === true || typeof e.at !== 'string') return null;
  const t = new Date(e.at);
  return Number.isNaN(t.getTime()) ? null : `${pad(t.getHours())}:${pad(t.getMinutes())}`;
}

// A day's entries, oldest first (an old check-in, with no time, first of all).
export function entriesFor(items, day) {
  const key = (e) => (e.kind === 'mood' ? e.at ?? '' : '');
  return items.filter((i) => isEntry(i) && i.day === day).sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
}

// How many answered entries `day` has.
export const answeredOn = (items, day) => items.filter((i) => isEntry(i) && i.day === day && !isEmpty(i)).length;

const parseDay = (s) => s.split('-').map(Number);

// The n local days ending with `today` (a Date or 'YYYY-MM-DD'), oldest first.
// Built from calendar dates at noon, so DST changes never skip or repeat a day.
export function daysBack(today, n) {
  const day = typeof today === 'string' ? today : dayKey(today);
  const out = [];
  for (let i = n - 1; i >= 0; i--) out.push(shiftDay(day, -i));
  return out;
}

// The local day n days after `day` ('YYYY-MM-DD'; n may be negative), DST-safe the same way.
export function shiftDay(day, n) {
  const [y, m, d] = parseDay(day);
  return dayKey(new Date(y, m - 1, d + n, 12));
}

const mean = (values) => {
  const got = values.filter((v) => v !== null);
  return got.length ? got.reduce((a, b) => a + b, 0) / got.length : null;
};

// Feelings × days for the last `weeks` weeks, newest day last. A day with several
// entries shows, per feeling, the rounded mean of the answers given (blank when
// none was); comedown is the plain mean (to 0.1), its start the earliest given;
// notes if any entry has some; diet the union. Blank entries are left out.
// counts: answered entries per day; count: days with any; entries: in all.
export function patternGrid(items, today, weeks) {
  const days = daysBack(today, weeks * 7);
  const wanted = new Set(days);
  const byDay = new Map();
  for (const i of items) {
    if (!isEntry(i) || !wanted.has(i.day) || isEmpty(i)) continue;
    if (!byDay.has(i.day)) byDay.set(i.day, []);
    byDay.get(i.day).push(i);
  }
  const per = days.map((d) => byDay.get(d) ?? []);
  const avg = (list, get) => {
    const m = mean(list.map(get));
    return m === null ? null : Math.round(m);
  };
  return {
    days,
    overall: per.map((list) => {
      const m = mean(list.map((e) => overallOf(e.overall)));
      return m === null ? null : Math.round(m);
    }),
    rows: FEELINGS.map((feeling) => ({ feeling, cells: per.map((list) => avg(list, (e) => levelOf(e.moods?.[feeling.id]))) })),
    comedown: per.map((list) => {
      const m = mean(list.map((e) => levelOf(e.comedown)));
      return m === null ? null : Math.round(m * 10) / 10;
    }),
    comedownAt: per.map((list) => list.map((e) => timeOf(e.comedownAt)).filter(Boolean).sort()[0] ?? null),
    notes: per.map((list) => list.some((e) => !blank(e.notes) || hasVoice(e))),
    diet: per.map((list) => [...new Set(list.flatMap((e) => e.diet ?? []))]),
    dietNote: per.map((list) => [...new Set(list.map((e) => String(e.dietNote ?? '').trim()).filter(Boolean))].join('; ')),
    checked: per.map((list) => list.length > 0),
    counts: per.map((list) => list.length),
    count: per.filter((list) => list.length).length,
    entries: per.reduce((n, list) => n + list.length, 0),
  };
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// 'Sun 6 Dec' for '2026-12-06'.
export function dayLabel(day) {
  const [y, m, d] = parseDay(day);
  return `${WEEKDAYS[new Date(y, m - 1, d, 12).getDay()]} ${d} ${MONTHS[m - 1]}`;
}

export const weekdayOf = (day) => {
  const [y, m, d] = parseDay(day);
  return new Date(y, m - 1, d, 12).getDay();
};
