process.env.TZ = 'Europe/London';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  newWin, editWin, binWin, isWin, whenEnd, inThisYear, menuSections, winFrom, promoteDraft, projectWins, hasBiggest, pickBiggest,
} from '../js/menu.js';
import { newTask, completeTask } from '../js/tasks.js';
import { newProject, editProject } from '../js/projects.js';
import { newIdea, keepIdea, markIdeaDone } from '../js/ideas.js';

const at = (y, mo, d, h = 10) => new Date(y, mo - 1, d, h);
const now = at(2026, 12, 7);
const rand = () => 0.5;
let n = 0;
const win = (fields, when = now) => ({ ...newWin(fields, when, { rand }), id: `w${n++}` });

test('newWin defaults when to this year', () => {
  const w = newWin({ text: 'Ran the 10k' }, now, { rand });
  assert.equal(w.kind, 'win');
  assert.equal(w.when, '2026');
  assert.equal(w.biggest, false);
  assert.equal(w.projectId, null);
  assert.match(w.id, /^win-\d{8}T\d{9}Z-[0-9a-z]{4}$/);
});

test('editWin keeps valid when shapes, drops bad ones, trims', () => {
  const w = newWin({ text: 'x' }, now, { rand });
  const later = at(2026, 12, 8);
  for (const ok of ['2019', '2019-03', '2019-03-04']) assert.equal(editWin(w, { when: ok }, later).when, ok);
  for (const bad of ['19', 'March 2019', '2019-3']) assert.equal(editWin(w, { when: bad }, later).when, w.when);
  assert.equal(editWin(w, { when: '' }, later).when, null);
  const e = editWin(w, { text: '  Got the job  ', note: ' yes ', biggest: 1, projectId: '' }, later);
  assert.deepEqual([e.text, e.note, e.biggest, e.projectId], ['Got the job', 'yes', true, null]);
  assert.equal(e.updatedAt, later.toISOString());
  assert.equal(w.text, 'x');
});

test('whenEnd for a year, a month and a day', () => {
  assert.equal(whenEnd('2026').getTime(), new Date(2027, 0, 1).getTime());
  assert.equal(whenEnd('2026-02').getTime(), new Date(2026, 2, 1).getTime());
  assert.equal(whenEnd('2026-12-31').getTime(), new Date(2027, 0, 1).getTime());
  assert.equal(whenEnd(null), null);
});

test("inThisYear: '2026' stays in until 2028-01-01 minus 12 months, '2025-11' leaves after 2026-11-30", () => {
  const w26 = { when: '2026' };
  assert.equal(inThisYear(w26, at(2027, 12, 31)), true);
  assert.equal(inThisYear(w26, at(2028, 1, 1, 1)), false);
  const nov = { when: '2025-11' };
  assert.equal(inThisYear(nov, at(2026, 11, 30)), true);
  assert.equal(inThisYear(nov, at(2026, 12, 1, 1)), false);
});

test('when null is Earlier', () => {
  const w = win({ text: 'long ago' });
  const e = editWin(w, { when: null }, now);
  assert.equal(inThisYear(e, now), false);
  assert.deepEqual(menuSections([e], now).earlier.map((x) => x.id), [w.id]);
});

test('menuSections: biggest apart, this year, earlier, goals only for active projects with wins, binned left out, newest first', () => {
  const house = newProject({ name: 'House move', emoji: '🏠' }, now, 'p1');
  const done = editProject(newProject({ name: 'Old' }, now, 'p2'), { status: 'done' }, now);
  const empty = newProject({ name: 'Empty' }, now, 'p3');
  const big = win({ text: 'Got the job', when: '2019', biggest: true });
  const y1 = win({ text: 'Movers booked', when: '2026-12', projectId: 'p1' });
  const y2 = win({ text: 'Ran the 10k', when: '2026-03' });
  const old = win({ text: 'Passed the exam', when: '2020' });
  const forOld = win({ text: 'old project win', when: '2026-01', projectId: 'p2' });
  const gone = binWin(win({ text: 'binned', when: '2026' }), now);
  const s = menuSections([house, done, empty, big, y1, y2, old, forOld, gone], now);
  assert.deepEqual(s.biggest.map((w) => w.text), ['Got the job']);
  assert.deepEqual(s.thisYear.map((w) => w.text), ['Movers booked', 'Ran the 10k', 'old project win']);
  assert.deepEqual(s.earlier.map((w) => w.text), ['Passed the exam']);
  assert.deepEqual(s.goals.map((g) => [g.project.id, g.wins.map((w) => w.text)]), [['p1', ['Movers booked']]]);
  assert.equal(isWin(gone), false);
});

