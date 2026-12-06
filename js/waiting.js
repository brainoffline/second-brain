// Waiting on: pure logic for items blocked on a person/thing or on another item.
import { localDay } from './model.js';

const DAY_MS = 86400000;

const withWaiting = (item, waitingOn, now) => ({ ...item, waitingOn, updatedAt: now.toISOString() });

export function waitOnExternal(item, what, now, followUpDays = 7) {
  return withWaiting(item, { type: 'external', what, since: now.toISOString(), followUpDays }, now);
}

function waitsOnTransitively(startId, targetId, items) {
  const seen = new Set();
  let id = startId;
  while (id && !seen.has(id)) {
    if (id === targetId) return true;
    seen.add(id);
    const cur = items.find((i) => i.id === id);
    id = cur?.waitingOn?.type === 'item' ? cur.waitingOn.id : null;
  }
  return false;
}

export function waitOnItem(item, otherId, items, now) {
  if (otherId === item.id) throw new Error('self');
  if (isReleased(items.find((i) => i.id === otherId))) throw new Error('finished');
  if (waitsOnTransitively(otherId, item.id, items)) throw new Error('cycle');
  return withWaiting(item, { type: 'item', id: otherId, since: now.toISOString() }, now);
}

export const stopWaiting = (item, now) => withWaiting(item, null, now);

// Only a target that is here and finished releases: a missing one may simply not
// have synced to this device yet, so the item keeps waiting (stop it by hand).
function isReleased(target) {
  if (!target) return false;
  if (target.kind === 'idea') return target.status === 'discarded' || target.done === true;
  return target.state === 'done' || target.state === 'dropped';
}

export function isWaiting(item, items) {
  const w = item.waitingOn;
  if (!w) return false;
  if (w.type === 'external') return true;
  return !isReleased(items.find((i) => i.id === w.id));
}

// Only live items are chased or released: open tasks, and ideas in the inbox or library that are not done.
const isLive = (i) => (i.kind === 'task'
  ? i.state === 'open'
  : i.kind === 'idea' && (i.status === 'inbox' || i.status === 'kept') && i.done !== true);

export const releasedNow = (items) =>
  items.filter((i) => i.waitingOn?.type === 'item' && isLive(i) && !isWaiting(i, items));

const daysSince = (since, now) => Math.max(0, Math.floor((now - new Date(since)) / DAY_MS));

export function followUpsDue(items, now) {
  const today = localDay(now);
  return items.filter((i) => {
    const w = i.waitingOn;
    return w?.type === 'external'
      && isLive(i)
      && daysSince(w.since, now) >= w.followUpDays
      && i.followUpOfferedOn !== today;
  });
}

export function resolveFollowUp(item, choice, now) {
  const base = { ...item, followUpOfferedOn: localDay(now), updatedAt: now.toISOString() };
  if (choice === 'arrived') return { item: { ...base, waitingOn: null }, chase: null };
  const reset = { ...base, waitingOn: { ...item.waitingOn, since: now.toISOString() } };
  if (choice === 'keep') return { item: reset, chase: null };
  return {
    item: reset,
    chase: {
      text: 'Follow up: ' + item.waitingOn.what,
      timeframe: 'today',
      sourceIdeaId: item.kind === 'idea' ? item.id : item.sourceIdeaId,
      projectId: item.projectId,
    },
  };
}

export function waitingLabel(item, items, now) {
  const w = item.waitingOn;
  if (w.type === 'item') return items.find((i) => i.id === w.id)?.text ?? 'Removed item';
  const n = daysSince(w.since, now);
  return `${w.what} · ${n === 0 ? 'today' : n === 1 ? '1 day' : `${n} days`}`;
}
