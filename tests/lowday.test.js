import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KEY, readLowDay, writeLowDay } from '../js/lowday.js';

const fakeStorage = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};

test("reads only today's answer", () => {
  const s = fakeStorage();
  assert.equal(readLowDay(s, '2026-12-07'), null);
  writeLowDay(s, '2026-12-07', true);
  assert.equal(readLowDay(s, '2026-12-07'), true);
  assert.equal(readLowDay(s, '2026-12-08'), null);
  writeLowDay(s, '2026-12-07', false);
  assert.equal(readLowDay(s, '2026-12-07'), false);
});

test('storage that throws falls back to memory', () => {
  const bad = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } };
  writeLowDay(bad, '2026-12-09', true);
  assert.equal(readLowDay(bad, '2026-12-09'), true);
  assert.equal(readLowDay(bad, '2026-12-10'), null);
});

test('garbage in storage reads as no answer', () => {
  assert.equal(readLowDay(fakeStorage({ [KEY]: '{not json' }), '2026-12-07'), null);
  assert.equal(readLowDay(fakeStorage({ [KEY]: '{"day":"2026-12-07","low":"yes"}' }), '2026-12-07'), null);
});

test('storage that reads but cannot write still keeps the answer', () => {
  const m = new Map([[KEY, JSON.stringify({ day: '2026-12-10', low: false })]]);
  const full = { getItem: (k) => m.get(k) ?? null, setItem() { throw new Error('quota'); } };
  writeLowDay(full, '2026-12-11', true);
  assert.equal(readLowDay(full, '2026-12-11'), true);
});
