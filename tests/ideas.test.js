import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newIdea, keepIdea, binIdea, binPage, editIdea, inboxIdeas, keptIdeas, ideaKindLabel } from '../js/ideas.js';

const t0 = new Date('2026-01-01T10:00:00Z');
const t1 = new Date('2026-01-02T10:00:00Z');

test('a new idea waits in the inbox', () => {
  assert.deepEqual(newIdea({ text: 'hi' }, t0, 'a'), {
    id: 'a', kind: 'idea', status: 'inbox', text: 'hi', note: '', url: null, media: null,
    contexts: [], urgent: null, important: null, projectId: null, waitingOn: null,
    createdAt: t0.toISOString(), updatedAt: t0.toISOString(),
  });
  assert.equal(newIdea({ url: 'example.com' }, t0, 'b').url, 'https://example.com/');
  assert.equal(newIdea({ url: 'not a url' }, t0, 'c').url, null);
});

test('keep and bin change only status and updatedAt', () => {
  const idea = newIdea({ text: 'x' }, t0, 'a');
  const kept = keepIdea(idea, t1);
  const binned = binIdea(idea, t1);
  assert.deepEqual(kept, { ...idea, status: 'kept', updatedAt: t1.toISOString() });
  assert.deepEqual(binned, { ...idea, status: 'discarded', updatedAt: t1.toISOString() });
  assert.equal(idea.status, 'inbox');
});

test('editIdea ignores fields it does not own', () => {
  const idea = newIdea({ text: 'x' }, t0, 'a');
  const out = editIdea(idea, { text: 'y', contexts: ['home'], urgent: true, kind: 'task', status: 'kept', createdAt: 'zzz' }, t1);
  assert.equal(out.text, 'y');
  assert.deepEqual(out.contexts, ['home']);
  assert.equal(out.urgent, true);
  assert.equal(out.kind, 'idea');
  assert.equal(out.status, 'inbox');
  assert.equal(out.createdAt, idea.createdAt);
  assert.equal(out.updatedAt, t1.toISOString());
});

test('inbox is oldest first, library newest first, filters by show and context', () => {
  const mk = (id, day, extra = {}) => ({ ...newIdea({ text: id }, new Date(`2026-01-0${day}T00:00:00Z`), id), ...extra });
  const items = [
    mk('c', 3, { status: 'kept', url: 'https://a.com/', contexts: ['home'] }),
    mk('a', 1),
    mk('b', 2, { status: 'kept', media: { type: 'photo' } }),
    mk('d', 4, { status: 'kept', media: { type: 'audio' } }),
    mk('e', 5, { status: 'kept', media: { type: 'drawing' } }),
    mk('f', 0 + 6, { status: 'discarded' }),
    { id: 't', kind: 'task', status: 'inbox', createdAt: '2025-01-01T00:00:00Z' },
  ];
  assert.deepEqual(inboxIdeas(items).map((i) => i.id), ['a']);
  assert.deepEqual(keptIdeas(items, {}).map((i) => i.id), ['e', 'd', 'c', 'b']);
  assert.deepEqual(keptIdeas(items, { show: 'links' }).map((i) => i.id), ['c']);
  assert.deepEqual(keptIdeas(items, { show: 'photos' }).map((i) => i.id), ['b']);
  assert.deepEqual(keptIdeas(items, { show: 'voice' }).map((i) => i.id), ['d']);
  assert.deepEqual(keptIdeas(items, { show: 'drawings' }).map((i) => i.id), ['e']);
  assert.deepEqual(keptIdeas(items, { context: 'home' }).map((i) => i.id), ['c']);
});

test('ideaKindLabel names the kind of idea', () => {
  assert.equal(ideaKindLabel({ url: 'https://a.com/' }), 'Link');
  assert.equal(ideaKindLabel({ media: { type: 'photo' } }), 'Photo');
  assert.equal(ideaKindLabel({ media: { type: 'audio' } }), 'Voice note');
  assert.equal(ideaKindLabel({ media: { type: 'drawing' } }), 'Drawing');
  assert.equal(ideaKindLabel({ text: 'x' }), 'Idea');
});

test('binPage turns a deleted Inspire page into a binned idea, nothing left to migrate', async () => {
  const { newPage } = await import('../js/model.js');
  const { migrateItems } = await import('../js/migrate.js');
  const page = { ...newPage({ title: 'Sea', body: 'waves' }, new Date('2026-12-01T00:00:00Z'), 'pg'), media: { type: 'photo', file: 'pg.jpg' } };
  const later = new Date('2026-12-05T10:00:00Z');
  const binned = binPage(page, later);
  assert.equal(binned.kind, 'idea');
  assert.equal(binned.status, 'discarded');
  assert.equal(binned.text, 'Sea');
  assert.deepEqual(binned.media, page.media);
  assert.equal(binned.updatedAt, later.toISOString());
  for (const k of ['contexts', 'urgent', 'important', 'projectId', 'waitingOn', 'note', 'url']) assert.ok(k in binned, k);
  assert.deepEqual(migrateItems([binned], later), []);
  assert.equal(page.kind, 'inspiration', 'input untouched');
});
