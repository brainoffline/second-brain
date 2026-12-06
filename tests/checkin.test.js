// New York: 23:50 local is already the next day in UTC, and DST changes on 8 Mar / 1 Nov 2026.
process.env.TZ = 'America/New_York';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FEELINGS, DEFAULT_DIET, dayKey, checkinId, newCheckin, setMood, setComedown, setNotes, toggleDiet, setDietNote,
  isEmpty, daysBack, patternGrid, newMood, moodId, isEntry, entriesFor, entryTime,
} from '../js/checkin.js';
import { buildIndex, search } from '../js/search.js';
import { migrateItems } from '../js/migrate.js';
import { DEFAULT_CONTEXTS } from '../js/contexts.js';
import { todayTasks, openTasks } from '../js/tasks.js';
import { gridItems } from '../js/grid.js';
import { inboxIdeas, keptIdeas } from '../js/ideas.js';

const now = new Date(2026, 11, 6, 9, 30);
const later = new Date(2026, 11, 6, 21, 0);
const frozen = (o) => structuredClone(o);

test('FEELINGS keep the agreed order and tones', () => {
  assert.deepEqual(FEELINGS.map((f) => f.id), [
    'joy', 'energy', 'confidence', 'connected', 'peaceful', 'open', 'creative',
    'tired', 'sad', 'depressed', 'anxious', 'overwhelmed', 'frustrated',
  ]);
  assert.equal(FEELINGS.filter((f) => f.tone === 'positive').length, 7);
  assert.equal(FEELINGS.filter((f) => f.tone === 'hard').length, 6);
  assert.deepEqual(DEFAULT_DIET.map((d) => d.id), ['healthy', 'takeaway', 'caffeine', 'sugar', 'alcohol', 'water']);
});

test('dayKey uses the local date at 23:50', () => {
  const late = new Date(2026, 11, 6, 23, 50);
  assert.notEqual(late.toISOString().slice(0, 10), '2026-12-06'); // UTC has moved on
  assert.equal(dayKey(late), '2026-12-06');
  assert.equal(dayKey(new Date(2026, 11, 7, 0, 5)), '2026-12-07');
  assert.equal(checkinId('2026-12-06'), 'checkin-2026-12-06');
});

const consecutive = (days) => days.every((d, i) => i === 0 || Date.UTC(...d.split('-').map((n, k) => (k === 1 ? n - 1 : +n)))
  - Date.UTC(...days[i - 1].split('-').map((n, k) => (k === 1 ? n - 1 : +n))) === 86_400_000);

test('daysBack has no gaps or doubles across a DST change', () => {
  for (const today of ['2026-03-15', '2026-11-05']) {
    const days = daysBack(today, 28);
    assert.equal(days.length, 28);
    assert.equal(new Set(days).size, 28);
    assert.equal(days.at(-1), today);
    assert.ok(consecutive(days), `consecutive around ${today}`);
  }
  assert.ok(daysBack('2026-03-15', 28).includes('2026-03-08'));
  assert.ok(daysBack('2026-11-05', 28).includes('2026-11-01'));
  // A Date late on the DST day gives the same answer as the day string.
  assert.deepEqual(daysBack(new Date(2026, 2, 8, 23, 50), 3), ['2026-03-06', '2026-03-07', '2026-03-08']);
});

test('newCheckin starts blank with every feeling null', () => {
  const c = newCheckin('2026-12-06', now);
  assert.equal(c.id, 'checkin-2026-12-06');
  assert.equal(c.kind, 'checkin');
  assert.equal(c.day, '2026-12-06');
  assert.deepEqual(Object.keys(c.moods), FEELINGS.map((f) => f.id));
  assert.ok(Object.values(c.moods).every((v) => v === null));
  assert.equal(c.comedown, null);
  assert.equal(c.comedownAt, null);
  assert.equal(c.notes, '');
  assert.deepEqual(c.diet, []);
  assert.equal(c.dietNote, '');
  assert.equal(c.createdAt, now.toISOString());
  assert.equal(c.updatedAt, now.toISOString());
  assert.ok(isEmpty(c));
});

test('blank is not zero', () => {
  const c = setMood(newCheckin('2026-12-06', now), 'sad', 0, later);
  assert.equal(c.moods.sad, 0);
  assert.equal(c.moods.joy, null);
  assert.equal(isEmpty(c), false, 'a 0 is an answer');
  const back = setMood(c, 'sad', null, later);
  assert.equal(back.moods.sad, null);
  assert.ok(isEmpty(back));
  const grid = patternGrid([c], '2026-12-06', 4);
  const row = (id) => grid.rows.find((r) => r.feeling.id === id).cells.at(-1);
  assert.equal(row('sad'), 0);
  assert.equal(row('joy'), null);
  assert.equal(isEmpty(setComedown(newCheckin('2026-12-06', now), 0, null, later)), false);
});

