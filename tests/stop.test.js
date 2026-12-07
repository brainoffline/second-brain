process.env.TZ = 'Europe/London';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  OBSTACLES, EXAMPLES, storyWords, newSetback, editSetback, binSetback, isSetback, isEmptySetback,
} from '../js/stop.js';

const at = (y, mo, d, h = 10, mi = 0) => new Date(y, mo - 1, d, h, mi);
const rand = () => 0.5;

test('storyWords finds always, never and I\'m just, ignores "nevertheless"', () => {
  assert.deepEqual(storyWords('I always forget, I’m just hopeless. Nevertheless'), ['always', "i'm just", 'hopeless']);
  assert.deepEqual(storyWords('NEVER again. Every time!'), ['never', 'every time']);
});

test('storyWords on plain facts is empty', () => {
  assert.deepEqual(storyWords("I didn't open the letter on Tuesday."), []);
  assert.deepEqual(storyWords(''), []);
});

test("newSetback has today's day and the task link", () => {
  const s = newSetback(at(2026, 12, 7, 9), { taskId: 't1', rand });
  assert.equal(s.kind, 'setback');
  assert.equal(s.day, '2026-12-07');
  assert.equal(s.taskId, 't1');
  assert.equal(s.systemId, null);
  assert.match(s.id, /^setback-\d{8}T\d{9}Z-[0-9a-z]{4}$/);
  assert.equal(newSetback(at(2026, 12, 7, 9), { rand }).taskId, null);
});

test('editSetback trims, keeps known obstacles in order, does not mutate', () => {
  const s = newSetback(at(2026, 12, 7, 9), { rand });
  const later = at(2026, 12, 7, 10);
  const next = editSetback(s, { story: '  I am lazy ', facts: 'missed it\n', obstacles: ['time', 'bogus', 'memory', 'time'] }, later);
  assert.equal(next.story, 'I am lazy');
  assert.equal(next.facts, 'missed it');
  assert.deepEqual(next.obstacles, ['memory', 'time']);
  assert.equal(next.updatedAt, later.toISOString());
  assert.equal(s.story, '');
  assert.deepEqual(s.obstacles, []);
});

test('isEmptySetback: blank yes, one obstacle no', () => {
  const s = newSetback(at(2026, 12, 7, 9), { rand });
  assert.equal(isEmptySetback(s), true);
  assert.equal(isEmptySetback(editSetback(s, { obstacles: ['memory'] }, at(2026, 12, 7, 9))), false);
  assert.equal(isEmptySetback(editSetback(s, { friend: 'be kind' }, at(2026, 12, 7, 9))), false);
});

test('binned setback is not a setback', () => {
  const s = newSetback(at(2026, 12, 7, 9), { rand });
  assert.equal(isSetback(s), true);
  assert.equal(isSetback(binSetback(s, at(2026, 12, 7, 10))), false);
});

test('every obstacle has 2–3 examples, and the deck examples are there', () => {
  assert.deepEqual(OBSTACLES.map((o) => o.id), ['memory', 'starting', 'time', 'emotion', 'environment', 'interest']);
  for (const o of OBSTACLES) {
    assert.ok(o.label && o.hint);
    assert.ok(EXAMPLES[o.id].length >= 2 && EXAMPLES[o.id].length <= 3, o.id);
  }
  const all = Object.values(EXAMPLES).flat().join('\n').toLowerCase();
  for (const e of ['keys in one bowl', 'next to the toothbrush', 'two days early', 'outside the bedroom']) assert.ok(all.includes(e), e);
});

import {
  newSystem, currentVersion, isSystem, adjustSystem, restSystem, wakeSystem, markWorking, binSystem,
  activeSystems, restingSystems, matchingSystems, setbacksFor, newCheckTask, finishSetback, checkDone, systemChange,
} from '../js/stop.js';
import { completeTask, dropTask } from '../js/tasks.js';

const sys = (txt, obstacles, when) => newSystem(txt, obstacles, when, { rand });
const filled = (patch, when = at(2026, 12, 7, 9)) => editSetback(newSetback(when, { rand }), patch, when);

test('adjustSystem appends v2 with what was learned and clears workingSince', () => {
  const s = markWorking(sys('keys in the bowl', ['memory'], at(2026, 12, 1)), at(2026, 12, 3));
  const v2 = adjustSystem(s, 'bowl right by the door', 'the bowl was in the kitchen', at(2026, 12, 7));
  assert.deepEqual(v2.versions.map((v) => v.n), [1, 2]);
  assert.deepEqual(currentVersion(v2), { n: 2, text: 'bowl right by the door', learned: 'the bowl was in the kitchen', at: at(2026, 12, 7).toISOString() });
  assert.equal(v2.workingSince, null);
  assert.equal(v2.status, 'active');
  assert.equal(s.versions.length, 1);
});

