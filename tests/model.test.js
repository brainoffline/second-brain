import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  newItem, sortItem, updateTask, nowList, missedReminders, resolveMissed,
  markOffered, autoPark, pickOne, localDay, updateDrawing,
  newPage, updatePage, inspirationPages, randomPage,
} from '../js/model.js';

const NOW = new Date(2026, 11, 4, 9, 0, 0); // Fri 4 Dec 2026, 09:00 local
const at = (d, h = 9, m = 0) => new Date(2026, 11, d, h, m, 0);
const iso = (d, h, m) => at(d, h, m).toISOString();

let n = 0;
const task = (patch = {}, when = NOW) => {
  const base = sortItem(newItem({ text: `task ${++n}` }, when, `id${n}`), 'task', when);
  return { ...base, ...patch };
};

test('localDay formats the local date', () => {
  assert.equal(localDay(NOW), '2026-12-04');
});

test('newItem without a reminder lands in the inbox', () => {
  const item = newItem({ text: 'milk' }, NOW, 'a1');
  assert.equal(item.kind, 'inbox');
  assert.equal(item.id, 'a1');
  assert.equal(item.text, 'milk');
  assert.equal(item.media, null);
  assert.equal(item.createdAt, NOW.toISOString());
  assert.equal(item.updatedAt, NOW.toISOString());
});

test('newItem with a reminder is a task straight away', () => {
  const item = newItem({ text: 'call', remindAt: iso(5, 10) }, NOW, 'a2');
  assert.equal(item.kind, 'task');
  assert.equal(item.state, 'later');
  assert.equal(item.remindAt, iso(5, 10));
});

test('sortItem turns an inbox item into a task, note or discarded item', () => {
  const item = newItem({ text: 'x' }, NOW, 'a3');
  const later = at(4, 10);
  const t = sortItem(item, 'task', later);
  assert.equal(t.kind, 'task');
  assert.equal(t.state, 'later');
  assert.equal(t.updatedAt, later.toISOString());
  assert.equal(sortItem(item, 'note', later).kind, 'note');
  assert.equal(sortItem(item, 'discard', later).kind, 'discarded');
  assert.equal(item.kind, 'inbox', 'original is not mutated');
});

test('updateTask patches allowed fields and stamps updatedAt', () => {
  const t = task();
  const later = at(4, 11);
  const u = updateTask(t, { firstStep: 'open the letter', tag: 'home', markedNow: true, bogus: 1 }, later);
  assert.equal(u.firstStep, 'open the letter');
  assert.equal(u.tag, 'home');
  assert.equal(u.markedNow, true);
  assert.equal(u.bogus, undefined);
  assert.equal(u.updatedAt, later.toISOString());
});

test('nowList puts reminders due today first by time, then marked tasks, newest first', () => {
  const dueLate = task({ remindAt: iso(4, 16) });
  const dueEarly = task({ remindAt: iso(4, 8) });
  const markedOld = task({ markedNow: true, updatedAt: iso(3, 9) });
  const markedNew = task({ markedNow: true, updatedAt: iso(4, 8) });
  const tomorrow = task({ remindAt: iso(5, 9) });
  const plain = task();
  const done = task({ markedNow: true, state: 'done' });
  const note = sortItem(newItem({ text: 'n' }, NOW, 'n1'), 'note', NOW);
  const inbox = newItem({ text: 'i' }, NOW, 'i1');
  const discarded = sortItem(newItem({ text: 'd' }, NOW, 'd1'), 'discard', NOW);

  const { shown, more } = nowList(
    [plain, markedOld, done, dueLate, note, tomorrow, markedNew, inbox, dueEarly, discarded], NOW);
  assert.deepEqual(shown.map((i) => i.id), [dueEarly.id, dueLate.id, markedNew.id, markedOld.id]);
  assert.equal(more, 0);
});

test('nowList shows five and counts the rest', () => {
  const items = Array.from({ length: 7 }, () => task({ markedNow: true }));
  const { shown, more } = nowList(items, NOW);
  assert.equal(shown.length, 5);
  assert.equal(more, 2);
});

test('missedReminders returns unfinished tasks whose reminder was before today', () => {
  const missed = task({ remindAt: iso(3, 15) });
  const offeredToday = task({ remindAt: iso(2, 15), missedOfferedOn: '2026-12-04' });
  const offeredBefore = task({ remindAt: iso(1, 15), missedOfferedOn: '2026-12-03' });
  const laterToday = task({ remindAt: iso(4, 17) });
  const earlierToday = task({ remindAt: iso(4, 7) });
  const done = task({ remindAt: iso(3, 15), state: 'done' });
  const ids = missedReminders([missed, offeredToday, offeredBefore, laterToday, earlierToday, done], NOW)
    .map((i) => i.id);
  assert.deepEqual(ids, [missed.id, offeredToday.id]);
});

test('missed reminders are not in the now list', () => {
  const missed = task({ remindAt: iso(3, 15) });
  assert.equal(nowList([missed], NOW).shown.length, 0);
});

test('markOffered records the local day', () => {
  const t = markOffered(task({ remindAt: iso(3, 15) }), NOW);
  assert.equal(t.missedOfferedOn, '2026-12-04');
});

test('autoPark moves tasks offered on an earlier day to later', () => {
  const t = task({ remindAt: iso(2, 15), missedOfferedOn: '2026-12-03', markedNow: true, calendarEventId: 'e1' });
  const [parked] = autoPark([t], NOW);
  assert.equal(parked.state, 'later');
  assert.equal(parked.remindAt, null);
  assert.equal(parked.missedOfferedOn, null);
  assert.equal(parked.markedNow, false);
  assert.equal(parked.calendarEventId, null);
  assert.equal(parked.kind, 'task', 'never deleted');
});