test('partly filled check-ins: only notes, only one mood', () => {
  const notesOnly = setNotes(newCheckin('2026-12-05', now), 'Slept badly', later);
  assert.equal(isEmpty(notesOnly), false);
  assert.ok(isEmpty(setNotes(notesOnly, '   ', later)));
  const grid = patternGrid([notesOnly], '2026-12-06', 4);
  assert.deepEqual(grid.notes.slice(-2), [true, false]);
  assert.deepEqual(grid.checked.slice(-2), [true, false]);
  assert.ok(grid.rows.every((r) => r.cells.at(-2) === null));
});

test('setters reject bad values', () => {
  const c = newCheckin('2026-12-06', now);
  assert.throws(() => setMood(c, 'joy', 5, now), RangeError);
  assert.throws(() => setMood(c, 'joy', 1.5, now), RangeError);
  assert.throws(() => setMood(c, 'nope', 1, now), RangeError);
  assert.throws(() => setComedown(c, -1, null, now), RangeError);
  assert.throws(() => setComedown(c, 2, '25:00', now), RangeError);
});

test("setters don't mutate and bump updatedAt", () => {
  const c = newCheckin('2026-12-06', now);
  const before = frozen(c);
  const steps = [
    (x) => setMood(x, 'joy', 3, later),
    (x) => setComedown(x, 2, '14:30', later),
    (x) => setNotes(x, 'Headache in the afternoon', later),
    (x) => toggleDiet(x, 'caffeine', later),
    (x) => setDietNote(x, 'Two coffees', later),
  ];
  for (const step of steps) {
    const next = step(c);
    assert.notEqual(next, c);
    assert.equal(next.updatedAt, later.toISOString());
    assert.equal(next.createdAt, c.createdAt);
    assert.deepEqual(c, before, 'input untouched');
  }
  const moods = setMood(c, 'joy', 3, later);
  assert.notEqual(moods.moods, c.moods);
  const on = toggleDiet(c, 'water', later);
  assert.deepEqual(on.diet, ['water']);
  assert.deepEqual(toggleDiet(on, 'water', later).diet, []);
  assert.deepEqual(c.diet, []);
  const cd = setComedown(c, 2, '14:30', later);
  assert.equal(cd.comedown, 2);
  assert.equal(cd.comedownAt, '14:30');
  assert.equal(setComedown(cd, null, null, later).comedownAt, null);
});

// ---------- mood entries ----------

const seq = (...values) => { let i = 0; return () => values[i++ % values.length]; };

test('newMood starts blank, stamped with when and the local day', () => {
  const m = newMood(now, { rand: seq(0.5) });
  assert.match(m.id, /^mood-20261206T143000000Z-[a-z0-9]{4}$/);
  assert.equal(m.kind, 'mood');
  assert.equal(m.at, now.toISOString());
  assert.equal(m.day, '2026-12-06');
  assert.deepEqual(Object.keys(m.moods), FEELINGS.map((f) => f.id));
  assert.ok(isEmpty(m));
  assert.equal(m.createdAt, now.toISOString());
  assert.equal(m.updatedAt, now.toISOString());
  const late = new Date(2026, 11, 6, 23, 50);
  assert.equal(newMood(late).day, '2026-12-06', 'the local day, not the UTC one');
  const back = newMood(now, { day: '2026-12-01' });
  assert.equal(back.day, '2026-12-01');
  assert.equal(back.timeless, true, 'added later: no real time of day');
  assert.equal(entryTime(back), null, 'never shows a made-up time');
  assert.equal(back.createdAt, now.toISOString());
  assert.equal('timeless' in newMood(now), false, 'a mood made now has its time');
});

test('ids unique for same-second captures', () => {
  const ids = new Set(Array.from({ length: 200 }, () => newMood(now).id));
  assert.equal(ids.size, 200, 'two devices (or two taps) in the same second never share an id');
  assert.notEqual(moodId(now, seq(0.1)), moodId(now, seq(0.2)));
  assert.doesNotMatch(newMood(now).id, /[:./]/, 'safe as a file name');
});

