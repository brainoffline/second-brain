import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newIds, syncDisplay } from '../js/model.js';
import { header, inbox } from '../js/views.js';
import { today, tasksScreen } from '../js/views/tasks.js';
import { ideasScreen } from '../js/views/ideas.js';

const theme = { svg: '<svg></svg>' };
const now = new Date('2026-12-06T09:00:00');

test('newIds gives the ids that were not there before', () => {
  assert.deepEqual(newIds(['a', 'b'], ['a', 'b', 'c']), new Set(['c']));
  assert.deepEqual(newIds(new Set(['a']), ['a']), new Set());
  assert.deepEqual(newIds(['a', 'b'], ['b']), new Set(), 'removed ids are not new');
});

test('newIds treats the very first render as nothing new', () => {
  assert.deepEqual(newIds(null, ['a', 'b']), new Set());
});

test('newIds does not change its inputs', () => {
  const prev = new Set(['a']);
  const ids = ['a', 'b'];
  newIds(prev, ids);
  assert.deepEqual([...prev], ['a']);
  assert.deepEqual(ids, ['a', 'b']);
});

test('the header shows the sparkly loading line only while syncing', () => {
  assert.doesNotMatch(header(theme, now, ''), /sync-line/);
  assert.doesNotMatch(header(theme, now, '', { syncing: false }), /sync-line/);
  const html = header(theme, now, '', { syncing: true });
  assert.match(html, /class="sync-line"/);
  assert.match(html, /role="status"/);
  assert.ok((html.match(/class="spark/g) ?? []).length >= 3, 'a few sparkles');
});

test('empty lists say "Loading from OneDrive…" while the first sync runs', () => {
  const loading = { loading: true };
  assert.match(today([], now, loading), /Loading from OneDrive…/);
  assert.match(inbox([], null, loading), /Loading from OneDrive…/);
  assert.match(tasksScreen([], now, loading), /Loading from OneDrive…/);
  assert.match(ideasScreen([], loading), /Loading from OneDrive…/);
});

test('empty lists keep their usual text once loaded', () => {
  assert.match(today([], now), /Nothing planned for today/);
  assert.match(inbox([], null), /Inbox zero/);
  assert.match(tasksScreen([], now), /No open tasks/);
  assert.match(ideasScreen([]), /Keep an idea/);
  for (const html of [today([], now), inbox([], null), tasksScreen([], now), ideasScreen([])]) {
    assert.doesNotMatch(html, /Loading from OneDrive/);
  }
});

test('syncDisplay: the line waits a moment, then shows while a sync runs', () => {
  assert.deepEqual(syncDisplay([], 1000), { line: false, overdue: [], next: null });
  assert.deepEqual(syncDisplay([1000], 1100), { line: false, overdue: [], next: 150 });
  assert.deepEqual(syncDisplay([1000], 1250), { line: true, overdue: [], next: 19_750 });
});

test('syncDisplay: a sync running 20 s stops counting, even if it never ends', () => {
  const d = syncDisplay([1000], 21_000);
  assert.equal(d.line, false);
  assert.deepEqual(d.overdue, [1000]);
  assert.equal(d.next, null);
});

test('syncDisplay: a later sync shows the line again beside a hung one', () => {
  const d = syncDisplay([1000, 60_000], 60_500);
  assert.equal(d.line, true);
  assert.deepEqual(d.overdue, [1000]);
});

test('syncDisplay does not change its input', () => {
  const starts = new Set([1000]);
  syncDisplay(starts, 50_000);
  assert.deepEqual([...starts], [1000]);
});