test('winFrom finds a promoted task, ignores binned', () => {
  const w = win({ text: 't', from: { kind: 'task', id: 't1' } });
  assert.equal(winFrom([w], 'task', 't1'), w);
  assert.equal(winFrom([w], 'idea', 't1'), undefined);
  assert.equal(winFrom([binWin(w, now)], 'task', 't1'), undefined);
});

test('promoteDraft from a task, an idea and a project (doneAt, then updatedAt)', () => {
  const t = completeTask({ ...newTask({ text: 'Rang the dentist', timeframe: 'today' }, at(2026, 12, 1), 't1'), projectId: 'p1' }, at(2026, 12, 5, 9));
  const fromTask = promoteDraft(t, now, { rand });
  assert.deepEqual([fromTask.text, fromTask.when, fromTask.projectId, fromTask.from], ['Rang the dentist', '2026-12-05', 'p1', { kind: 'task', id: 't1' }]);
  const idea = markIdeaDone(keepIdea(newIdea({ text: 'Fix the gate' }, at(2026, 12, 1), 'i1'), at(2026, 12, 1)), at(2026, 12, 6));
  const fromIdea = promoteDraft(idea, now, { rand });
  assert.deepEqual([fromIdea.text, fromIdea.when, fromIdea.from], ['Fix the gate', '2026-12-06', { kind: 'idea', id: 'i1' }]);
  const p = editProject(newProject({ name: 'House move' }, at(2026, 11, 1), 'p1'), { status: 'done' }, at(2026, 12, 2));
  const fromProject = promoteDraft(p, now, { rand });
  assert.deepEqual([fromProject.text, fromProject.when, fromProject.projectId, fromProject.from], ['House move', '2026-12-02', 'p1', { kind: 'project', id: 'p1' }]);
  const legacy = { ...newProject({ name: 'Old one' }, at(2026, 1, 1), 'p9'), status: 'done', updatedAt: at(2026, 3, 4).toISOString() };
  assert.equal(promoteDraft(legacy, now, { rand }).when, '2026-03-04');
});

test('editProject sets doneAt on done and clears it on reopen', () => {
  const p = newProject({ name: 'p' }, at(2026, 11, 1), 'p1');
  const finished = editProject(p, { status: 'done' }, at(2026, 12, 2));
  assert.equal(finished.doneAt, at(2026, 12, 2).toISOString());
  assert.equal(editProject(finished, { name: 'renamed' }, at(2026, 12, 9)).doneAt, at(2026, 12, 2).toISOString());
  const reopened = editProject(finished, { status: 'active' }, at(2026, 12, 3));
  assert.equal(reopened.doneAt, null);
  assert.equal(editProject(reopened, { status: 'done' }, at(2026, 12, 4)).doneAt, at(2026, 12, 4).toISOString());
});

test('pickBiggest returns up to three distinct biggest wins', () => {
  const bigs = [1, 2, 3, 4, 5].map((i) => win({ text: `b${i}`, biggest: true }));
  const items = [...bigs, win({ text: 'small' })];
  const seq = [0.9, 0, 0.5, 0.1];
  let i = 0;
  const picked = pickBiggest(items, () => seq[i++ % seq.length]);
  assert.equal(picked.length, 3);
  assert.equal(new Set(picked.map((w) => w.id)).size, 3);
  assert.ok(picked.every((w) => w.biggest));
  assert.equal(pickBiggest([bigs[0]]).length, 1);
  assert.equal(hasBiggest(items), true);
  assert.equal(hasBiggest([win({ text: 'small' })]), false);
});

test('projectWins lists live wins for a project', () => {
  const a = win({ text: 'a', projectId: 'p1', when: '2026-01' });
  const b = win({ text: 'b', projectId: 'p1', when: '2026-05' });
  const c = binWin(win({ text: 'c', projectId: 'p1' }), now);
  assert.deepEqual(projectWins([a, b, c, win({ text: 'd' })], 'p1').map((w) => w.text), ['b', 'a']);
});

test('editWin keeps the old when for text it cannot read, and rejects impossible dates', () => {
  const w = newWin({ text: 'x', when: '2019' }, now, { rand });
  for (const bad of ['Dec 2026', 'summer 2019', '2019/05', '2026-13', '2026-00', '2026-02-31']) assert.equal(editWin(w, { when: bad }, now).when, '2019', bad);
  assert.equal(editWin(w, { when: '' }, now).when, null);
  assert.equal(editWin(w, { when: '2024-02-29' }, now).when, '2024-02-29');
  assert.equal(newWin({ text: 'y', when: '2026-13' }, now, { rand }).when, null);
});
