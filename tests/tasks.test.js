process.env.TZ = 'Europe/London';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  TIMEFRAMES, TIMEFRAME_LABEL, guessUrgent, newTask, timeframeFromReminder, runsOutAt, isExpired,
  setTimeframe, setUrgent, setImportant, editTask, completeTask, dropTask, openTasks, todayTasks,
  tasksByTimeframe, expiredTasks, answerStillWant, pickOne, taskSourceIdea,
} from '../js/tasks.js';
import { newIdea, binIdea } from '../js/ideas.js';
import { waitOnExternal } from '../js/waiting.js';

const at = (y, mo, d, h = 10, mi = 0) => new Date(y, mo - 1, d, h, mi);
const mk = (timeframe, now, extra = {}, id = 't') => newTask({ text: id, timeframe, ...extra }, now, id);

test('constants and urgency guess', () => {
  assert.deepEqual(TIMEFRAMES, ['today', 'week', 'month', 'someday']);
  assert.equal(TIMEFRAME_LABEL.week, 'This week');
  assert.equal(guessUrgent('today'), true);
  assert.equal(guessUrgent('week'), true);
  assert.equal(guessUrgent('month'), false);
  assert.equal(guessUrgent('someday'), false);
});

test('a task needs a timeframe', () => {
  const now = at(2026, 1, 5);
  assert.throws(() => newTask({ text: 'x' }, now, 'a'));
  assert.throws(() => newTask({ text: 'x', timeframe: 'soon' }, now, 'a'));
  const t = mk('today', now);
  assert.equal(t.kind, 'task');
  assert.equal(t.state, 'open');
  assert.equal(t.timeframeSetAt, now.toISOString());
  assert.equal(t.urgentIsGuess, true);
  assert.equal(t.waitingOn, null);
  assert.equal(t.doneAt, null);
});

test('today runs out at the next local midnight', () => {
  const t = mk('today', at(2026, 1, 5, 23, 59));
  assert.equal(runsOutAt(t).getTime(), at(2026, 1, 6, 0, 0).getTime());
  assert.equal(isExpired(t, at(2026, 1, 5, 23, 59)), false);
  assert.equal(isExpired(t, at(2026, 1, 6, 0, 0)), true);
});

test('today runs out at the next local midnight across a daylight-saving change', () => {
  assert.equal(process.env.TZ, 'Europe/London');
  const t = mk('today', at(2026, 3, 28, 22, 0));
  assert.equal(runsOutAt(t).getTime(), at(2026, 3, 29, 0, 0).getTime());
  const u = mk('today', at(2026, 3, 29, 12, 0));
  assert.equal(runsOutAt(u).getTime(), at(2026, 3, 30, 0, 0).getTime());
});

test('week and month are rolling 7 and 30 days', () => {
  const sat = at(2026, 1, 3, 10, 0);
  assert.equal(sat.getDay(), 6);
  assert.equal(runsOutAt(mk('week', sat)).getTime(), at(2026, 1, 10, 10, 0).getTime());
  assert.equal(runsOutAt(mk('month', sat)).getTime(), at(2026, 2, 2, 10, 0).getTime());
  assert.equal(isExpired(mk('week', sat), at(2026, 1, 9, 10, 0)), false);
});

test('someday never runs out', () => {
  const t = mk('someday', at(2026, 1, 5));
  assert.equal(runsOutAt(t), null);
  assert.equal(isExpired(t, at(2036, 1, 5)), false);
});

test('waiting or closed tasks are never expired', () => {
  const now = at(2026, 1, 5);
  const t = mk('today', now);
  const later = at(2026, 1, 9);
  assert.equal(isExpired(waitOnExternal(t, 'x', now), later), false);
  assert.equal(isExpired(completeTask(t, now), later), false);
});

test('urgency is guessed until set by hand', () => {
  const now = at(2026, 1, 5);
  let t = mk('today', now);
  assert.equal(t.urgent, true);
  t = setTimeframe(t, 'someday', now);
  assert.equal(t.urgent, false);
  t = setUrgent(t, true, now);
  assert.equal(t.urgentIsGuess, false);
  t = setTimeframe(t, 'month', now);
  assert.equal(t.urgent, true);
});

