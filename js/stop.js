// S.T.O.P. after a setback: Stop the story, Tell the facts, Observe the
// obstacle, Protection through a system. Setbacks and systems are one file
// each: `{ kind: 'setback', story, facts, obstacles, … }` and
// `{ kind: 'system', versions: [{ n, text, learned, at }], … }`. A system is
// only ever adjusted, rested or deleted; it never "fails". Pure logic, no I/O.
import { dayKey } from './checkin.js';
import { newTask, dropTask } from './tasks.js';

export const OBSTACLES = Object.freeze([
  ['memory', 'Memory', 'I forgot'],
  ['starting', 'Starting', "I couldn't get going"],
  ['time', 'Time', 'It took longer, or I lost track'],
  ['emotion', 'Emotion', 'It felt too much'],
  ['environment', 'Environment', 'Things around me got in the way'],
  ['interest', 'Interest', "It couldn't hold my attention"],
].map(([id, label, hint]) => Object.freeze({ id, label, hint })));

const OBSTACLE_IDS = OBSTACLES.map((o) => o.id);

export const EXAMPLES = Object.freeze({
  memory: ['Keys in one bowl by the door', 'Medication next to the toothbrush', 'A note on the thing itself, not in my head'],
  starting: ['Write just the first tiny step', 'Set a 5-minute timer and stop when it rings', 'Start it with someone else in the room'],
  time: ['Set my own deadline two days early', 'Put the time on the calendar, not just the task', 'Halve the plan before I start'],
  emotion: ['Name the feeling, then do one small bit', 'Ask someone to sit with me while I do it'],
  environment: ['Phone charges outside the bedroom', 'Clear one space just for this', 'Headphones on means focus time'],
  interest: ['Pair it with music or a podcast', 'Turn it into a race against a timer', 'Do it right after something I enjoy'],
});

export const STORY_WORDS = Object.freeze(['always', 'never', 'every time', "i'm just", "i'm so", "i'm such", 'lazy', 'useless', 'stupid', 'hopeless', 'failure', "can't do anything"]);

const fold = (s) => String(s ?? '').toLowerCase().replace(/[’‘]/g, "'");
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PATTERNS = STORY_WORDS.map((w) => [w, new RegExp(`(^|[^a-z'])${escapeRe(w)}($|[^a-z'])`)]);

// The story words in `text`, each once, in STORY_WORDS order.
export function storyWords(text) {
  const t = fold(text);
  return PATTERNS.filter(([, re]) => re.test(t)).map(([w]) => w);
}

export function stopId(prefix, now, rand = Math.random) {
  const tail = Array.from({ length: 4 }, () => '0123456789abcdefghijklmnopqrstuvwxyz'[Math.floor(rand() * 36) % 36]).join('');
  return `${prefix}-${now.toISOString().replace(/[-:.]/g, '')}-${tail}`;
}

const text = (s) => String(s ?? '').trim();
const knownObstacles = (list) => OBSTACLE_IDS.filter((id) => (list ?? []).includes(id));

export function newSetback(now, { taskId = null, rand = Math.random } = {}) {
  const iso = now.toISOString();
  return {
    id: stopId('setback', now, rand), kind: 'setback', at: iso, day: dayKey(now),
    story: '', facts: '', obstacles: [], obstacleNote: '', friend: '',
    systemId: null, taskId, createdAt: iso, updatedAt: iso,
  };
}

const SETBACK_TEXT = ['story', 'facts', 'obstacleNote', 'friend'];

export function editSetback(s, patch, now) {
  const next = { ...s, updatedAt: now.toISOString() };
  for (const k of SETBACK_TEXT) if (k in patch) next[k] = text(patch[k]);
  if ('obstacles' in patch) next.obstacles = knownObstacles(patch.obstacles);
  if ('systemId' in patch) next.systemId = patch.systemId ?? null;
  return next;
}

export const binSetback = (s, now) => ({ ...s, binnedAt: now.toISOString(), updatedAt: now.toISOString() });
export const isSetback = (i) => i?.kind === 'setback' && !i.binnedAt;
export const isEmptySetback = (s) => SETBACK_TEXT.every((k) => !text(s[k])) && !(s.obstacles ?? []).length;

// ---------- systems ----------

