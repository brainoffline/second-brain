process.env.TZ = 'Europe/London';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { winsOn } from '../js/wins.js';
import { newTask, completeTask, dropTask, reopenTask, todayTasks, tasksByTimeframe, isExpired, expiredTasks } from '../js/tasks.js';
import { newIdea, keepIdea, markIdeaDone, binIdea } from '../js/ideas.js';
import { newCheckin } from '../js/checkin.js';
import { shiftDay } from '../js/checkin.js';
import { winsSection, doneTaskSheet, today } from '../js/views/tasks.js';

const at = (y, mo, d, h = 10, mi = 0) => new Date(y, mo - 1, d, h, mi);
const task = (id, now, timeframe = 'today') => newTask({ text: id, timeframe }, now, id);
const idea = (id, now) => keepIdea(newIdea({ text: id }, now, id), now);

test('counts tasks done and ideas done on that local day', () => {
  const t = completeTask(task('t', at(2026, 12, 1)), at(2026, 12, 6, 9));
  const i = markIdeaDone(idea('i', at(2026, 12, 1)), at(2026, 12, 6, 8));
  const other = completeTask(task('y', at(2026, 12, 1)), at(2026, 12, 5, 9));
  const open = task('o', at(2026, 12, 6));
  const wins = winsOn([t, i, other, open], '2026-12-06');
  assert.deepEqual(wins.map((w) => [w.item.id, w.kind]), [['t', 'task'], ['i', 'idea']]);
  assert.equal(wins[0].at, t.doneAt);
  assert.deepEqual(winsOn([t, i, other, open], '2026-12-05').map((w) => w.item.id), ['y']);
});

test('23:50 counts for that day', () => {
  // Summer time: 23:50 local is 22:50 UTC, still the same local day.
  const summer = completeTask(task('s', at(2026, 7, 1)), at(2026, 7, 10, 23, 50));
  assert.deepEqual(winsOn([summer], '2026-07-10').map((w) => w.item.id), ['s']);
  assert.deepEqual(winsOn([summer], '2026-07-11'), []);
  const winter = completeTask(task('w', at(2026, 12, 1)), at(2026, 12, 6, 23, 50));
  assert.deepEqual(winsOn([winter], '2026-12-06').map((w) => w.item.id), ['w']);
  const early = completeTask(task('e', at(2026, 7, 1)), at(2026, 7, 11, 0, 10));
  assert.deepEqual(winsOn([early], '2026-07-11').map((w) => w.item.id), ['e']);
});

test('dropped, discarded, check-ins don\'t count', () => {
  const now = at(2026, 12, 6, 12);
  const dropped = { ...dropTask(task('d', now), now), doneAt: now.toISOString() };
  const binned = binIdea(markIdeaDone(idea('b', now), now), now);
  const c = { ...newCheckin('2026-12-06', now), done: true, doneAt: now.toISOString(), state: 'done' };
  const notDone = { ...idea('n', now), doneAt: now.toISOString() };
  assert.deepEqual(winsOn([dropped, binned, c, notDone], '2026-12-06'), []);
});

test('newest first', () => {
  const a = completeTask(task('a', at(2026, 12, 1)), at(2026, 12, 6, 8));
  const b = markIdeaDone(idea('b', at(2026, 12, 1)), at(2026, 12, 6, 15));
  const c = completeTask(task('c', at(2026, 12, 1)), at(2026, 12, 6, 11));
  const items = [a, b, c];
  const before = JSON.stringify(items);
  assert.deepEqual(winsOn(items, '2026-12-06').map((w) => w.item.id), ['b', 'c', 'a']);
  assert.equal(JSON.stringify(items), before);
});

test('reopenTask clears doneAt, keeps timeframe, restarts it, bumps updatedAt', () => {
  const made = at(2026, 12, 6, 9);
  const t = { ...task('r', made, 'week'), remindAt: null };
  const done = completeTask(t, at(2026, 12, 6, 10));
  const frozen = JSON.stringify(done);
  const now = at(2026, 12, 6, 11);
  const back = reopenTask(done, now);
  assert.equal(JSON.stringify(done), frozen);
  assert.equal(back.state, 'open');
  assert.equal(back.doneAt, null);
  assert.equal(back.timeframe, 'week');
  assert.equal(back.timeframeSetAt, now.toISOString());
  assert.equal(back.updatedAt, now.toISOString());
  assert.deepEqual(winsOn([back], '2026-12-06'), []);
  assert.deepEqual(tasksByTimeframe([back], now).week.map((x) => x.id), ['r']);
});