test('mood entries per day average, blank stays blank', () => {
  const day = '2026-12-06';
  const e1 = setComedown(setMood(setMood(newMood(new Date(2026, 11, 6, 8)), 'joy', 1, now), 'sad', 0, now), 1, '15:00', now);
  const e2 = setComedown(setMood(newMood(new Date(2026, 11, 6, 13)), 'joy', 2, now), 2, '14:00', now);
  const e3 = toggleDiet(setNotes(setMood(newMood(new Date(2026, 11, 6, 20)), 'joy', 4, now), 'evening walk', now), 'water', now);
  const e4 = toggleDiet(setDietNote(newMood(new Date(2026, 11, 6, 21)), 'pizza', now), 'takeaway', now);
  const blankOne = newMood(new Date(2026, 11, 6, 22)); // never answered: not counted
  const items = [e3, e1, blankOne, e2, e4];
  const g = patternGrid(items, day, 4);
  const cell = (id) => g.rows.find((r) => r.feeling.id === id).cells.at(-1);
  assert.equal(cell('joy'), 2, 'mean of 1, 2, 4 is 2.33, rounded to 2');
  assert.equal(cell('sad'), 0, 'one answer of 0 stays 0');
  assert.equal(cell('anxious'), null, 'nobody answered: blank, not 0');
  assert.equal(g.comedown.at(-1), 1.5, 'comedown is the mean of the answers');
  assert.equal(g.comedownAt.at(-1), '14:00', 'the earliest start time');
  assert.equal(g.notes.at(-1), true);
  assert.deepEqual(g.diet.at(-1), ['water', 'takeaway'], 'diet is the union');
  assert.equal(g.dietNote.at(-1), 'pizza');
  assert.equal(g.counts.at(-1), 4, 'blank entries do not count');
  assert.equal(g.count, 1, 'one day logged');
  assert.equal(g.entries, 4);
  assert.deepEqual(entriesFor(items, day).map((e) => e.id), [e1, e2, e3, e4, blankOne].map((e) => e.id), 'oldest first');
  const half = patternGrid([setMood(newMood(now), 'joy', 1, now), setMood(newMood(later), 'joy', 2, now)], day, 4);
  assert.equal(half.rows[0].cells.at(-1), 2, '1.5 rounds up');
});

test('old checkin counts as one entry', () => {
  const old = setComedown(setNotes(setMood(newCheckin('2026-12-06', now), 'joy', 4, now), 'old style', now), 3, null, now);
  const before = frozen(old);
  const m = setMood(newMood(later), 'joy', 2, later);
  assert.ok(isEntry(old) && isEntry(m));
  assert.ok(!isEntry({ id: 'x', kind: 'idea', day: '2026-12-06' }));
  const g = patternGrid([old, m], '2026-12-06', 4);
  assert.equal(g.rows[0].cells.at(-1), 3, 'mean of 4 and 2');
  assert.equal(g.counts.at(-1), 2);
  assert.equal(g.comedown.at(-1), 3);
  assert.deepEqual(entriesFor([m, old], '2026-12-06').map((e) => e.id), ['checkin-2026-12-06', m.id], 'the old check-in has no time, so it comes first');
  assert.equal(entryTime(old), null);
  assert.equal(entryTime(m), '21:00');
  assert.deepEqual(old, before, 'the old item is read, never rewritten');
  assert.equal(setNotes(old, 'edited', later).kind, 'checkin', 'editing keeps it a checkin');
});

test('patternGrid count badges', () => {
  const two = [setMood(newMood(new Date(2026, 11, 5, 9)), 'joy', 1, now), setMood(newMood(new Date(2026, 11, 5, 18)), 'sad', 2, now)];
  const one = setMood(newMood(now), 'joy', 3, now);
  const g = patternGrid([...two, one], '2026-12-06', 4);
  assert.deepEqual(g.counts.slice(-3), [0, 2, 1]);
  assert.equal(g.count, 2);
  assert.equal(g.entries, 3);
});

