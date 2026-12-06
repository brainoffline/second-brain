import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  waitOnExternal, waitOnItem, stopWaiting, isWaiting, releasedNow, followUpsDue, resolveFollowUp, waitingLabel,
} from '../js/waiting.js';
import { localDay } from '../js/model.js';

const t0 = new Date('2026-01-01T10:00:00Z');
const day = (n) => new Date(t0.getTime() + n * 86400000);
const idea = (id, extra = {}) => ({ id, kind: 'idea', status: 'kept', text: id, waitingOn: null, ...extra });
const task = (id, extra = {}) => ({ id, kind: 'task', state: 'open', text: id, waitingOn: null, ...extra });

test('external wait records what and since; default follow-up 7 days', () => {
  const w = waitOnExternal(idea('a'), "Sam's reply", t0);
  assert.deepEqual(w.waitingOn, { type: 'external', what: "Sam's reply", since: t0.toISOString(), followUpDays: 7 });
  assert.equal(w.updatedAt, t0.toISOString());
  assert.equal(waitOnExternal(idea('a'), 'x', t0, 3).waitingOn.followUpDays, 3);
  assert.equal(stopWaiting(w, day(1)).waitingOn, null);
});

test('cannot wait on itself or on something waiting on it', () => {
  const a = idea('a');
  const b = idea('b', { waitingOn: { type: 'item', id: 'a', since: t0.toISOString() } });
  const c = task('c', { waitingOn: { type: 'item', id: 'b', since: t0.toISOString() } });
  assert.throws(() => waitOnItem(a, 'a', [a], t0), /self/);
  assert.throws(() => waitOnItem(a, 'b', [a, b], t0), /cycle/);
  assert.throws(() => waitOnItem(a, 'c', [a, b, c], t0), /cycle/);
  const ok = waitOnItem(a, 'c', [a, task('c')], t0);
  assert.deepEqual(ok.waitingOn, { type: 'item', id: 'c', since: t0.toISOString() });
});

test('waiting on a task is released when it is done', () => {
  const a = idea('a', { waitingOn: { type: 'item', id: 't', since: t0.toISOString() } });
  assert.equal(isWaiting(a, [a, task('t')]), true);
  assert.equal(isWaiting(a, [a, idea('t')]), true);
  assert.equal(isWaiting(a, [a, task('t', { state: 'done' })]), false);
  assert.deepEqual(releasedNow([a, task('t')]), []);
  assert.deepEqual(releasedNow([a, task('t', { state: 'done' })]).map((i) => i.id), ['a']);
  assert.equal(isWaiting(idea('z'), []), false);
  assert.equal(isWaiting(waitOnExternal(idea('z'), 'x', t0), []), true);
});

test('a missing target keeps waiting (it may not have synced yet); discarded or dropped releases', () => {
  const w = (id) => idea('a', { waitingOn: { type: 'item', id, since: t0.toISOString() } });
  assert.equal(isWaiting(w('gone'), []), true);
  assert.deepEqual(releasedNow([w('gone')]), []);
  assert.deepEqual(releasedNow([w('t'), task('t', { state: 'dropped' })]).map((i) => i.id), ['a']);
  assert.equal(isWaiting(w('i'), [idea('i', { status: 'discarded' })]), false);
  assert.equal(isWaiting(w('t'), [task('t', { state: 'dropped' })]), false);
});

test('follow-ups are due after followUpDays, once per day', () => {
  const a = waitOnExternal(idea('a'), 'x', t0, 7);
  assert.deepEqual(followUpsDue([a], day(6)), []);
  assert.deepEqual(followUpsDue([a], day(7)).map((i) => i.id), ['a']);
  const offered = { ...a, followUpOfferedOn: localDay(day(8)) };
  assert.deepEqual(followUpsDue([offered], day(8)), []);
  assert.deepEqual(followUpsDue([offered], day(9)).map((i) => i.id), ['a']);
  const item = idea('b', { waitingOn: { type: 'item', id: 't', since: t0.toISOString() } });
  assert.deepEqual(followUpsDue([item], day(30)), []);
});