test('markWorking sets the date once', () => {
  const once = markWorking(sys('x', ['time'], at(2026, 12, 1)), at(2026, 12, 2));
  assert.equal(markWorking(once, at(2026, 12, 5)).workingSince, at(2026, 12, 2).toISOString());
});

test('matchingSystems: shares an obstacle, active only, newest first', () => {
  const a = sys('a', ['memory'], at(2026, 12, 1));
  const b = sys('b', ['memory', 'time'], at(2026, 12, 3));
  const c = sys('c', ['emotion'], at(2026, 12, 4));
  const resting = restSystem(sys('r', ['memory'], at(2026, 12, 5)), at(2026, 12, 5));
  const gone = binSystem(sys('g', ['time'], at(2026, 12, 6)), at(2026, 12, 6));
  const items = [{ ...a, id: 'a' }, { ...b, id: 'b' }, { ...c, id: 'c' }, { ...resting, id: 'r' }, { ...gone, id: 'g' }];
  assert.deepEqual(matchingSystems(items, ['memory', 'time']).map((s) => s.id), ['b', 'a']);
  assert.deepEqual(activeSystems(items).map((s) => s.id), ['c', 'b', 'a']);
  assert.deepEqual(restingSystems(items).map((s) => s.id), ['r']);
  assert.equal(isSystem(gone), false);
  assert.equal(wakeSystem(resting, at(2026, 12, 7)).status, 'active');
});

test('finishSetback new system with check back writes system, setback, task linked both ways', () => {
  const now = at(2026, 12, 7, 9);
  const draft = filled({ story: 'I always lose them', facts: 'keys not on the hook', obstacles: ['memory'] });
  const out = finishSetback(draft, { items: [], now, choice: { kind: 'new', text: 'keys in the bowl' }, checkBack: true, taskId: 'chk' });
  assert.deepEqual(out.map((i) => i.kind), ['system', 'setback', 'task']);
  const [s, setback, task] = out;
  assert.deepEqual(s.obstacles, ['memory']);
  assert.equal(setback.systemId, s.id);
  assert.equal(task.id, 'chk');
  assert.equal(task.checkSystemId, s.id);
  assert.equal(s.checkTaskId, 'chk');
  assert.equal(task.text, 'Check: keys in the bowl');
  assert.equal(task.timeframe, 'week');
});

test('finishSetback adjust writes v2 and links the setback; keeps an open check task and adds none', () => {
  const now = at(2026, 12, 7, 9);
  const open = { ...newCheckTask(sys('keys in the bowl', ['memory'], at(2026, 12, 1)), at(2026, 12, 1), 'chk1') };
  const s = { ...sys('keys in the bowl', ['memory'], at(2026, 12, 1)), checkTaskId: 'chk1' };
  open.checkSystemId = s.id;
  const draft = filled({ facts: 'left them in the car', obstacles: ['memory'] });
  const out = finishSetback(draft, { items: [s, open], now, choice: { kind: 'adjust', systemId: s.id, text: 'bowl in the car too', learned: 'the car is a second door' }, checkBack: true, taskId: 'chk2' });
  assert.deepEqual(out.map((i) => i.kind), ['system', 'setback']);
  assert.equal(out[0].id, s.id);
  assert.equal(currentVersion(out[0]).n, 2);
  assert.equal(out[0].checkTaskId, 'chk1');
  assert.equal(out[1].systemId, s.id);
});

test('finishSetback: all blank writes nothing; check back without system text writes no task; content with choice none writes only the setback (systemId null)', () => {
  const now = at(2026, 12, 7, 9);
  const blank = newSetback(now, { rand });
  assert.deepEqual(finishSetback(blank, { items: [], now, choice: { kind: 'none' }, checkBack: true, taskId: 't' }), []);
  assert.deepEqual(finishSetback(blank, { items: [], now, choice: { kind: 'new', text: '  ' }, checkBack: true, taskId: 't' }), []);
  const draft = filled({ facts: 'missed the call' });
  const none = finishSetback(draft, { items: [], now, choice: { kind: 'new', text: ' ' }, checkBack: true, taskId: 't' });
  assert.deepEqual(none.map((i) => i.kind), ['setback']);
  assert.equal(none[0].systemId, null);
  assert.deepEqual(finishSetback(draft, { items: [], now, choice: { kind: 'none' }, taskId: 't' }).map((i) => i.kind), ['setback']);
});

test('finishSetback with only a new system still saves it', () => {
  const now = at(2026, 12, 7, 9);
  const out = finishSetback(newSetback(now, { rand }), { items: [], now, choice: { kind: 'new', text: 'timer' }, taskId: 't' });
  assert.deepEqual(out.map((i) => i.kind), ['system', 'setback']);
});