test('setTimeframe resets timeframeSetAt and does not mutate', () => {
  const t = mk('today', at(2026, 1, 5));
  const now = at(2026, 1, 8);
  const u = setTimeframe(t, 'week', now);
  assert.equal(u.timeframe, 'week');
  assert.equal(u.timeframeSetAt, now.toISOString());
  assert.equal(u.updatedAt, now.toISOString());
  assert.equal(t.timeframe, 'today');
  assert.equal(setImportant(t, true, now).important, true);
});

test('timeframe from a reminder', () => {
  const now = at(2026, 1, 5, 9);
  const iso = (d) => new Date(d.getTime()).toISOString();
  const plus = (n) => new Date(now.getTime() + n * 86400000);
  assert.equal(timeframeFromReminder(iso(at(2026, 1, 5, 20)), now), 'today');
  assert.equal(timeframeFromReminder(iso(plus(3)), now), 'week');
  assert.equal(timeframeFromReminder(iso(plus(20)), now), 'month');
  assert.equal(timeframeFromReminder(iso(plus(60)), now), 'someday');
});

test('editTask owns its fields, complete and drop', () => {
  const now = at(2026, 1, 5);
  const t = mk('today', now);
  const e = editTask(t, { text: 'new', firstStep: 'go', contexts: ['home'], timeframe: 'month', state: 'done' }, at(2026, 1, 6));
  assert.equal(e.text, 'new');
  assert.equal(e.firstStep, 'go');
  assert.deepEqual(e.contexts, ['home']);
  assert.equal(e.timeframe, 'today');
  assert.equal(e.state, 'open');
  const d = completeTask(t, at(2026, 1, 6));
  assert.equal(d.state, 'done');
  assert.equal(d.doneAt, at(2026, 1, 6).toISOString());
  assert.equal(dropTask(t, now).state, 'dropped');
});

test('today list: today timeframe or reminder due today, not waiting, filtered by context', () => {
  const now = at(2026, 1, 5, 9);
  const a = mk('today', now, { contexts: ['home'] }, 'a');
  const b = mk('week', now, { remindAt: at(2026, 1, 5, 18).toISOString() }, 'b');
  const c = mk('week', now, {}, 'c');
  const d = waitOnExternal(mk('today', now, {}, 'd'), 'x', now);
  const e = completeTask(mk('today', now, {}, 'e'), now);
  const items = [a, b, c, d, e];
  assert.deepEqual(todayTasks(items, now).map((t) => t.id).sort(), ['a', 'b']);
  assert.deepEqual(todayTasks(items, now, { context: 'home' }).map((t) => t.id), ['a']);
  assert.deepEqual(openTasks(items).map((t) => t.id), ['a', 'b', 'c', 'd']);
});

test('tasksByTimeframe groups, excludes waiting, filters context and project', () => {
  const now = at(2026, 1, 5);
  const a = mk('today', now, { projectId: 'p' }, 'a');
  const b = mk('week', now, { contexts: ['home'] }, 'b');
  const c = mk('someday', now, {}, 'c');
  const d = waitOnExternal(mk('month', now, {}, 'd'), 'x', now);
  const items = [a, b, c, d];
  const g = tasksByTimeframe(items, now);
  assert.deepEqual(Object.keys(g), TIMEFRAMES);
  assert.deepEqual(g.today.map((t) => t.id), ['a']);
  assert.deepEqual(g.month, []);
  assert.deepEqual(tasksByTimeframe(items, now, { context: 'home' }).week.map((t) => t.id), ['b']);
  assert.deepEqual(tasksByTimeframe(items, now, { projectId: 'p' }).today.map((t) => t.id), ['a']);
  assert.deepEqual(tasksByTimeframe(items, now, { projectId: 'p' }).week, []);
});

test('pick one only picks from today', () => {
  const now = at(2026, 1, 5);
  const a = mk('today', now, {}, 'a');
  const b = mk('week', now, {}, 'b');
  assert.equal(pickOne([a, b], now, () => 0.99).id, 'a');
  assert.equal(pickOne([b], now), null);
  const many = [mk('today', now, {}, 'x'), mk('today', now, {}, 'y')];
  assert.equal(pickOne(many, now, () => 0.6).id, 'y');
});

