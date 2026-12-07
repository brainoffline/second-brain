// S.T.O.P. after a setback: Stop the story, Tell the facts, Observe the
// obstacle, Protection through a system. Setbacks and systems are one file
// each: `{ kind: 'setback', story, facts, obstacles, … }` and
// `{ kind: 'system', versions: [{ n, text, learned, at }], … }`. A system is
// only ever adjusted, rested or deleted; it never "fails". Pure logic, no I/O.
import { dayKey } from './checkin.js';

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