test('a today task done on an earlier day and reopened is not expired and is on Today', () => {
  const done = completeTask(task('late', at(2026, 12, 4, 9)), at(2026, 12, 4, 18));
  const now = at(2026, 12, 6, 10);
  const back = reopenTask(done, now);
  assert.equal(back.timeframe, 'today');
  assert.equal(isExpired(back, now), false);
  assert.deepEqual(expiredTasks([back], now), []);
  assert.deepEqual(todayTasks([back], now).map((x) => x.id), ['late']);
});

test('done tasks stay out of open lists', () => {
  const now = at(2026, 12, 6, 12);
  const done = completeTask(task('x', now), now);
  assert.deepEqual(todayTasks([done], now), []);
  assert.deepEqual(Object.values(tasksByTimeframe([done], now)).flat(), []);
});

test('shiftDay steps calendar days across DST', () => {
  assert.equal(shiftDay('2026-03-29', -1), '2026-03-28');
  assert.equal(shiftDay('2026-03-28', 1), '2026-03-29');
  assert.equal(shiftDay('2026-10-25', 1), '2026-10-26');
  assert.equal(shiftDay('2026-10-26', -1), '2026-10-25');
  assert.equal(shiftDay('2026-12-31', 1), '2027-01-01');
});

test('wins section: today heading with count, rows open the item, next disabled on today', () => {
  const now = at(2026, 12, 6, 16);
  const t = completeTask(task('t', at(2026, 12, 1)), at(2026, 12, 6, 9, 5));
  const i = markIdeaDone(idea('i', at(2026, 12, 1)), at(2026, 12, 6, 14, 30));
  const html = winsSection([t, i], '2026-12-06', '2026-12-06');
  assert.match(html, /🏆 Wins today · 2/);
  assert.match(html, /data-action="win-open" data-id="i"[\s\S]*data-action="win-open" data-id="t"/);
  assert.match(html, new RegExp(`datetime="${i.doneAt}"`));
  assert.match(html, /data-action="wins-day" data-step="-1"/);
  assert.match(html, /data-step="1"[^>]*disabled/);
  assert.ok(today([t, i], now, { winsDay: '2026-12-06' }).includes('🏆 Wins today · 2'));
});

test('wins section: empty today has no zero; earlier day shows its date', () => {
  const empty = winsSection([], '2026-12-06', '2026-12-06');
  assert.match(empty, /Your first win is waiting/);
  assert.doesNotMatch(empty, /· 0/);
  assert.match(empty, /🏆 Wins today</);
  const past = winsSection([], '2026-12-01', '2026-12-06');
  assert.match(past, /🏆 Wins · Tue 1 Dec/);
  assert.doesNotMatch(past, /data-step="1"[^>]*disabled/);
});

test('a done task sheet offers Not done after all', () => {
  const t = completeTask(task('t', at(2026, 12, 1)), at(2026, 12, 6, 9));
  const html = doneTaskSheet(t);
  assert.match(html, /data-action="task-reopen" data-id="t"/);
  assert.match(html, /Not done after all/);
});

test('winsSection shows + Bank always and 🏦 Bank only when hasBank', () => {
  const without = winsSection([], '2026-12-06', '2026-12-06', null, { hasBank: false });
  assert.match(without, /data-action="bank-open" data-day="2026-12-06"[^>]*>\+ Bank</);
  assert.doesNotMatch(without, /bank-reread/);
  const withBank = winsSection([], '2026-12-01', '2026-12-06', null, { hasBank: true });
  assert.match(withBank, /data-action="bank-open" data-day="2026-12-01"/);
  assert.match(withBank, /data-action="bank-reread"[^>]*>🏦 Bank</);
});