test('checkDone marks working once and only for check tasks going to done', () => {
  const s = sys('keys in the bowl', ['memory'], at(2026, 12, 1));
  const task = { ...newCheckTask(s, at(2026, 12, 1), 'chk'), checkSystemId: s.id };
  const linked = { ...s, checkTaskId: 'chk' };
  const doneTask = completeTask(task, at(2026, 12, 8));
  const out = checkDone(doneTask, task, [linked, task], at(2026, 12, 8));
  assert.equal(out.id, s.id);
  assert.equal(out.workingSince, at(2026, 12, 8).toISOString());
  assert.equal(out.checkTaskId, null);
  assert.equal(checkDone(doneTask, doneTask, [linked], at(2026, 12, 9)), null);
  const plain = { ...task, checkSystemId: undefined };
  assert.equal(checkDone(completeTask(plain, at(2026, 12, 8)), plain, [linked], at(2026, 12, 8)), null);
  assert.equal(checkDone(dropTask(task, at(2026, 12, 8)), task, [linked], at(2026, 12, 8)), null);
});

test('systemChange rest and bin drop the open check task; a done check task is left alone', () => {
  const s = sys('keys in the bowl', ['memory'], at(2026, 12, 1));
  const task = { ...newCheckTask(s, at(2026, 12, 1), 'chk'), checkSystemId: s.id };
  const linked = { ...s, checkTaskId: 'chk' };
  const rested = systemChange(linked, 'rest', [linked, task], at(2026, 12, 7));
  assert.deepEqual(rested.map((i) => [i.kind, i.status ?? i.state]), [['system', 'resting'], ['task', 'dropped']]);
  const binned = systemChange(linked, 'bin', [linked, task], at(2026, 12, 7));
  assert.equal(isSystem(binned[0]), false);
  assert.equal(binned[1].state, 'dropped');
  const done = completeTask(task, at(2026, 12, 6));
  assert.deepEqual(systemChange(linked, 'rest', [linked, done], at(2026, 12, 7)).map((i) => i.kind), ['system']);
});

test('setbacksFor lists live setbacks for a system, newest first', () => {
  const a = { ...filled({ facts: 'a' }, at(2026, 12, 1)), id: 'a', systemId: 's' };
  const b = { ...filled({ facts: 'b' }, at(2026, 12, 3)), id: 'b', systemId: 's' };
  const gone = { ...binSetback(b, at(2026, 12, 4)), id: 'c' };
  const other = { ...a, id: 'd', systemId: 'x' };
  assert.deepEqual(setbacksFor([a, b, gone, other], 's').map((s) => s.id), ['b', 'a']);
});

import { reopenTask } from '../js/tasks.js';
import { openCheckTasks } from '../js/stop.js';

test('a check task reopened after Done is still found and dropped by rest and bin', () => {
  const s = sys('keys in the bowl', ['memory'], at(2026, 12, 1));
  const task = { ...newCheckTask(s, at(2026, 12, 1), 'chk'), checkSystemId: s.id };
  const linked = { ...s, checkTaskId: 'chk' };
  const doneTask = completeTask(task, at(2026, 12, 8));
  const afterDone = checkDone(doneTask, task, [linked, task], at(2026, 12, 8));
  assert.equal(afterDone.checkTaskId, null);
  const reopened = reopenTask(doneTask, at(2026, 12, 9));
  assert.deepEqual(openCheckTasks([afterDone, reopened], afterDone.id).map((t) => t.id), ['chk']);
  const rested = systemChange(afterDone, 'rest', [afterDone, reopened], at(2026, 12, 10));
  assert.deepEqual(rested.map((i) => i.state ?? i.status), ['resting', 'dropped']);
  const second = { ...newCheckTask(s, at(2026, 12, 2), 'chk2'), checkSystemId: s.id };
  assert.equal(systemChange(afterDone, 'bin', [afterDone, reopened, second], at(2026, 12, 10)).filter((i) => i.state === 'dropped').length, 2);
});

test('finishSetback adds no check task while an unlinked open one exists', () => {
  const s = sys('keys in the bowl', ['memory'], at(2026, 12, 1));
  const stray = { ...newCheckTask(s, at(2026, 12, 1), 'stray'), checkSystemId: s.id };
  const out = finishSetback(filled({ facts: 'again', obstacles: ['memory'] }), { items: [s, stray], now: at(2026, 12, 7), choice: { kind: 'adjust', systemId: s.id, text: 'v2', learned: '' }, checkBack: true, taskId: 'new' });
  assert.deepEqual(out.map((i) => i.kind), ['system', 'setback']);
});