test('autoPark leaves tasks offered today and returns only changed items', () => {
  const today = task({ remindAt: iso(3, 15), missedOfferedOn: '2026-12-04' });
  const untouched = task();
  assert.deepEqual(autoPark([today, untouched], NOW), []);
});

test('a week away: ten missed reminders are each offered once, then parked next day', () => {
  let items = Array.from({ length: 10 }, (_, i) => task({ remindAt: iso(-3 + (i % 5), 10) }));
  const monday = at(7, 9);
  assert.equal(autoPark(items, monday).length, 0, 'nothing parked before being offered');
  const offered = missedReminders(items, monday);
  assert.equal(offered.length, 10);
  items = offered.map((i) => markOffered(i, monday));
  assert.equal(missedReminders(items, monday).length, 10, 'still offered later the same day');
  const tuesday = at(8, 9);
  const parked = autoPark(items, tuesday);
  assert.equal(parked.length, 10);
  assert.equal(missedReminders(parked, tuesday).length, 0);
  assert.ok(parked.every((i) => i.state === 'later' && i.kind === 'task'));
});

test('resolveMissed handles new time, later and done', () => {
  const t = task({ remindAt: iso(3, 15), missedOfferedOn: '2026-12-04', calendarEventId: 'e1' });
  const moved = resolveMissed(t, 'newTime', NOW, iso(5, 10));
  assert.equal(moved.remindAt, iso(5, 10));
  assert.equal(moved.missedOfferedOn, null);
  assert.equal(moved.state, 'later');

  const later = resolveMissed(t, 'later', NOW);
  assert.equal(later.state, 'later');
  assert.equal(later.remindAt, null);
  assert.equal(later.missedOfferedOn, null);
  assert.equal(later.markedNow, false);

  const done = resolveMissed(t, 'done', NOW);
  assert.equal(done.state, 'done');
  assert.equal(done.remindAt, null);
});

test('pickOne picks from now, falls back to later, and returns null when empty', () => {
  const a = task({ markedNow: true, updatedAt: iso(4, 8) });
  const b = task({ markedNow: true, updatedAt: iso(4, 7) });
  const later = task();
  assert.equal(pickOne([later, a, b], NOW, () => 0).id, a.id);
  assert.equal(pickOne([later, a, b], NOW, () => 0.99).id, b.id);
  assert.equal(pickOne([later], NOW, () => 0).id, later.id);
  assert.equal(pickOne([], NOW, () => 0), null);
  const done = task({ state: 'done' });
  assert.equal(pickOne([done], NOW, () => 0), null);
});

test('housekeeping changes keep updatedAt, so a stale device cannot beat a newer edit elsewhere', () => {
  const stale = task({ remindAt: iso(1, 15), updatedAt: iso(1, 9) });
  const offered = markOffered(stale, NOW);
  assert.equal(offered.updatedAt, iso(1, 9));
  const [parked] = autoPark([{ ...offered, missedOfferedOn: '2026-12-03' }], NOW);
  assert.equal(parked.updatedAt, iso(1, 9));
  assert.equal(resolveMissed(stale, 'later', NOW).updatedAt, NOW.toISOString(), 'a choice by the person does stamp');
});

test('updateDrawing swaps the title and picture and keeps everything else', () => {
  const media = { type: 'drawing', file: 'a.png', ink: 'a.ink.json' };
  const item = sortItem(newItem({ text: 'sketch', media }, NOW, 'd1'), 'note', NOW);
  const later = at(5, 10);
  const next = updateDrawing(item, { text: 'better', media: { ...media, file: 'b.png' } }, later);
  assert.equal(next.text, 'better');
  assert.equal(next.media.file, 'b.png');
  assert.equal(next.kind, 'note');
  assert.equal(next.updatedAt, later.toISOString());
  assert.equal(item.text, 'sketch', 'original untouched');
});

test('inspiration pages: create, edit, order and sort a capture into them', () => {
  const p1 = newPage({ title: 'First', body: '# Hi' }, at(1), 'p1');
  assert.equal(p1.kind, 'inspiration');
  assert.equal(p1.text, 'First');
  assert.equal(p1.body, '# Hi');
  const p2 = newPage({ title: 'Second' }, at(3), 'p2');
  const edited = updatePage(p1, { title: 'First!', body: 'new' }, at(4));
  assert.equal(edited.text, 'First!');
  assert.equal(edited.createdAt, p1.createdAt, 'editing keeps its place');
  const photo = sortItem(newItem({ text: 'quote photo', media: { type: 'photo', file: 'q.jpg' } }, at(2), 'c1'), 'inspiration', at(2));
  assert.equal(photo.kind, 'inspiration');
  assert.equal(photo.body, '');
  assert.deepEqual(inspirationPages([p2, task(), edited, photo]).map((p) => p.id), ['p1', 'c1', 'p2']);
});

test('random page never repeats the one showing when there is a choice', () => {
  const pages = [newPage({ title: 'a' }, at(1), 'a'), newPage({ title: 'b' }, at(2), 'b')];
  for (const r of [0, 0.5, 0.99]) assert.equal(randomPage(pages, () => r, 'a').id, 'b');
  assert.equal(randomPage(pages.slice(0, 1), () => 0, 'a').id, 'a');
  assert.equal(randomPage([], () => 0), null);
});
