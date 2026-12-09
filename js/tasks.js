// Tasks: actionable items with a required, rolling timeframe. Pure logic, no I/O.
import { localDay } from './model.js';
import { isWaiting } from './waiting.js';

export const TIMEFRAMES = ['today', 'week', 'month', 'someday'];
export const TIMEFRAME_LABEL = { today: 'Today', week: 'This week', month: 'This month', someday: 'Someday' };

const DAY_MS = 86400000;
const ROLLING_DAYS = { week: 7, month: 30 };
const EDITABLE = ['text', 'firstStep', 'contexts', 'projectId', 'remindAt', 'calendarEventId', 'waitingOn', 'lowDay'];

export const guessUrgent = (timeframe) => timeframe === 'today' || timeframe === 'week';

export function newTask(
  { text, firstStep = '', timeframe, sourceIdeaId = null, projectId = null, contexts = [], important = null, remindAt = null, lowDay = false },
  now,
  id,
) {
  if (!TIMEFRAMES.includes(timeframe)) throw new Error('A task needs a timeframe');
  const iso = now.toISOString();
  return {
    id, kind: 'task', text, firstStep, timeframe, timeframeSetAt: iso, state: 'open',
    sourceIdeaId, projectId, contexts, important, remindAt,
    urgent: guessUrgent(timeframe), urgentIsGuess: true,
    waitingOn: null, calendarEventId: null, doneAt: null,
    createdAt: iso, updatedAt: iso,
    ...(lowDay ? { lowDay: true } : {}),
  };
}

export function timeframeFromReminder(remindAtIso, now) {
  const at = new Date(remindAtIso);
  if (localDay(at) === localDay(now)) return 'today';
  const diff = at - now;
  if (diff < 7 * DAY_MS) return 'week';
  if (diff < 30 * DAY_MS) return 'month';
  return 'someday';
}

export function runsOutAt(task) {
  const set = new Date(task.timeframeSetAt);
  if (task.timeframe === 'today') return new Date(set.getFullYear(), set.getMonth(), set.getDate() + 1);
  const days = ROLLING_DAYS[task.timeframe];
  if (!days) return null;
  const end = new Date(set);
  end.setDate(end.getDate() + days);
  return end;
}

const isOpen = (i) => i.kind === 'task' && i.state === 'open';

export function isExpired(task, now) {
  if (!isOpen(task) || task.waitingOn) return false;
  const end = runsOutAt(task);
  return end !== null && now >= end;
}

const touch = (task, changes, now) => ({ ...task, ...changes, updatedAt: now.toISOString() });

export function setTimeframe(task, timeframe, now) {
  if (!TIMEFRAMES.includes(timeframe)) throw new Error('A task needs a timeframe');
  const changes = { timeframe, timeframeSetAt: now.toISOString() };
  if (task.urgentIsGuess) changes.urgent = guessUrgent(timeframe);
  return touch(task, changes, now);
}

export const setUrgent = (task, urgent, now) => touch(task, { urgent, urgentIsGuess: false }, now);
export const setImportant = (item, important, now) => touch(item, { important }, now);

export function editTask(task, patch, now) {
  const own = Object.fromEntries(EDITABLE.filter((k) => k in patch).map((k) => [k, patch[k]]));
  return touch(task, own, now);
}

export const completeTask = (task, now) => touch(task, { state: 'done', doneAt: now.toISOString() }, now);
// Not done after all: back to open in the same timeframe, which starts again
// from now so a task done on an earlier day doesn't come back already expired.
export const reopenTask = (task, now) => touch(task, { state: 'open', doneAt: null, timeframeSetAt: now.toISOString() }, now);
export const dropTask = (task, now) => touch(task, { state: 'dropped' }, now);

const doable = (items) => items.filter((i) => isOpen(i) && !isWaiting(i, items));
const inContext = (t, context) => !context || (t.contexts ?? []).includes(context);

export const openTasks = (items) => items.filter(isOpen);

export function todayTasks(items, now, { context = null } = {}) {
  const today = localDay(now);
  return doable(items).filter(
    (t) => inContext(t, context)
      && (t.timeframe === 'today' || (t.remindAt && localDay(new Date(t.remindAt)) === today)),
  );
}

export function tasksByTimeframe(items, now, { context = null, projectId = null } = {}) {
  const groups = Object.fromEntries(TIMEFRAMES.map((tf) => [tf, []]));
  for (const t of doable(items)) {
    if (inContext(t, context) && (!projectId || t.projectId === projectId)) groups[t.timeframe].push(t);
  }
  return groups;
}

export function expiredTasks(items, now) {
  return doable(items).filter((t) => isExpired(t, now) || (t.remindAt && new Date(t.remindAt) < now));
}

export function answerStillWant(task, choice, now) {
  const next = choice === 'done' ? completeTask(task, now) : setTimeframe(task, choice, now);
  return task.remindAt && new Date(task.remindAt) < now ? { ...next, remindAt: null } : next;
}

// A task whose timeframe ran out, or whose reminder passed. On lists it stays
// in place with a short note and Keep / Later, instead of a separate card.
export const carriedOver = (task, now) => isExpired(task, now) || Boolean(isOpen(task) && !task.waitingOn && task.remindAt && new Date(task.remindAt) < now);

// The note on a carried-over row: "reminder missed", "from yesterday", "from Mon" or "This week ran out".
export function carriedLabel(task, now) {
  if (task.remindAt && new Date(task.remindAt) < now && !isExpired(task, now)) return 'reminder missed';
  if (task.timeframe !== 'today') return `${TIMEFRAME_LABEL[task.timeframe]} ran out`;
  const set = new Date(task.timeframeSetAt ?? task.createdAt);
  const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(set.getFullYear(), set.getMonth(), set.getDate())) / 86400000);
  return days <= 1 ? 'from yesterday' : `from ${set.toLocaleDateString('en-GB', { weekday: 'short' })}`;
}

export function taskSourceIdea(task, items) {
  if (!task.sourceIdeaId) return null;
  const found = items.find((i) => i.id === task.sourceIdeaId);
  return { idea: found ?? null, removed: !found || found.status === 'discarded' };
}
