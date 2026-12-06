// Important/Urgent grid: place open tasks and kept ideas on a 2x2. Pure logic, no I/O.
import { localDay } from './model.js';

export const QUADRANTS = [
  { id: 'do', emoji: '🔥', label: 'Do now', urgent: true, important: true },
  { id: 'plan', emoji: '🌱', label: 'Plan it', urgent: false, important: true },
  { id: 'quick', emoji: '⚡', label: 'Quick / hand off', urgent: true, important: false },
  { id: 'drop', emoji: '🍂', label: 'Let it go', urgent: false, important: false },
];

const DAY_MS = 86400000;
const isTask = (i) => i.kind === 'task';
const touch = (item, changes, now) => ({ ...item, ...changes, updatedAt: now.toISOString() });

// letGoSince is the "in Let it go since" clock, kept apart from updatedAt so a keep answer can sync.
// Importance must be set; a task's urgency may be a timeframe guess, an idea's must be set by hand.
export function quadrantOf(item) {
  if (item.important == null) return null;
  if (!isTask(item) && item.urgent == null) return null;
  const q = QUADRANTS.find((x) => x.important === !!item.important && x.urgent === !!item.urgent);
  return q.id;
}

export function placeOnGrid(item, quadrantId, now) {
  if (quadrantId === null) {
    return touch(item, { important: null, ...(isTask(item) ? {} : { urgent: null }), letGoSince: null }, now);
  }
  const q = QUADRANTS.find((x) => x.id === quadrantId);
  if (!q) throw new Error(`Unknown quadrant: ${quadrantId}`);
  const stays = quadrantId === 'drop' && quadrantOf(item) === 'drop' && item.letGoSince;
  const changes = {
    important: q.important, urgent: q.urgent,
    letGoSince: quadrantId === 'drop' ? (stays ? item.letGoSince : now.toISOString()) : null,
  };
  if (isTask(item)) changes.urgentIsGuess = false;
  return touch(item, changes, now);
}

// A done idea is finished with: off the grid, out of the tray and the let-go nudges.
const onGrid = (i) => (isTask(i) ? i.state === 'open' : i.kind === 'idea' && (i.status === 'inbox' || i.status === 'kept') && i.done !== true);

export function gridItems(items, { context = null } = {}) {
  const out = { do: [], plan: [], quick: [], drop: [], tray: [] };
  for (const i of items) {
    if (!onGrid(i)) continue;
    if (context && !(i.contexts ?? []).includes(context)) continue;
    out[quadrantOf(i) ?? 'tray'].push(i);
  }
  return out;
}

export function letGoNudges(items, now, days = 14) {
  const today = localDay(now);
  return items.filter((i) => onGrid(i) && quadrantOf(i) === 'drop'
    && now - new Date(i.letGoSince ?? i.updatedAt) >= days * DAY_MS && i.letGoOfferedOn !== today);
}

export function answerLetGo(item, choice, now) {
  if (choice === 'keep') return touch(item, { letGoOfferedOn: localDay(now) }, now);
  if (choice !== 'drop') throw new Error(`Unknown choice: ${choice}`);
  return touch(item, isTask(item) ? { state: 'dropped' } : { status: 'discarded' }, now);
}
