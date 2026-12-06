// One-way move from the old inbox/note/link/task items to ideas and tasks.
// Pure logic, no I/O. Runs on every load and is idempotent: an item is
// recognised as migrated by its shape, so an old item synced in later from
// another device is still picked up on the next pass.
import { DEFAULT_CONTEXTS, TAG_CONTEXTS } from './contexts.js';
import { guessUrgent, timeframeFromReminder } from './tasks.js';

// Migrated copies are stamped one millisecond after the copy they came from,
// never with `now`. Housekeeping also migrates a stale cached copy when sync
// failed; stamped `now`, it would beat a newer real edit made elsewhere under
// newest-updatedAt-wins. Real edits are stamped `now`, so they always win.
function afterOld(updatedAt) {
  const ms = Date.parse(updatedAt);
  return new Date((Number.isNaN(ms) ? 0 : ms) + 1).toISOString();
}

const IDEA_STATUS = { inbox: 'inbox', note: 'kept', link: 'kept', discarded: 'discarded' };
const tagContexts = (tag) => (Object.hasOwn(TAG_CONTEXTS, tag ?? '') ? [TAG_CONTEXTS[tag].id] : []);

// Fields only the old shapes used.
function withoutOldFields(item) {
  const { tag, markedNow, missedOfferedOn, state, ...rest } = item;
  return rest;
}

function toIdea(item) {
  return {
    ...withoutOldFields(item),
    kind: 'idea', status: IDEA_STATUS[item.kind], note: item.note ?? '',
    contexts: tagContexts(item.tag), urgent: null, important: null, projectId: null, waitingOn: null,
    updatedAt: afterOld(item.updatedAt),
  };
}

function migratedTimeframe(item, now) {
  if (item.markedNow) return 'today';
  if (!item.remindAt) return 'week';
  const timeframe = timeframeFromReminder(item.remindAt, now);
  return timeframe === 'someday' ? 'week' : timeframe;
}

function toTask(item, now) {
  const timeframe = migratedTimeframe(item, now);
  const done = item.state === 'done';
  return {
    ...withoutOldFields(item),
    state: done ? 'done' : 'open',
    doneAt: done ? (item.doneAt ?? item.updatedAt ?? null) : null,
    timeframe, timeframeSetAt: now.toISOString(), urgent: guessUrgent(timeframe), urgentIsGuess: true, important: null,
    sourceIdeaId: null, projectId: null, waitingOn: null, contexts: tagContexts(item.tag),
    updatedAt: afterOld(item.updatedAt),
  };
}

// Returns only the items that changed (see afterOld for their updatedAt).
export function migrateItems(items, now) {
  const out = [];
  for (const item of items) {
    if (item.kind in IDEA_STATUS) out.push(toIdea(item));
    else if (item.kind === 'task' && !('timeframe' in item)) out.push(toTask(item, now));
  }
  return out;
}

// Settings with `patch` added, for a change the person made. Adds to the real
// settings item when there is one. Makes a new one only when no other copy can
// exist: no OneDrive, or a sync has listed OneDrive since opening. Otherwise
// null — a stub stamped now would beat the real settings on the next sync.
export function settingsWith(stored, patch, { oneDrive, syncedOnce }, now) {
  if (!stored && oneDrive && !syncedOnce) return null;
  return { ...(stored ?? { id: 'settings', kind: 'settings' }), ...patch, updatedAt: now.toISOString() };
}

// Settings without contexts gain the defaults plus every tag context in use,
// whether still an old `tag` or already moved onto an item's `contexts`
// (the real settings may arrive from another device after items migrated).
export function settingsNeedsContexts(settings, items) {
  if (Array.isArray(settings.contexts)) return null;
  const contexts = DEFAULT_CONTEXTS.map((c) => ({ ...c }));
  const used = new Set(items.flatMap((i) => [i.tag, ...(Array.isArray(i.contexts) ? i.contexts : [])]));
  for (const [tag, context] of Object.entries(TAG_CONTEXTS)) {
    if ((used.has(tag) || used.has(context.id)) && !contexts.some((c) => c.id === context.id)) contexts.push({ ...context });
  }
  return { ...settings, contexts, updatedAt: afterOld(settings.updatedAt) };
}
