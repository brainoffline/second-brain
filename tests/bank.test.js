process.env.TZ = 'Europe/London';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bankDay, isEvening, newBank, editBank, binBank, isBank, isEmptyBank, bankFor, hasBank, winsForBank, pickReread,
} from '../js/bank.js';
import { newTask, completeTask } from '../js/tasks.js';

const at = (y, mo, d, h = 10, mi = 0) => new Date(y, mo - 1, d, h, mi);
const done = (id, when) => completeTask(newTask({ text: id, timeframe: 'today' }, at(2026, 12, 1), id), when);
let n = 0;
const rand = () => ((n++ * 7) % 36) / 36;
const entry = (day, patch = {}, when = at(2026, 12, 6, 20)) => editBank(newBank(when, { day, rand }), patch, when);

test('bankDay: 01:00 is yesterday, 04:00 is today', () => {
  assert.equal(bankDay(at(2026, 12, 7, 1)), '2026-12-06');
  assert.equal(bankDay(at(2026, 12, 7, 3, 59)), '2026-12-06');
  assert.equal(bankDay(at(2026, 12, 7, 4)), '2026-12-07');
});

test('DST: bankDay at 01:30 on 2026-03-29 is 2026-03-28', () => {
  assert.equal(bankDay(new Date(2026, 2, 29, 1, 30)), '2026-03-28');
});

test('isEvening: 17:59 no, 18:00 yes, 03:59 yes, 04:00 no', () => {
  assert.equal(isEvening(at(2026, 12, 7, 17, 59)), false);
  assert.equal(isEvening(at(2026, 12, 7, 18)), true);
  assert.equal(isEvening(at(2026, 12, 7, 3, 59)), true);
  assert.equal(isEvening(at(2026, 12, 7, 4)), false);
});

test('newBank at 01:00 is for last night and not timeless', () => {
  const now = at(2026, 12, 7, 1);
  const e = newBank(now, { rand });
  assert.equal(e.kind, 'bank');
  assert.equal(e.day, '2026-12-06');
  assert.equal(e.timeless, undefined);
  assert.equal(e.at, now.toISOString());
  assert.match(e.id, /^bank-\d{8}T\d{9}Z-[0-9a-z]{4}$/);
  assert.deepEqual([e.effort, e.success, e.progress], ['', [], '']);
});

test('newBank for an earlier day is timeless at noon', () => {
  const e = newBank(at(2026, 12, 7, 20), { day: '2026-12-01', rand });
  assert.equal(e.day, '2026-12-01');
  assert.equal(e.timeless, true);
  assert.equal(e.at, new Date(2026, 11, 1, 12).toISOString());
});

test('editBank trims, drops blank success lines, bumps updatedAt, does not mutate', () => {
  const e = newBank(at(2026, 12, 6, 20), { rand });
  const later = at(2026, 12, 6, 21);
  const next = editBank(e, { effort: '  rang them  ', success: [{ text: ' a ', fromId: 't' }, { text: '   ' }], progress: '\n' }, later);
  assert.equal(next.effort, 'rang them');
  assert.deepEqual(next.success, [{ text: 'a', fromId: 't' }]);
  assert.equal(next.progress, '');
  assert.equal(next.updatedAt, later.toISOString());
  assert.equal(e.effort, '');
  assert.deepEqual(e.success, []);
});

test('isEmptyBank: blank is empty; one success line is not', () => {
  assert.equal(isEmptyBank(newBank(at(2026, 12, 6, 20), { rand })), true);
  assert.equal(isEmptyBank(entry('2026-12-06', { success: [{ text: 'chips' }] })), false);
});

test('winsForBank includes a task done at 00:30 the next morning, not one at 04:10', () => {
  const items = [done('late', at(2026, 12, 7, 0, 30)), done('morning', at(2026, 12, 7, 4, 10)), done('eve', at(2026, 12, 6, 19))];
  assert.deepEqual(winsForBank(items, '2026-12-06'), [{ text: 'late', fromId: 'late' }, { text: 'eve', fromId: 'eve' }]);
});