test('chase returns Follow up fields for today', () => {
  const a = waitOnExternal(idea('a', { projectId: 'p' }), 'Sam', t0);
  const { item, chase } = resolveFollowUp(a, 'chase', day(8));
  assert.deepEqual(chase, { text: 'Follow up: Sam', timeframe: 'today', sourceIdeaId: 'a', projectId: 'p' });
  assert.equal(item.waitingOn.since, day(8).toISOString());
  assert.equal(item.followUpOfferedOn, localDay(day(8)));
  const t = waitOnExternal(task('t', { sourceIdeaId: 'i' }), 'Sam', t0);
  assert.equal(resolveFollowUp(t, 'chase', day(8)).chase.sourceIdeaId, 'i');
});

test('keep resets since; arrived clears', () => {
  const a = waitOnExternal(idea('a'), 'Sam', t0);
  const kept = resolveFollowUp(a, 'keep', day(8));
  assert.equal(kept.chase, null);
  assert.equal(kept.item.waitingOn.since, day(8).toISOString());
  assert.equal(kept.item.followUpOfferedOn, localDay(day(8)));
  const arrived = resolveFollowUp(a, 'arrived', day(8));
  assert.equal(arrived.chase, null);
  assert.equal(arrived.item.waitingOn, null);
  assert.equal(arrived.item.followUpOfferedOn, localDay(day(8)));
  assert.equal(a.waitingOn.since, t0.toISOString());
});

test('waiting label shows what and days, or the target text', () => {
  const a = waitOnExternal(idea('a'), "Sam's reply", t0);
  assert.equal(waitingLabel(a, [], day(4)), "Sam's reply · 4 days");
  assert.equal(waitingLabel(a, [], day(1)), "Sam's reply · 1 day");
  assert.equal(waitingLabel(a, [], t0), "Sam's reply · today");
  const b = idea('b', { waitingOn: { type: 'item', id: 't', since: t0.toISOString() } });
  assert.equal(waitingLabel(b, [task('t', { text: 'Choose dates' })], day(2)), 'Choose dates');
  assert.equal(waitingLabel(b, [], day(2)), 'Removed item');
});

test('finished, dropped and discarded items get no follow-up', () => {
  const w = { type: 'external', what: 'parts', since: t0.toISOString(), followUpDays: 7 };
  const items = [
    task('open', { waitingOn: w }),
    task('done', { state: 'done', waitingOn: w }),
    task('dropped', { state: 'dropped', waitingOn: w }),
    idea('kept', { waitingOn: w }),
    idea('inbox', { status: 'inbox', waitingOn: w }),
    idea('binned', { status: 'discarded', waitingOn: w }),
  ];
  assert.deepEqual(followUpsDue(items, day(8)).map((i) => i.id), ['open', 'kept', 'inbox']);
});

test('only live waiters are released: open tasks, inbox or kept ideas', () => {
  const on = (id, extra) => ({ ...extra, waitingOn: { type: 'item', id: 't', since: t0.toISOString() } });
  const done = task('t', { state: 'done' });
  const waiters = [
    task('open', on('t')),
    task('finished', on('t', { state: 'done' })),
    task('gone', on('t', { state: 'dropped' })),
    idea('inbox', on('t', { status: 'inbox' })),
    idea('kept', on('t')),
    idea('binned', on('t', { status: 'discarded' })),
  ];
  assert.deepEqual(releasedNow([...waiters, done]).map((i) => i.id), ['open', 'inbox', 'kept']);
});

test('an idea marked done releases what waits on it, like a binned one', () => {
  const waiter = task('a', { waitingOn: { type: 'item', id: 'i', since: t0.toISOString() } });
  assert.equal(isWaiting(waiter, [idea('i')]), true);
  const done = idea('i', { done: true, doneAt: t0.toISOString() });
  assert.equal(isWaiting(waiter, [done]), false);
  assert.deepEqual(releasedNow([waiter, done]).map((i) => i.id), ['a']);
});

test('a done idea is not a wait target, and is no longer chased or released itself', () => {
  const done = idea('i', { done: true });
  assert.throws(() => waitOnItem(task('a'), 'i', [task('a'), done], t0), /finished/);
  const doneWaiter = idea('d', { done: true, waitingOn: { type: 'external', what: 'x', since: t0.toISOString(), followUpDays: 1 } });
  assert.deepEqual(followUpsDue([doneWaiter], day(5)), []);
  const doneOnTask = idea('d', { done: true, waitingOn: { type: 'item', id: 't', since: t0.toISOString() } });
  assert.deepEqual(releasedNow([doneOnTask, task('t', { state: 'done' })]), []);
});
