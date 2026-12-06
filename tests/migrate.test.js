process.env.TZ = 'Europe/London';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { migrateItems, settingsNeedsContexts, settingsWith, settingsView, applyPending } from '../js/migrate.js';
import { newItem, sortItem, newPage } from '../js/model.js';
import { newIdea } from '../js/ideas.js';
import { newTask } from '../js/tasks.js';
import { DEFAULT_CONTEXTS, TAG_CONTEXTS } from '../js/contexts.js';

const at = (y, mo, d, h = 10, mi = 0) => new Date(y, mo - 1, d, h, mi);
const then = at(2026, 1, 1);
const now = at(2026, 12, 5);
const NOW = now.toISOString();
const bump = (iso) => new Date(Date.parse(iso) + 1).toISOString();
const old = (extra = {}, id = 'a') => ({ ...newItem({ text: 'old text' }, then, id), ...extra });
const oldTask = (extra = {}, id = 'a') => old({ kind: 'task', firstStep: 'step', ...extra }, id);
const one = (item) => {
  const out = migrateItems([item], now);
  assert.equal(out.length, 1);
  return out[0];
};
const ideaFields = (from, status, extra = {}) => ({
  id: from.id, kind: 'idea', status, text: from.text, note: from.note ?? '', media: from.media,
  contexts: [], urgent: null, important: null, projectId: null, waitingOn: null,
  firstStep: from.firstStep, remindAt: from.remindAt, calendarEventId: from.calendarEventId,
  createdAt: from.createdAt, updatedAt: bump(from.updatedAt), ...extra,
});

test('inbox becomes an idea in the inbox', () => {
  const item = old({ tag: 'money' });
  assert.deepEqual(one(item), ideaFields(item, 'inbox', { contexts: ['money'] }));
});

test('note becomes a kept idea', () => {
  const item = old({ kind: 'note' });
  assert.deepEqual(one(item), ideaFields(item, 'kept'));
});

test('link becomes a kept idea with its url, title and note', () => {
  const item = { ...sortItem(old({ text: 'example.com' }), 'link', then), text: 'Example', note: 'read later' };
  assert.deepEqual(one(item), ideaFields(item, 'kept', { url: 'https://example.com/', text: 'Example', note: 'read later' }));
});

test('discarded becomes a discarded idea, keeping a url if it had one', () => {
  const plain = old({ kind: 'discarded' });
  assert.deepEqual(one(plain), ideaFields(plain, 'discarded'));
  const link = { ...sortItem(old({ text: 'example.com' }), 'link', then), kind: 'discarded' };
  assert.equal(one(link).url, 'https://example.com/');
  assert.equal(one(link).status, 'discarded');
});

test('a later task becomes an open task with the new fields', () => {
  const item = oldTask({ tag: 'work', calendarEventId: 'ev1', missedOfferedOn: '2026-01-02' });
  assert.deepEqual(one(item), {
    id: 'a', kind: 'task', text: 'old text', firstStep: 'step', media: null, state: 'open',
    timeframe: 'week', timeframeSetAt: NOW, urgent: true, urgentIsGuess: true, important: null,
    sourceIdeaId: null, projectId: null, waitingOn: null, contexts: ['work'],
    remindAt: null, calendarEventId: 'ev1', doneAt: null,
    createdAt: item.createdAt, updatedAt: bump(item.updatedAt),
  });
});

test('a done task stays done and keeps when it was done', () => {
  const item = oldTask({ state: 'done', updatedAt: at(2026, 3, 3).toISOString() });
  const out = one(item);
  assert.equal(out.state, 'done');
  assert.equal(out.doneAt, at(2026, 3, 3).toISOString());
  const already = one({ ...item, doneAt: at(2026, 2, 2).toISOString() });
  assert.equal(already.doneAt, at(2026, 2, 2).toISOString());
});