test('winsForBank leaves out wins banked in another entry that day, keeps them for that entry', () => {
  const t = done('t', at(2026, 12, 6, 9));
  const a = entry('2026-12-06', { success: [{ text: 't', fromId: 't' }] });
  assert.deepEqual(winsForBank([t, a], '2026-12-06'), []);
  assert.deepEqual(winsForBank([t, a], '2026-12-06', { exceptId: a.id }), [{ text: 't', fromId: 't' }]);
});

test('winsForBank ignores binned entries', () => {
  const t = done('t', at(2026, 12, 6, 9));
  const a = binBank(entry('2026-12-06', { success: [{ text: 't', fromId: 't' }] }), at(2026, 12, 6, 22));
  assert.equal(isBank(a), false);
  assert.deepEqual(winsForBank([t, a], '2026-12-06'), [{ text: 't', fromId: 't' }]);
});

test('winsForBank uses titleOf for the text', () => {
  const t = done('t', at(2026, 12, 6, 9));
  assert.deepEqual(winsForBank([t], '2026-12-06', { titleOf: (i) => `T:${i.id}` }), [{ text: 'T:t', fromId: 't' }]);
});

test('bankFor and hasBank skip binned and empty entries', () => {
  const blank = newBank(at(2026, 12, 6, 19), { rand });
  const b = entry('2026-12-06', { effort: 'b' }, at(2026, 12, 6, 21));
  const a = entry('2026-12-06', { effort: 'a' }, at(2026, 12, 6, 20));
  const gone = binBank(entry('2026-12-06', { effort: 'x' }), at(2026, 12, 6, 22));
  assert.deepEqual(bankFor([blank, b, a, gone], '2026-12-06').map((e) => e.effort), ['a', 'b']);
  assert.equal(hasBank([blank, gone]), false);
  assert.equal(hasBank([blank, a]), true);
});

const seq = (values) => { let i = 0; return () => values[i++ % values.length]; };

test('pickReread: first is most recent; never repeats; respects shown; fewer than 3 gives all', () => {
  const es = [1, 2, 3, 4, 5].map((d) => entry(`2026-12-0${d}`, { progress: `p${d}` }, at(2026, 12, d, 20)));
  const first = pickReread(es, { rng: seq([0, 0]) });
  assert.equal(first.length, 3);
  assert.equal(first[0].progress, 'p5');
  assert.equal(new Set(first.map((e) => e.id)).size, 3);
  const next = pickReread(es, { shown: first.map((e) => e.id), rng: seq([0]) });
  assert.equal(next.length, 2);
  assert.ok(next.every((e) => !first.includes(e)));
  assert.equal(pickReread(es.slice(0, 2)).length, 2);
  assert.deepEqual(pickReread([]), []);
});

test('pickReread favours entries with effort', () => {
  const plain = Array.from({ length: 9 }, (_, i) => entry('2026-12-01', { progress: `p${i}` }, at(2026, 12, 1, 8 + i)));
  const effort = entry('2026-11-30', { effort: 'pushed through' }, at(2026, 11, 30, 20));
  const recent = entry('2026-12-06', { progress: 'newest' }, at(2026, 12, 6, 20));
  const all = [...plain, effort, recent];
  // Pool after the newest: 9 plain (weight 1) then effort (weight 3); total 12. 0.8 × 12 = 9.6 lands on effort.
  assert.equal(pickReread(all, { rng: seq([0.8, 0]) })[1], effort);
  let s = 42;
  const lcg = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  let hits = 0;
  for (let i = 0; i < 1000; i++) if (pickReread(all, { rng: lcg })[1] === effort) hits++;
  assert.ok(hits > 250, `effort entry was second ${hits} times in 1000`);
});

test('a win done at 00:30 belongs to last night only, never to that day too', () => {
  const t = done('late', at(2026, 12, 7, 0, 30));
  assert.deepEqual(winsForBank([t], '2026-12-06').map((w) => w.fromId), ['late']);
  assert.deepEqual(winsForBank([t], '2026-12-07'), []);
  const evening = done('eve', at(2026, 12, 7, 19));
  assert.deepEqual(winsForBank([t, evening], '2026-12-07').map((w) => w.fromId), ['eve']);
});
