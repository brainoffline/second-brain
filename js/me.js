// Me: everything logged about the owner, in one place — moods, things done,
// wins, Confidence Bank entries and setbacks. Pure logic, no I/O.
import { dayKey, isEntry, isEmpty, entryTime, overallFace, FEELINGS, levelOf, hasVoice } from './checkin.js';
import { fold } from './search.js';
import { winsOn } from './wins.js';
import { isWin } from './menu.js';
import { isBank, isEmptyBank, bankFor, bankDay, isEvening } from './bank.js';
import { isSetback, isEmptySetback } from './stop.js';
import { isDoneIdea } from './ideas.js';

export const ME_FILTERS = Object.freeze(['all', 'mood', 'wins', 'bank', 'setback']);
export const ME_DAYS = 14;

// A mood entry's short label: its face, else its strongest feeling, else "Logged".
export function moodLabel(e) {
  const face = overallFace(e.overall);
  if (face) return `${face.face} ${face.label}`;
  const top = FEELINGS.map((f) => [f, levelOf(e.moods?.[f.id])]).filter(([, v]) => v != null).sort((a, b) => b[1] - a[1])[0];
  return top ? `🧠 ${top[0].label} ${top[1]}` : '🧠 Logged';
}

// What Today's "Me today" strip shows.
export function meToday(items, now) {
  const today = dayKey(now);
  const moods = items.filter((i) => isEntry(i) && i.day === today && !isEmpty(i))
    .sort((a, b) => ((a.at ?? '') < (b.at ?? '') ? -1 : 1));
  const done = winsOn(items, today).length;
  const wins = items.filter((i) => isWin(i) && dayKey(new Date(i.createdAt)) === today).length;
  const banked = bankFor(items, bankDay(now)).some((e) => !isEmptyBank(e));
  return { moods: moods.length, lastMood: moods.at(-1) ?? null, wins: done + wins, banked, evening: isEvening(now) };
}

const doneThing = (i) => (i.kind === 'task' && i.state === 'done') || (i.kind === 'idea' && isDoneIdea(i) && i.status !== 'discarded');

export const queryWords = (query) => [...new Set(fold(query).split(/\s+/).filter(Boolean))];

// The words a Me search looks in. A mood's transcript counts while its voice
// note is attached; a setback's story never does, as in Search.
export function rowWords(kind, i, { titleOf = (x) => x.text ?? '', transcriptOf = () => '' } = {}) {
  switch (kind) {
    case 'mood': return [moodLabel(i), i.notes, i.dietNote, hasVoice(i) ? transcriptOf(i.id) : ''];
    case 'done': return [titleOf(i)];
    case 'win': return [i.text, i.note];
    case 'bank': return [i.progress, i.effort, ...(i.success ?? []).map((x) => x.text)];
    default: return [i.facts, i.obstacleNote, i.friend];
  }
}

// One row per logged thing: { kind, item, at, day, time }. kind is mood, done,
// win, bank or setback. Newest first, the last `days` days (by local day).
// With a query, every day is searched and only rows holding every word are kept.
export function timeline(items, now, { filter = 'all', days = ME_DAYS, query = '', titleOf, transcriptOf } = {}) {
  const want = queryWords(query);
  if (want.length) days = 36500;
  const from = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1), 12));
  const rows = [];
  const add = (kind, item, at, day = dayKey(new Date(at))) => {
    if (at && day >= from) rows.push({ kind, item, at, day });
  };
  for (const i of items) {
    if (isEntry(i) && !isEmpty(i)) add('mood', i, i.at ?? `${i.day}T12:00:00`, i.day);
    else if (i.doneAt && doneThing(i)) add('done', i, i.doneAt);
    else if (isWin(i)) add('win', i, i.createdAt);
    else if (isBank(i) && !isEmptyBank(i)) add('bank', i, i.at, i.day);
    else if (isSetback(i) && !isEmptySetback(i)) add('setback', i, i.at, i.day);
  }
  const keep = {
    all: () => true,
    mood: (r) => r.kind === 'mood',
    wins: (r) => r.kind === 'done' || r.kind === 'win',
    bank: (r) => r.kind === 'bank',
    setback: (r) => r.kind === 'setback',
  }[filter] ?? (() => true);
  const found = (r) => {
    if (!want.length) return true;
    const text = fold(rowWords(r.kind, r.item, { titleOf, transcriptOf }).filter(Boolean).join('\n'));
    return want.every((w) => text.includes(w));
  };
  return rows.filter(keep).filter(found)
    .map((r) => ({ ...r, time: r.kind === 'mood' ? entryTime(r.item) : r.item.timeless ? null : timeOf(r.at) }))
    .sort((a, b) => (a.day !== b.day ? (a.day < b.day ? 1 : -1) : a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}

const pad = (n) => String(n).padStart(2, '0');
function timeOf(iso) {
  const t = new Date(iso);
  return Number.isNaN(t.getTime()) ? null : `${pad(t.getHours())}:${pad(t.getMinutes())}`;
}

// True when anything older than the window exists, so "Show earlier" has something to show.
export function hasEarlier(items, now, opts = {}) {
  const shown = timeline(items, now, opts).length;
  return timeline(items, now, { ...opts, days: 3650 }).length > shown;
}