test('patternGrid for 0, 1 and 84 check-ins', () => {
  const empty = patternGrid([], '2026-12-06', 8);
  assert.equal(empty.days.length, 56);
  assert.equal(empty.days.at(-1), '2026-12-06');
  assert.equal(empty.rows.length, FEELINGS.length);
  assert.ok(empty.rows.every((r) => r.cells.length === 56 && r.cells.every((v) => v === null)));
  assert.ok(empty.comedown.every((v) => v === null));
  assert.ok(empty.notes.every((v) => v === false));
  assert.ok(empty.diet.every((d) => d.length === 0));
  assert.equal(empty.count, 0);

  const one = setComedown(toggleDiet(setMood(newCheckin('2026-12-01', now), 'anxious', 3, now), 'sugar', now), 1, '20:00', now);
  const g1 = patternGrid([one], '2026-12-06', 8);
  const at = g1.days.indexOf('2026-12-01');
  assert.equal(g1.rows.find((r) => r.feeling.id === 'anxious').cells[at], 3);
  assert.equal(g1.comedown[at], 1);
  assert.deepEqual(g1.diet[at], ['sugar']);
  assert.equal(g1.count, 1);

  const days = daysBack('2026-12-06', 84);
  const many = days.map((d, i) => setMood(newCheckin(d, now), FEELINGS[i % 13].id, i % 5, now));
  const outside = setMood(newCheckin('2026-01-01', now), 'joy', 4, now);
  const t0 = performance.now();
  const g12 = patternGrid([...many, outside, { id: 'settings', kind: 'settings' }], '2026-12-06', 12);
  assert.ok(performance.now() - t0 < 200, 'fast');
  assert.equal(g12.days.length, 84);
  assert.equal(g12.count, 84);
  assert.equal(g12.rows.find((r) => r.feeling.id === FEELINGS[83 % 13].id).cells[83], 83 % 5);
  assert.equal(patternGrid(many, '2026-12-06', 4).days.length, 28);
});

const searchCtx = { extracted: new Map(), contexts: DEFAULT_CONTEXTS, projectsById: new Map(), itemsById: new Map() };

test('search finds a mood entry by notes', () => {
  const m = setNotes(newMood(now), 'Headache after the meeting', now);
  const items = [m, { id: 'i1', kind: 'idea', status: 'kept', text: 'meeting notes', createdAt: now.toISOString() }];
  const index = buildIndex(items, searchCtx);
  assert.deepEqual(search(index, items, 'headache').checkin.map((i) => i.id), [m.id]);
  assert.deepEqual(search(index, items, 'headache', { kind: 'checkin' }).checkin.map((i) => i.id), [m.id]);
  assert.deepEqual(search(index, items, 'headache', { from: '2026-12-06', to: '2026-12-06' }).checkin.length, 1);
  assert.deepEqual(search(index, items, 'headache', { to: '2026-12-05' }).checkin.length, 0);
});

test('search leaves out moods and check-ins with nothing answered', () => {
  const blankMood = setNotes(setNotes(newMood(now), 'zzblank', now), '', now);
  const blankOld = newCheckin('2026-12-05', now);
  const kept = setNotes(newMood(now), 'zzblank kept', now);
  const items = [blankMood, blankOld, kept];
  const index = buildIndex(items, searchCtx);
  assert.deepEqual(search(index, items, '', { from: '2026-12-01' }).checkin.map((i) => i.id), [kept.id]);
});

test('search finds a check-in by its notes', () => {
  const c = setDietNote(setNotes(newCheckin('2026-12-06', now), 'Side-effect: dry mouth', now), 'late curry', now);
  const items = [c, { id: 'i1', kind: 'idea', status: 'kept', text: 'mouth guard', createdAt: now.toISOString() }];
  const index = buildIndex(items, searchCtx);
  const found = search(index, items, 'dry mouth');
  assert.deepEqual(found.checkin.map((i) => i.id), ['checkin-2026-12-06']);
  assert.deepEqual(found.idea, []);
  assert.deepEqual(search(index, items, 'curry').checkin.map((i) => i.id), ['checkin-2026-12-06']);
  assert.deepEqual(search(index, items, 'curry', { kind: 'task' }).checkin, []);
  assert.deepEqual(search(index, items, 'curry', { from: '2026-12-06', to: '2026-12-06' }).checkin.length, 1);
  assert.deepEqual(search(index, items, 'curry', { from: '2026-12-07' }).checkin.length, 0);
});

test('migrateItems leaves checkins and moods alone', () => {
  const c = setNotes(newCheckin('2026-12-06', now), 'fine', now);
  const m = setNotes(newMood(now), 'fine', now);
  assert.deepEqual(migrateItems([c, m], later), []);
});

test('Today, Tasks, grid and Ideas ignore checkins and moods', () => {
  for (const c of [setMood(newCheckin('2026-12-06', now), 'joy', 2, now), setMood(newMood(now), 'joy', 2, now)]) {
    assert.deepEqual(todayTasks([c], now), []);
    assert.deepEqual(openTasks([c]), []);
    const placed = gridItems([c]);
    assert.ok(Object.values(placed).every((list) => list.length === 0));
    assert.deepEqual(inboxIdeas([c]), []);
    assert.deepEqual(keptIdeas([c]), []);
  }
});