test('task timeframe comes from markedNow or the reminder', () => {
  const tf = (extra) => one(oldTask(extra)).timeframe;
  const urgent = (extra) => one(oldTask(extra)).urgent;
  assert.equal(tf({ markedNow: true }), 'today');
  assert.equal(tf({ markedNow: true, remindAt: at(2027, 6, 1).toISOString() }), 'today');
  assert.equal(tf({ remindAt: at(2026, 12, 5, 18).toISOString() }), 'today');
  assert.equal(tf({ remindAt: at(2026, 12, 5, 8).toISOString() }), 'today');
  assert.equal(tf({ remindAt: at(2026, 12, 9).toISOString() }), 'week');
  assert.equal(tf({ remindAt: at(2026, 12, 20).toISOString() }), 'month');
  assert.equal(urgent({ remindAt: at(2026, 12, 20).toISOString() }), false);
  assert.equal(tf({ remindAt: at(2027, 6, 1).toISOString() }), 'week');
  assert.equal(tf({ remindAt: at(2026, 11, 1).toISOString() }), 'week');
  assert.equal(tf({}), 'week');
  assert.equal(one(oldTask({ markedNow: true })).markedNow, undefined);
});

test('unknown or empty tags give no contexts', () => {
  assert.deepEqual(one(old({ tag: '' })).contexts, []);
  assert.deepEqual(one(old({ tag: 'garden' })).contexts, []);
  assert.deepEqual(one(oldTask({ tag: undefined })).contexts, []);
});

test('inspiration, settings, project and new items are untouched', () => {
  const page = { ...newPage({ title: 'p', body: 'b' }, then, 'p'), card: { tone: 1 } };
  const settings = { id: 'settings', kind: 'settings', updatedAt: then.toISOString() };
  const project = { id: 'pr', kind: 'project', name: 'P', emoji: '🌱', goal: '', status: 'active' };
  const idea = newIdea({ text: 'i' }, then, 'i');
  const task = newTask({ text: 't', timeframe: 'month' }, then, 't');
  assert.deepEqual(migrateItems([page, settings, project, idea, task], now), []);
});

test('migration is idempotent', () => {
  const all = [old({}, 'a'), old({ kind: 'note' }, 'b'), oldTask({}, 'c'), old({ kind: 'discarded' }, 'd')];
  const first = migrateItems(all, now);
  assert.equal(first.length, 4);
  assert.deepEqual(migrateItems(first, at(2026, 12, 6)), []);
});

test('an old item synced in later is migrated on the next pass', () => {
  const first = migrateItems([old({}, 'a')], now);
  const later = at(2026, 12, 6);
  const out = migrateItems([...first, oldTask({}, 'b')], later);
  assert.equal(out.length, 1);
  assert.equal(out[0].id, 'b');
  assert.equal(out[0].timeframeSetAt, later.toISOString());
});

test('media and ink survive', () => {
  const media = { type: 'drawing', file: 'media/a.png', ink: { strokes: [[1, 2, 3]], width: 300 } };
  const item = old({ media });
  assert.deepEqual(one(item).media, media);
  assert.deepEqual(one(oldTask({ media })).media, media);
});

test('inputs are not mutated', () => {
  const item = oldTask({ tag: 'home', markedNow: true });
  const copy = structuredClone(item);
  migrateItems([item], now);
  assert.deepEqual(item, copy);
});

test('settings gain contexts once', () => {
  const settings = { id: 'settings', kind: 'settings', musicFolder: 'm', updatedAt: then.toISOString() };
  const items = [old({ tag: 'money' }, 'a'), oldTask({ tag: 'home' }, 'b'), old({ tag: 'health' }, 'c'), old({ tag: 'money' }, 'd')];
  const next = settingsNeedsContexts(settings, items);
  assert.deepEqual(next, {
    ...settings, updatedAt: bump(settings.updatedAt),
    contexts: [...DEFAULT_CONTEXTS, TAG_CONTEXTS.money, TAG_CONTEXTS.health],
  });
  assert.equal(settingsNeedsContexts(next, items), null);
  assert.deepEqual(settingsNeedsContexts(settings, []).contexts, [...DEFAULT_CONTEXTS]);
});

test('settings gain tag contexts already moved onto items', () => {
  const settings = { id: 'settings', kind: 'settings', updatedAt: then.toISOString() };
  const items = [{ id: 'x', kind: 'idea', status: 'kept', contexts: ['money'] }, { id: 'y', kind: 'task', contexts: ['home', 'people'] }];
  assert.deepEqual(settingsNeedsContexts(settings, items).contexts, [...DEFAULT_CONTEXTS, TAG_CONTEXTS.money, TAG_CONTEXTS.people]);
});

