// Confidence Bank: evidence for yourself, one entry per file
// `{ id: 'bank-<compact ISO>-<rand4>', kind: 'bank', at, day, effort, success, progress, … }`.
// Effort and Progress are text; Success is [{ text, fromId? }], where a ticked
// win keeps its title as it was that day. The evening runs 18:00–03:59, and
// before 04:00 it is still "last night". Pure logic, no I/O, no mutation.
import { dayKey, shiftDay } from './checkin.js';
import { winsOn } from './wins.js';

export const EVENING_FROM = 18;
export const NIGHT_ENDS = 4;

// The day an entry made `now` is about: before 04:00, the day before.
export function bankDay(now) {
  const today = dayKey(now);
  return now.getHours() < NIGHT_ENDS ? shiftDay(today, -1) : today;
}

export const isEvening = (now) => now.getHours() >= EVENING_FROM || now.getHours() < NIGHT_ENDS;

export function bankId(now, rand = Math.random) {
  const tail = Array.from({ length: 4 }, () => '0123456789abcdefghijklmnopqrstuvwxyz'[Math.floor(rand() * 36) % 36]).join('');
  return `bank-${now.toISOString().replace(/[-:.]/g, '')}-${tail}`;
}

// A blank entry for `bankDay(now)`, or (day given) an earlier day: that one is
// `timeless`, at local noon, like a mood added later. Saved only once filled in.
export function newBank(now, { day = null, rand = Math.random } = {}) {
  const iso = now.toISOString();
  const current = bankDay(now);
  const onDay = day && day !== current ? day : current;
  const [y, m, d] = onDay.split('-').map(Number);
  return {
    id: bankId(now, rand), kind: 'bank', day: onDay,
    at: onDay === current ? iso : new Date(y, m - 1, d, 12).toISOString(),
    ...(onDay === current ? {} : { timeless: true }),
    effort: '', success: [], progress: '', createdAt: iso, updatedAt: iso,
  };
}

const text = (s) => String(s ?? '').trim();

export function editBank(entry, patch, now) {
  const next = { ...entry, updatedAt: now.toISOString() };
  if ('effort' in patch) next.effort = text(patch.effort);
  if ('progress' in patch) next.progress = text(patch.progress);
  if ('success' in patch) {
    next.success = (patch.success ?? [])
      .map((s) => ({ text: text(s.text), ...(s.fromId ? { fromId: s.fromId } : {}) }))
      .filter((s) => s.text);
  }
  if ('strengths' in patch) next.strengths = [...new Set(patch.strengths ?? [])];
  return next;
}

export const binBank = (entry, now) => ({ ...entry, binnedAt: now.toISOString(), updatedAt: now.toISOString() });

export const isBank = (i) => i?.kind === 'bank' && typeof i.day === 'string' && !i.binnedAt;

export const isEmptyBank = (e) => !e.media && !text(e.effort) && !text(e.progress) && !(e.success ?? []).some((s) => text(s?.text));

const live = (items) => items.filter((i) => isBank(i) && !isEmptyBank(i));
const byAt = (a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0);

// A day's entries, oldest first.
export const bankFor = (items, day) => live(items).filter((e) => e.day === day).sort(byAt);

export const hasBank = (items) => items.some((i) => isBank(i) && !isEmptyBank(i));

// The wins to offer for `day`: that day's from 04:00 on, plus the next morning's before 04:00
// (so each win belongs to exactly one bank day),
// newest first, without any already banked in another live entry that day.
export function winsForBank(items, day, { exceptId = null, titleOf = (i) => i.text ?? '' } = {}) {
  const banked = new Set(live(items).filter((e) => e.day === day && e.id !== exceptId)
    .flatMap((e) => e.success.map((s) => s.fromId).filter(Boolean)));
  const lateNight = winsOn(items, shiftDay(day, 1)).filter((w) => new Date(w.at).getHours() < NIGHT_ENDS);
  const sameDay = winsOn(items, day).filter((w) => new Date(w.at).getHours() >= NIGHT_ENDS);
  return [...lateNight, ...sameDay]
    .filter((w) => !banked.has(w.item.id))
    .map((w) => ({ text: titleOf(w.item), fromId: w.item.id }));
}

const weight = (e) => (text(e.effort) ? 3 : 1);

// Up to three entries to reread, none in `shown`. With nothing shown yet the
// newest comes first; the rest are drawn at random, effort entries 3× as likely.
export function pickReread(items, { shown = [], rng = Math.random } = {}) {
  const seen = new Set(shown);
  const pool = live(items).filter((e) => !seen.has(e.id));
  const out = [];
  if (!shown.length && pool.length) {
    const newest = pool.reduce((a, b) => (byAt(a, b) >= 0 ? a : b));
    out.push(newest);
    pool.splice(pool.indexOf(newest), 1);
  }
  while (out.length < 3 && pool.length) {
    let r = rng() * pool.reduce((sum, e) => sum + weight(e), 0);
    let i = 0;
    for (; i < pool.length - 1; i++) {
      r -= weight(pool[i]);
      if (r < 0) break;
    }
    out.push(pool.splice(i, 1)[0]);
  }
  return out;
}

// What the bank sheet shows: the stored entry, unless the sheet's typed state was kept aside
// (a trip to the strengths editor), which is shown until Save or Close.
export const sheetEntry = (saved, { draft, edited = false }) => (edited || !isBank(saved) ? draft : saved);
