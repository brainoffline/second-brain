// Strength Atlas: which strengths a win or a bank entry used, and how they
// rank. `strengths: string[]` (ids) on win and bank items; the list lives in
// settings.strengths ([{ id, name, hidden? }]), defaults below. Counts order
// and size the Atlas; they are never shown. Pure logic, no I/O.
import { dayKey } from './checkin.js';
import { isWin } from './menu.js';
import { isBank, isEmptyBank } from './bank.js';

const slug = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export const DEFAULT_STRENGTHS = Object.freeze([
  'Persistence', 'Curiosity', 'Creativity', 'Problem-solving', 'Kindness', 'Courage',
  'Humour', 'Calm in a crisis', 'Hyperfocus', 'Big-picture thinking', 'Honesty', 'Energy',
].map((name) => Object.freeze({ id: slug(name), name })));

export function strengthList(settings) {
  return settings && Array.isArray(settings.strengths) ? settings.strengths : DEFAULT_STRENGTHS;
}

export const visibleStrengths = (list) => list.filter((s) => !s.hidden);

// De-duplicated; ids in the list first, in list order; ids this device doesn't know kept last.
export function cleanStrengths(ids, list) {
  const set = new Set(ids ?? []);
  const known = list.filter((s) => set.has(s.id)).map((s) => s.id);
  return [...known, ...[...set].filter((id) => !known.includes(id))];
}

export function addStrength(list, name) {
  const clean = String(name ?? '').trim();
  if (!clean) return list;
  const base = slug(clean) || 'strength';
  const taken = new Set(list.map((s) => s.id));
  let id = base;
  for (let k = 2; taken.has(id); k++) id = `${base}-${k}`;
  return [...list, { id, name: clean }];
}

export const renameStrength = (list, id, name) => list.map((s) => (s.id === id ? { ...s, name } : s));

export function setHidden(list, id, hidden) {
  return list.map((s) => {
    if (s.id !== id) return s;
    const { hidden: _h, ...rest } = s;
    return hidden ? { ...rest, hidden: true } : rest;
  });
}

const FULL_DAY = /^\d{4}-\d{2}-\d{2}$/;

// The day a use counts on: a bank entry's day; a win's exact date, else when it was written down.
export function useDay(item) {
  if (item.kind === 'bank') return item.day;
  return FULL_DAY.test(String(item.when ?? '')) ? item.when : dayKey(new Date(item.createdAt));
}

const isEvidence = (i) => isWin(i) || (isBank(i) && !isEmptyBank(i));

function cutoff(now) {
  const d = new Date(now);
  d.setMonth(d.getMonth() - 3);
  return dayKey(d);
}

const tierAt = (i) => (i === 0 ? 1 : i <= 2 ? 2 : i <= 5 ? 3 : 4);

// [{ strength, tier, count }], most used first, then by name. Only strengths in the list, used at least once.
export function strengthRanks(items, list, now, window) {
  const from = cutoff(now);
  const counts = new Map();
  for (const i of items) {
    if (!isEvidence(i) || !(i.strengths ?? []).length) continue;
    if (window === 'lately' && useDay(i) < from) continue;
    for (const id of new Set(i.strengths)) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const ranked = list.filter((s) => counts.has(s.id))
    .map((strength) => ({ strength, count: counts.get(strength.id) }))
    .sort((a, b) => b.count - a.count || a.strength.name.localeCompare(b.strength.name));
  return ranked.map((r) => ({ ...r, tier: tierAt(ranked.findIndex((x) => x.count === r.count)) }));
}

export const topTwo = (ranks) => ranks.slice(0, 2).map((r) => r.strength.name);

export const defaultWindow = (items, list, now) => (strengthRanks(items, list, now, 'lately').length ? 'lately' : 'all');

export function evidence(items, id) {
  return items.filter((i) => isEvidence(i) && (i.strengths ?? []).includes(id))
    .sort((a, b) => {
      const da = useDay(a);
      const db = useDay(b);
      if (da !== db) return da < db ? 1 : -1;
      return a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0;
    });
}

// What a sheet's chips mean on save: the ticked ones, plus ids this device doesn't know (never shown as chips).
export function readStrengths(checked, previous, list) {
  const unknown = (previous ?? []).filter((id) => !list.some((s) => s.id === id));
  return cleanStrengths([...checked, ...unknown], list);
}