test('a migrated item never outranks a real edit made elsewhere', () => {
  const item = oldTask({ updatedAt: at(2026, 6, 1).toISOString() });
  const migrated = one(item);
  const realEdit = { ...item, state: 'done', updatedAt: NOW };
  assert.ok(migrated.updatedAt > item.updatedAt);
  assert.ok(migrated.updatedAt < realEdit.updatedAt);
  assert.equal(migrated.timeframeSetAt, NOW);
  assert.equal(one(old({ updatedAt: undefined })).updatedAt, new Date(1).toISOString());
  assert.equal(one(old({ updatedAt: 'garbage' })).updatedAt, new Date(1).toISOString());
});

test('migrated settings are stamped old + 1 ms', () => {
  const settings = { id: 'settings', kind: 'settings', updatedAt: '2026-03-03T10:00:00.000Z' };
  assert.equal(settingsNeedsContexts(settings, []).updatedAt, '2026-03-03T10:00:00.001Z');
  assert.equal(settingsNeedsContexts({ id: 'settings', kind: 'settings' }, []).updatedAt, new Date(1).toISOString());
});

test('settingsWith adds fields to the real settings item', () => {
  const real = { id: 'settings', kind: 'settings', contexts: [], calendarId: 'c', updatedAt: '2026-01-01T00:00:00.000Z' };
  const next = settingsWith(real, { dietOptions: [] }, { oneDrive: true, syncedOnce: false }, now);
  assert.deepEqual(next, { ...real, dietOptions: [], updatedAt: NOW });
  assert.equal(real.dietOptions, undefined, 'input untouched');
});

test('settingsWith makes a settings item only when none can exist elsewhere', () => {
  const patch = { contexts: [] };
  // OneDrive set up but never synced (signed out, or first sync not done): a stub would beat the real one.
  assert.equal(settingsWith(null, patch, { oneDrive: true, syncedOnce: false }, now), null);
  // A sync has listed OneDrive and found none, or there is no OneDrive at all.
  const made = { id: 'settings', kind: 'settings', contexts: [], updatedAt: NOW };
  assert.deepEqual(settingsWith(null, patch, { oneDrive: true, syncedOnce: true }, now), made);
  assert.deepEqual(settingsWith(undefined, patch, { oneDrive: false, syncedOnce: false }, now), made);
});

test('settingsView shows values kept while settings could not be made yet', () => {
  const pending = { calendarId: 'cal-1' };
  const view = settingsView(null, pending);
  assert.equal(view.id, 'settings');
  assert.equal(view.calendarId, 'cal-1');
  assert.equal(view.updatedAt, new Date(0).toISOString(), 'a view, never newer than a real item');
  const real = { id: 'settings', kind: 'settings', calendarId: 'cal-real', contexts: [], updatedAt: NOW };
  assert.equal(settingsView(real, pending).calendarId, 'cal-real', 'the real settings win');
  assert.equal(settingsView(real, null), real);
  assert.equal(settingsView({ ...real, calendarId: null }, pending).calendarId, 'cal-1', 'a gap shows the kept value');
});

test('applyPending after the first sync: makes settings, fills gaps, never overwrites', () => {
  const pending = { calendarId: 'cal-1', musicFolder: { id: 'f' } };
  assert.deepEqual(applyPending(null, pending, now), { id: 'settings', kind: 'settings', ...pending, updatedAt: NOW });
  const real = { id: 'settings', kind: 'settings', calendarId: 'cal-real', contexts: [], updatedAt: '2026-01-01T00:00:00.000Z' };
  const before = structuredClone(real);
  assert.deepEqual(applyPending(real, pending, now), { ...real, musicFolder: { id: 'f' }, updatedAt: NOW });
  assert.deepEqual(real, before, 'input untouched');
  assert.equal(applyPending({ ...real, musicFolder: { id: 'g' } }, pending, now), null, 'nothing to add');
  assert.equal(applyPending(real, null, now), null);
  assert.equal(applyPending(real, {}, now), null);
});
