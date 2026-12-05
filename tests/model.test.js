import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  newItem, sortItem, localDay, updateDrawing,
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
