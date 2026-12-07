process.env.TZ = 'Europe/London';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_STRENGTHS, strengthList, visibleStrengths, cleanStrengths, addStrength, renameStrength, setHidden,
  useDay, strengthRanks, topTwo, defaultWindow, evidence, readStrengths,
} from '../js/strengths.js';
import { newWin, editWin, binWin } from '../js/menu.js';
import { newBank, editBank, binBank } from '../js/bank.js';

const at = (y, mo, d, h = 10) => new Date(y, mo - 1, d, h);
const now = at(2026, 12, 7);
const rand = () => 0.5;
let n = 0;
const win = (fields, strengths = [], made = now) => ({ ...editWin(newWin(fields, made, { rand }), { strengths }, made), id: `w${n++}` });
const entry = (day, strengths = [], effort = 'kept going') => ({
  ...editBank(newBank(now, { day, rand }), { effort, strengths }, now), id: `b${n++}`,
});
const L = DEFAULT_STRENGTHS;

test('default list and settings override', () => {
  assert.equal(strengthList(undefined).length, 12);
  assert.deepEqual(strengthList({}).map((s) => s.name), ['Persistence', 'Curiosity', 'Creativity', 'Problem-solving', 'Kindness', 'Courage', 'Humour', 'Calm in a crisis', 'Hyperfocus', 'Big-picture thinking', 'Honesty', 'Energy']);
  assert.equal(strengthList({}).find((s) => s.name === 'Calm in a crisis').id, 'calm-in-a-crisis');
  assert.deepEqual(strengthList({ strengths: [{ id: 'x', name: 'X' }] }), [{ id: 'x', name: 'X' }]);
});

test('addStrength slugs and avoids clashes; hide keeps it in the list', () => {
  const l = addStrength(addStrength(L, 'Persistence'), '  ');
  assert.equal(l.at(-1).id, 'persistence-2');
  assert.equal(l.length, 13);
  const h = setHidden(l, 'humour', true);
  assert.equal(h.length, 13);
  assert.ok(!visibleStrengths(h).some((s) => s.id === 'humour'));
  assert.ok(visibleStrengths(setHidden(h, 'humour', false)).some((s) => s.id === 'humour'));
  assert.equal(renameStrength(h, 'humour', 'Wit').find((s) => s.id === 'humour').name, 'Wit');
  assert.equal(L.length, 12);
});

test('cleanStrengths dedupes into list order, keeps unknown ids last', () => {
  assert.deepEqual(cleanStrengths(['courage', 'persistence', 'zz', 'courage'], L), ['persistence', 'courage', 'zz']);
  assert.deepEqual(cleanStrengths(undefined, L), []);
});

test('editWin and editBank set strengths', () => {
  assert.deepEqual(editWin(newWin({ text: 'x' }, now), { strengths: ['a', 'a', 'b'] }, now).strengths, ['a', 'b']);
  assert.deepEqual(editBank(newBank(now), { strengths: ['a'] }, now).strengths, ['a']);
  assert.equal(editWin(newWin({ text: 'x' }, now), { text: 'y' }, now).strengths, undefined);
});

test('useDay: bank day, full-day when, else createdAt', () => {
  assert.equal(useDay(entry('2026-11-30')), '2026-11-30');
  assert.equal(useDay(win({ text: 'a', when: '2026-11-02' })), '2026-11-02');
  assert.equal(useDay(win({ text: 'b', when: '2019' }, [], at(2026, 12, 1))), '2026-12-01');
  assert.equal(useDay(win({ text: 'c', when: null }, [], at(2026, 10, 3))), '2026-10-03');
});

test('Lately is the last 3 months by useDay; All along is everything', () => {
  const recent = win({ text: 'old win, written down lately', when: '2019' }, ['courage'], at(2026, 12, 1));
  const older = win({ text: 'summer', when: '2026-08-01' }, ['humour']);
  const edge = entry('2026-09-07', ['kindness']);
  const names = (w) => strengthRanks([recent, older, edge], L, now, w).map((r) => r.strength.name);
  assert.deepEqual(names('lately'), ['Courage', 'Kindness']);
  assert.deepEqual(names('all'), ['Courage', 'Humour', 'Kindness']);
});