export function newSystem(systemText, obstacles, now, { rand = Math.random } = {}) {
  const iso = now.toISOString();
  return {
    id: stopId('system', now, rand), kind: 'system', obstacles: knownObstacles(obstacles),
    versions: [{ n: 1, text: text(systemText), learned: '', at: iso }],
    status: 'active', checkTaskId: null, workingSince: null, createdAt: iso, updatedAt: iso,
  };
}

export const currentVersion = (sys) => sys.versions[sys.versions.length - 1];
export const isSystem = (i) => i?.kind === 'system' && !i.binnedAt && Array.isArray(i.versions) && i.versions.length > 0;

const touch = (sys, patch, now) => ({ ...sys, ...patch, updatedAt: now.toISOString() });

export function adjustSystem(sys, systemText, learned, now) {
  const v = { n: currentVersion(sys).n + 1, text: text(systemText), learned: text(learned), at: now.toISOString() };
  return touch(sys, { versions: [...sys.versions, v], workingSince: null, status: 'active' }, now);
}

export const restSystem = (sys, now) => touch(sys, { status: 'resting' }, now);
export const wakeSystem = (sys, now) => touch(sys, { status: 'active' }, now);
export const markWorking = (sys, now) => (sys.workingSince ? sys : touch(sys, { workingSince: now.toISOString() }, now));
export const binSystem = (sys, now) => touch(sys, { binnedAt: now.toISOString() }, now);

const newestUpdated = (a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0);
export const activeSystems = (items) => items.filter((i) => isSystem(i) && i.status !== 'resting').sort(newestUpdated);
export const restingSystems = (items) => items.filter((i) => isSystem(i) && i.status === 'resting').sort(newestUpdated);
export const matchingSystems = (items, obstacles) => activeSystems(items).filter((s) => s.obstacles.some((o) => obstacles.includes(o)));

// Every live setback, newest first. Shown folded on Inspire, never counted.
export const allSetbacks = (items) => items
  .filter(isSetback)
  .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));

export const setbacksFor = (items, systemId) => items
  .filter((i) => isSetback(i) && i.systemId === systemId)
  .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));

// ---------- check tasks ----------

export function newCheckTask(sys, now, id) {
  return { ...newTask({ text: `Check: ${currentVersion(sys).text}`, timeframe: 'week' }, now, id), checkSystemId: sys.id };
}

// Open check tasks for a system, found by their own link (checkTaskId on the system is only a hint
// and goes stale when a done check task is reopened, or two devices each add one).
export const openCheckTasks = (items, systemId) => items.filter((i) => i.kind === 'task' && i.state === 'open' && i.checkSystemId === systemId);

// Everything a finished flow writes: [system?, setback, task?], or [] when there is nothing to keep.
// choice: { kind: 'new', text } | { kind: 'adjust', systemId, text, learned } | { kind: 'none' }.
export function finishSetback(draft, { items, now, choice, checkBack = false, taskId }) {
  const wanted = choice && choice.kind !== 'none' && text(choice.text) ? choice : null;
  if (!wanted && isEmptySetback(draft)) return [];
  let sys = null;
  if (wanted?.kind === 'new') sys = newSystem(wanted.text, draft.obstacles, now);
  if (wanted?.kind === 'adjust') {
    const existing = items.find((i) => i.id === wanted.systemId && isSystem(i));
    if (existing) sys = adjustSystem(existing, wanted.text, wanted.learned, now);
  }
  const setback = editSetback(draft, { systemId: sys?.id ?? null }, now);
  if (!sys) return [setback];
  if (checkBack && !openCheckTasks(items, sys.id).length) {
    const task = newCheckTask(sys, now, taskId);
    return [{ ...sys, checkTaskId: task.id }, setback, task];
  }
  return [sys, setback];
}

// A check task just ticked done (from anywhere): its system, marked working, or null.
export function checkDone(task, prevTask, items, now) {
  if (!task?.checkSystemId || task.state !== 'done' || prevTask?.state === 'done') return null;
  const sys = items.find((i) => i.id === task.checkSystemId);
  if (!isSystem(sys)) return null;
  return touch(markWorking(sys, now), { checkTaskId: sys.checkTaskId === task.id ? null : sys.checkTaskId }, now);
}

// Resting or deleting a system: the system, plus its open check task dropped.
export function systemChange(sys, change, items, now) {
  const next = change === 'bin' ? binSystem(sys, now) : restSystem(sys, now);
  const open = openCheckTasks(items, sys.id);
  return open.length ? [{ ...next, checkTaskId: null }, ...open.map((t) => dropTask(t, now))] : [next];
}