test('expired tasks: ran out or reminder passed, not waiting, until answered', () => {
  const t0 = at(2026, 1, 5);
  const now = at(2026, 1, 7);
  const a = mk('today', t0, {}, 'a');
  const b = mk('month', t0, { remindAt: at(2026, 1, 6).toISOString() }, 'b');
  const c = mk('month', t0, { remindAt: at(2026, 1, 8).toISOString() }, 'c');
  const d = waitOnExternal(mk('today', t0, {}, 'd'), 'x', t0);
  const e = mk('someday', t0, {}, 'e');
  assert.deepEqual(expiredTasks([a, b, c, d, e], now).map((t) => t.id), ['a', 'b']);
});

test('answering still-want-this', () => {
  const t0 = at(2026, 1, 5);
  const now = at(2026, 1, 7);
  const t = mk('today', t0, { remindAt: at(2026, 1, 6).toISOString() });
  const w = answerStillWant(t, 'week', now);
  assert.equal(w.timeframe, 'week');
  assert.equal(w.timeframeSetAt, now.toISOString());
  assert.equal(w.remindAt, null);
  assert.equal(expiredTasks([w], now).length, 0);
  const done = answerStillWant(t, 'done', now);
  assert.equal(done.state, 'done');
  assert.equal(done.remindAt, null);
  const future = mk('today', t0, { remindAt: at(2026, 1, 9).toISOString() });
  assert.equal(answerStillWant(future, 'someday', now).remindAt, future.remindAt);
  assert.equal(answerStillWant(t, 'someday', now).timeframe, 'someday');
});

test('a task survives its idea being binned', () => {
  const now = at(2026, 1, 5);
  const idea = newIdea({ text: 'x' }, now, 'i1');
  const t = mk('today', now, { sourceIdeaId: 'i1' });
  const binned = binIdea(idea, now);
  assert.deepEqual(taskSourceIdea(t, [binned, t]), { idea: binned, removed: true });
  assert.deepEqual(taskSourceIdea(t, [idea, t]), { idea, removed: false });
  assert.deepEqual(taskSourceIdea(t, [t]), { idea: null, removed: true });
  assert.equal(taskSourceIdea(mk('today', now), []), null);
  assert.equal(todayTasks([binned, t], now).length, 1);
});

test('waiting tasks leave today and the doable lists', () => {
  const now = at(2026, 1, 5);
  const t = mk('today', now);
  const w = waitOnExternal(t, 'reply', now);
  assert.equal(todayTasks([w], now).length, 0);
  assert.equal(tasksByTimeframe([w], now).today.length, 0);
  assert.equal(expiredTasks([w], at(2026, 1, 20)).length, 0);
  assert.equal(pickOne([w], now), null);
});

test('pick one avoids the task already showing when there is another', () => {
  const now = at(2026, 1, 5);
  const x = mk('today', now, {}, 'x');
  const y = mk('today', now, {}, 'y');
  for (const r of [0, 0.5, 0.99]) assert.equal(pickOne([x, y], now, () => r, 'x').id, 'y');
  assert.equal(pickOne([x], now, () => 0, 'x').id, 'x', 'the only task can still be picked');
});

test('pickOne on a low day picks among 🌱 tasks', () => {
  const now = at(2026, 12, 8);
  const a = mk('today', now, {}, 'a');
  const g = mk('today', now, { lowDay: true }, 'g');
  for (const r of [0, 0.5, 0.99]) assert.equal(pickOne([a, g], now, () => r, null, { lowDay: true }).id, 'g');
  assert.equal(pickOne([a, g], now, () => 0, null).id, 'a', 'not a low day: unchanged');
});

test('low day: the showing 🌱 task is skipped for another', () => {
  const now = at(2026, 12, 8);
  const a = mk('today', now, {}, 'a');
  const g = mk('today', now, { lowDay: true }, 'g');
  assert.equal(pickOne([a, g], now, () => 0, 'g', { lowDay: true }).id, 'a');
});

test('low day with no 🌱 tasks picks from all', () => {
  const now = at(2026, 12, 8);
  assert.equal(pickOne([mk('today', now, {}, 'a')], now, () => 0, null, { lowDay: true }).id, 'a');
});

test('lowDay is editable and only stored when set', () => {
  const now = at(2026, 12, 8);
  const t = mk('today', now);
  assert.equal('lowDay' in t, false);
  assert.equal(editTask(t, { lowDay: true }, now).lowDay, true);
  assert.equal(mk('week', now, { lowDay: true }, 'u').lowDay, true);
});
