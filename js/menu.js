// Winning Menu: a short, hand-picked list of wins — Biggest, This year, For a
// goal (active projects) and Earlier. One file per win:
// `{ kind: 'win', text, note, when, biggest, projectId, from, … }`. `when` is
// 'YYYY', 'YYYY-MM' or 'YYYY-MM-DD' (or null). Promoted wins copy their text, so
// they outlive the task, idea or project they came from. No counts, ever.
// Pure logic, no I/O.
import { dayKey } from './checkin.js';
import { activeProjects } from './projects.js';

export function winId(now, rand = Math.random) {
  const tail = Array.from({ length: 4 }, () => '0123456789abcdefghijklmnopqrstuvwxyz'[Math.floor(rand() * 36) % 36]).join('');
  return `win-${now.toISOString().replace(/[-:.]/g, '')}-${tail}`;
}

const WHEN = /^\d{4}(-\d{2}(-\d{2})?)?$/;
// A real year, month or day: no month 13, no 31 February.
const validWhen = (s) => {
  if (!WHEN.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  if (m !== undefined && (m < 1 || m > 12)) return false;
  if (d !== undefined && (d < 1 || d > new Date(y, m, 0).getDate())) return false;
  return true;
};
const text = (s) => String(s ?? '').trim();

export function newWin({ text: t = '', note = '', when, biggest = false, projectId = null, from = null } = {}, now, { rand = Math.random } = {}) {
  const iso = now.toISOString();
  return {
    id: winId(now, rand), kind: 'win', text: text(t), note: text(note),
    when: when === undefined ? String(now.getFullYear()) : (validWhen(String(when ?? '')) ? when : null),
    biggest: Boolean(biggest), projectId: projectId || null, from, createdAt: iso, updatedAt: iso,
  };
}

export function editWin(w, patch, now) {
  const next = { ...w, updatedAt: now.toISOString() };
  if ('text' in patch) next.text = text(patch.text);
  if ('note' in patch) next.note = text(patch.note);
  // Blank clears it; text that can't be read as a date keeps what was there, never silently erases it.
  if ('when' in patch) next.when = !text(patch.when) ? null : validWhen(text(patch.when)) ? text(patch.when) : w.when;
  if ('biggest' in patch) next.biggest = Boolean(patch.biggest);
  if ('projectId' in patch) next.projectId = patch.projectId || null;
  if ('strengths' in patch) next.strengths = [...new Set(patch.strengths ?? [])];
  return next;
}

export const binWin = (w, now) => ({ ...w, binnedAt: now.toISOString(), updatedAt: now.toISOString() });
export const isWin = (i) => i?.kind === 'win' && Boolean(text(i.text)) && !i.binnedAt;

// The local moment the `when` period ends: the next year, month or day.
export function whenEnd(when) {
  if (!validWhen(String(when ?? ''))) return null;
  const [y, m, d] = when.split('-').map(Number);
  if (d) return new Date(y, m - 1, d + 1);
  if (m) return new Date(y, m, 1);
  return new Date(y + 1, 0, 1);
}

// Some of its period falls in the last 12 months (generous: '2026' counts all through 2027).
export function inThisYear(w, now) {
  const end = whenEnd(w.when);
  if (!end) return false;
  const yearAgo = new Date(now);
  yearAgo.setFullYear(now.getFullYear() - 1);
  return end > yearAgo;
}

const byWhen = (a, b) => {
  const wa = a.when ?? '';
  const wb = b.when ?? '';
  if (wa !== wb) return wa < wb ? 1 : -1;
  return a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0;
};

const liveWins = (items) => items.filter(isWin).sort(byWhen);

export function menuSections(items, now) {
  const wins = liveWins(items);
  const rest = wins.filter((w) => !w.biggest);
  return {
    biggest: wins.filter((w) => w.biggest),
    thisYear: rest.filter((w) => inThisYear(w, now)),
    earlier: rest.filter((w) => !inThisYear(w, now)),
    goals: activeProjects(items)
      .map((project) => ({ project, wins: wins.filter((w) => w.projectId === project.id) }))
      .filter((g) => g.wins.length),
  };
}

export const projectWins = (items, projectId) => liveWins(items).filter((w) => w.projectId === projectId);
export const winFrom = (items, kind, id) => items.find((i) => isWin(i) && i.from?.kind === kind && i.from?.id === id);
export const hasBiggest = (items) => items.some((i) => isWin(i) && i.biggest);

export function pickBiggest(items, rng = Math.random, n = 3) {
  const pool = items.filter((i) => isWin(i) && i.biggest);
  const out = [];
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rng() * pool.length) % pool.length, 1)[0]);
  return out;
}

const dayOf = (iso) => (iso ? dayKey(new Date(iso)) : undefined);

// A new (unsaved) win from a finished task, idea or project.
export function promoteDraft(source, now, { rand = Math.random } = {}) {
  if (source.kind === 'project') {
    return newWin({ text: source.name, when: dayOf(source.doneAt ?? source.updatedAt), projectId: source.id, from: { kind: 'project', id: source.id } }, now, { rand });
  }
  const kind = source.kind === 'task' ? 'task' : 'idea';
  return newWin({
    text: source.text, when: dayOf(source.doneAt), projectId: source.projectId ?? null, from: { kind, id: source.id },
  }, now, { rand });
}