test('ranks order by use then name, tiers by rank', () => {
  const items = [
    ...[1, 2, 3].map(() => win({ text: 'p' }, ['persistence'])),
    ...[1, 2].map(() => entry('2026-12-01', ['problem-solving'])),
    win({ text: 'h' }, ['humour', 'curiosity', 'courage', 'kindness', 'honesty']),
  ];
  const r = strengthRanks(items, L, now, 'all');
  assert.deepEqual(r.map((x) => x.strength.name), ['Persistence', 'Problem-solving', 'Courage', 'Curiosity', 'Honesty', 'Humour', 'Kindness']);
  assert.deepEqual(r.map((x) => x.tier), [1, 2, 2, 2, 2, 2, 2]);
  assert.deepEqual(topTwo(r), ['Persistence', 'Problem-solving']);
});

test('ties share the higher tier', () => {
  const items = [
    win({ text: 'a' }, ['courage', 'humour', 'kindness']),
    win({ text: 'b' }, ['courage', 'humour', 'kindness', 'honesty']),
  ];
  const r = strengthRanks(items, L, now, 'all');
  assert.deepEqual(r.map((x) => x.strength.name), ['Courage', 'Humour', 'Kindness', 'Honesty']);
  assert.deepEqual(r.map((x) => x.tier), [1, 1, 1, 3]);
  assert.deepEqual(topTwo(r), ['Courage', 'Humour']);
  assert.deepEqual(topTwo(strengthRanks([win({ text: 'c' }, ['energy'])], L, now, 'all')), ['Energy']);
  assert.deepEqual(topTwo([]), []);
});

test('unknown ids are left out; hidden strengths still count', () => {
  assert.deepEqual(strengthRanks([win({ text: 'z' }, ['zz'])], L, now, 'all'), []);
  const hidden = setHidden(L, 'humour', true);
  assert.deepEqual(strengthRanks([win({ text: 'h' }, ['humour'])], hidden, now, 'all').map((r) => r.strength.id), ['humour']);
});

test('binned items are not evidence', () => {
  const gone = binWin(win({ text: 'x' }, ['courage']), now);
  const goneBank = binBank(entry('2026-12-01', ['courage']), now);
  const blank = entry('2026-12-01', ['courage'], '');
  assert.deepEqual(strengthRanks([gone, goneBank, blank], L, now, 'all'), []);
  assert.deepEqual(evidence([gone, goneBank, blank], 'courage'), []);
});

test('defaultWindow: lately unless lately is empty', () => {
  const old = win({ text: 'o', when: '2025-01-01' }, ['courage']);
  assert.equal(defaultWindow([old], L, now), 'all');
  assert.equal(defaultWindow([old, entry('2026-12-01', ['humour'])], L, now), 'lately');
  assert.equal(defaultWindow([], L, now), 'all');
});

test('evidence newest first, wins and bank mixed', () => {
  const a = win({ text: 'a', when: '2026-10-01' }, ['courage']);
  const b = entry('2026-12-02', ['courage']);
  const c = win({ text: 'c', when: '2026-11-15' }, ['courage']);
  const d = win({ text: 'd', when: '2026-11-20' }, ['humour']);
  assert.deepEqual(evidence([a, b, c, d], 'courage').map((i) => i.id), [b.id, c.id, a.id]);
});

test('hidden tags survive a save', () => {
  const list = setHidden(L, 'humour', true);
  assert.deepEqual(readStrengths(['humour'], ['humour', 'zz'], list), ['humour', 'zz']);
  assert.deepEqual(readStrengths([], ['humour', 'zz'], list), ['zz']);
  assert.deepEqual(readStrengths(['courage', 'persistence'], [], list), ['persistence', 'courage']);
});
