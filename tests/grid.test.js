process.env.TZ = 'Europe/London';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { QUADRANTS, quadrantOf, placeOnGrid, gridItems, letGoNudges, answerLetGo } from '../js/grid.js';
import { newTask, setUrgent, setImportant, completeTask, dropTask } from '../js/tasks.js';
import { newIdea, keepIdea, binIdea } from '../js/ideas.js';

const at = (y, mo, d, h = 10) => new Date(y, mo - 1, d, h, 0);
const now = at(2026, 1, 5);
const task = (id, timeframe = 'month', extra = {}) => newTask({ text: id, timeframe, ...extra }, now, id);

test('quadrants are defined', () => {
  assert.deepEqual(QUADRANTS.map((q) => q.id), ['do', 'plan', 'quick', 'drop']);
  assert.equal(QUADRANTS[0].emoji, '🔥');
  assert.equal(QUADRANTS[3].label, 'Let it go');
});

test('each quadrant mapping', () => {
  const t = (urgent, important) => setImportant(setUrgent(task('t'), urgent, now), important, now);
  assert.equal(quadrantOf(t(true, true)), 'do');
  assert.equal(quadrantOf(t(false, true)), 'plan');
  assert.equal(quadrantOf(t(true, false)), 'quick');
  assert.equal(quadrantOf(t(false, false)), 'drop');
});

test('a guessed urgency alone does not place a task', () => {
  const t = task('t', 'today');
  assert.equal(t.urgent, true);
  assert.equal(quadrantOf(t), null);
  assert.equal(quadrantOf(setImportant(t, true, now)), 'do');
});

test('an idea needs both axes set', () => {
  const i = newIdea({ text: 'i' }, now, 'i');
  assert.equal(quadrantOf(i), null);
  assert.equal(quadrantOf({ ...i, important: true }), null);
  assert.equal(quadrantOf({ ...i, urgent: false }), null);
  assert.equal(quadrantOf({ ...i, important: true, urgent: false }), 'plan');
});

test('placing a task sets urgency by hand', () => {
  const later = at(2026, 1, 6);
  const t = task('t', 'today');
  const placed = placeOnGrid(t, 'plan', later);
  assert.equal(placed.important, true);
  assert.equal(placed.urgent, false);
  assert.equal(placed.urgentIsGuess, false);
  assert.equal(placed.updatedAt, later.toISOString());
  assert.equal(t.important, null);
  assert.equal(quadrantOf(placed), 'plan');
});

test('placing an idea sets both axes', () => {
  const placed = placeOnGrid(newIdea({ text: 'i' }, now, 'i'), 'quick', now);
  assert.equal(placed.urgent, true);
  assert.equal(placed.important, false);
  assert.equal('urgentIsGuess' in placed, false);
});

test('removing from the grid', () => {
  const t = placeOnGrid(task('t'), 'do', now);
  assert.equal(placeOnGrid(t, null, now).important, null);
  assert.equal(quadrantOf(placeOnGrid(t, null, now)), null);
  const i = placeOnGrid(newIdea({ text: 'i' }, now, 'i'), 'do', now);
  const out = placeOnGrid(i, null, now);
  assert.equal(out.important, null);
  assert.equal(out.urgent, null);
});

test('letGoSince is set on entering drop and cleared on leaving', () => {
  const later = at(2026, 1, 8);
  const dropped = placeOnGrid(task('t'), 'drop', now);
  assert.equal(dropped.letGoSince, now.toISOString());
  assert.equal(placeOnGrid(dropped, 'drop', later).letGoSince, now.toISOString());
  assert.equal(placeOnGrid(dropped, 'plan', later).letGoSince, null);
  assert.equal(placeOnGrid(dropped, null, later).letGoSince, null);
  assert.equal(placeOnGrid(task('p'), 'do', now).letGoSince, null);
});

test('tray holds unplaced items', () => {
  const placed = placeOnGrid(task('a'), 'do', now);
  const unplaced = task('b');
  const idea = newIdea({ text: 'c' }, now, 'c');
  const kept = placeOnGrid(keepIdea(newIdea({ text: 'k' }, now, 'k'), now), 'drop', now);
  const g = gridItems([placed, unplaced, idea, kept], {});
  assert.deepEqual(g.do.map((i) => i.id), ['a']);
  assert.deepEqual(g.drop.map((i) => i.id), ['k']);
  assert.deepEqual(g.tray.map((i) => i.id), ['b', 'c']);
  assert.deepEqual(g.plan, []);
  assert.deepEqual(g.quick, []);
});

test('closed tasks and discarded ideas stay off the grid', () => {
  const items = [
    completeTask(task('done'), now), dropTask(task('dropped'), now),
    binIdea(newIdea({ text: 'x' }, now, 'x'), now), task('open'),
  ];
  const g = gridItems(items, {});
  assert.deepEqual(g.tray.map((i) => i.id), ['open']);
});

test('grid can be filtered by context', () => {
  const a = task('a', 'month', { contexts: ['home'] });
  const b = task('b', 'month', { contexts: ['work'] });
  const c = task('c');
  const g = gridItems([a, b, c], { context: 'home' });
  assert.deepEqual(g.tray.map((i) => i.id), ['a']);
  assert.equal(gridItems([a, b, c], {}).tray.length, 3);
});

test('let-go nudge after 14 days', () => {
  const old = placeOnGrid(task('old'), 'drop', at(2026, 1, 5));
  const fresh = placeOnGrid(task('fresh'), 'drop', at(2026, 1, 15));
  const busy = placeOnGrid(task('busy'), 'do', at(2026, 1, 1));
  assert.deepEqual(letGoNudges([old, fresh, busy], at(2026, 1, 19)).map((i) => i.id), ['old']);
  assert.deepEqual(letGoNudges([old], at(2026, 1, 18, 23)).map((i) => i.id), []);
  assert.deepEqual(letGoNudges([old], at(2026, 1, 12), 7).map((i) => i.id), ['old']);
});

test('answering let-go: drop, or keep and not offered again today', () => {
  const later = at(2026, 1, 19);
  const t = placeOnGrid(task('t'), 'drop', now);
  assert.equal(answerLetGo(t, 'drop', later).state, 'dropped');
  assert.equal(answerLetGo(t, 'drop', later).updatedAt, later.toISOString());
  const i = placeOnGrid(newIdea({ text: 'i' }, now, 'i'), 'drop', now);
  assert.equal(answerLetGo(i, 'drop', later).status, 'discarded');

  const kept = answerLetGo(t, 'keep', later);
  assert.equal(kept.state, 'open');
  assert.equal(kept.updatedAt, later.toISOString());
  assert.equal(kept.letGoSince, t.letGoSince);
  assert.deepEqual(letGoNudges([kept], later), []);
  assert.deepEqual(letGoNudges([kept], at(2026, 1, 20)).map((x) => x.id), ['t']);
  assert.equal(t.letGoOfferedOn, undefined);
});
