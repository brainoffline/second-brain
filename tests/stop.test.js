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
