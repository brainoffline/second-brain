// Brain check-in: one item per local day, id `checkin-YYYY-MM-DD`, so two
// devices editing the same day write the same file (newest updatedAt wins).
// Pure logic, no I/O, no mutation: every change takes `now`.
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

export function setMood(c, id, value, now) {
  if (!FEELING_IDS.has(id)) throw new RangeError(`Unknown feeling ${id}`);
  return stamp(c, { moods: { ...c.moods, [id]: level(value) } }, now);
}

export function setComedown(c, value, at, now) {
  if (at != null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(at)) throw new RangeError(`A time is HH:MM, not ${at}`);
  return stamp(c, { comedown: level(value), comedownAt: at || null }, now);
}

export const setNotes = (c, notes, now) => stamp(c, { notes: String(notes ?? '') }, now);
export const setDietNote = (c, dietNote, now) => stamp(c, { dietNote: String(dietNote ?? '') }, now);

export function toggleDiet(c, dietId, now) {
  const list = c.diet ?? [];
  return stamp(c, { diet: list.includes(dietId) ? list.filter((d) => d !== dietId) : [...list, dietId] }, now);
}

const blank = (s) => !String(s ?? '').trim();

// True when nothing has been answered (a 0 is an answer).
export function isEmpty(c) {
  return Object.values(c.moods ?? {}).every((v) => levelOf(v) === null)
    && levelOf(c.comedown) === null && !timeOf(c.comedownAt) && blank(c.notes) && !(c.diet ?? []).length && blank(c.dietNote);
}

const isCheckin = (i) => i?.kind === 'checkin' && typeof i.day === 'string';
const newer = (a, b) => (!b || (a.updatedAt ?? '') > (b.updatedAt ?? '') ? a : b);

// The check-in for a day, or null. Ids are per day, so normally there is one;
// should two ever meet, the newer edit wins.
export function checkinFor(items, day) {
  const id = checkinId(day);
  let found = null;
  for (const i of items) if (isCheckin(i) && i.id === id) found = newer(i, found);
  return found;
}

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

// Feelings × days for the last `weeks` weeks, newest day last; blank cells are null.
export function patternGrid(items, today, weeks) {
  const days = daysBack(today, weeks * 7);
  const wanted = new Set(days.map(checkinId));
  const byDay = new Map();
  for (const i of items) {
    if (isCheckin(i) && wanted.has(i.id)) byDay.set(i.day, newer(i, byDay.get(i.day)));
  }
  const at = days.map((d) => byDay.get(d) ?? null);
  const live = at.map((c) => (c && !isEmpty(c) ? c : null));
  return {
    days,
    rows: FEELINGS.map((feeling) => ({ feeling, cells: live.map((c) => levelOf(c?.moods?.[feeling.id])) })),
    comedown: live.map((c) => levelOf(c?.comedown)),
    comedownAt: live.map((c) => timeOf(c?.comedownAt)),
    notes: live.map((c) => Boolean(c && !blank(c.notes))),
    diet: live.map((c) => [...(c?.diet ?? [])]),
    dietNote: live.map((c) => String(c?.dietNote ?? '').trim()),
    checked: live.map(Boolean),
    count: live.filter(Boolean).length,
  };
}

// The Today card: 'done' once today has an answer, 'skipped' if skipped today
// (a skip lasts for that day only), otherwise 'todo'.
export function cardState(checkin, skippedDay, today) {
  if (checkin && !isEmpty(checkin)) return 'done';
  return skippedDay === today ? 'skipped' : 'todo';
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
