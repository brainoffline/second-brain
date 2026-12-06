import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, createMapCache } from '../js/store.js';
import { createMemoryBackend } from '../js/backends/memory.js';

const item = (id, updatedAt, text = id) => ({ id, kind: 'inbox', text, updatedAt });
const T1 = '2026-12-04T09:00:00.000Z';
const T2 = '2026-12-04T10:00:00.000Z';
const T3 = '2026-12-04T11:00:00.000Z';

async function setup() {
  const backend = createMemoryBackend();
  const cache = createMapCache();
  const store = createStore({ backend, cache });
  await store.load();
  return { backend, cache, store };
}

test('saving offline succeeds locally and reaches the backend once, later', async () => {
  const { backend, store } = await setup();
  backend.failing = true;
  await store.save(item('a', T1));
  assert.deepEqual(store.all().map((i) => i.id), ['a']);
  assert.equal(store.pending(), 1);
  assert.equal(backend.puts.length, 0);

  backend.failing = false;
  const result = await store.sync();
  assert.equal(backend.puts.length, 1);
  assert.equal(store.pending(), 0);
  assert.equal(result.pushed, 1);

  await store.sync();
  assert.equal(backend.puts.length, 1, 'second sync does not duplicate');
});

test('offline saves flush in the order they were made', async () => {
  const { backend, store } = await setup();
  backend.failing = true;
  await store.save(item('a', T1));
  await store.save(item('b', T1));
  await store.save(item('c', T1));
  backend.failing = false;
  await store.sync();
  assert.deepEqual(backend.puts.map((i) => i.id), ['a', 'b', 'c']);
});

test('repeated saves of one item collapse to its latest state', async () => {
  const { backend, store } = await setup();
  backend.failing = true;
  await store.save(item('a', T1, 'first'));
  await store.save(item('a', T2, 'second'));
  assert.equal(store.pending(), 1);
  backend.failing = false;
  await store.sync();
  assert.deepEqual(backend.puts.map((i) => i.text), ['second']);
});

test('the outbox survives a reload', async () => {
  const { backend, cache, store } = await setup();
  backend.failing = true;
  await store.save(item('a', T1));
  const reopened = createStore({ backend, cache });
  await reopened.load();
  assert.equal(reopened.pending(), 1);
  assert.deepEqual(reopened.all().map((i) => i.id), ['a']);
  backend.failing = false;
  await reopened.sync();
  assert.equal(backend.puts.length, 1);
});

test('sync pulls items made on another device', async () => {
  const { backend, store } = await setup();
  await backend.putItem(item('remote', T1));
  const result = await store.sync();
  assert.equal(result.pulled, 1);
  assert.deepEqual(store.all().map((i) => i.id), ['remote']);
});

test('a newer edit from another device wins over an older offline edit', async () => {
  const { backend, store } = await setup();
  await store.save(item('a', T1, 'original'));
  await store.sync();
  backend.puts.length = 0;

  backend.failing = true;
  await store.save(item('a', T2, 'older offline edit'));
  backend.failing = false;
  await backend.putItem(item('a', T3, 'newer edit elsewhere'));
  backend.puts.length = 0;

  await store.sync();
  assert.equal(store.all()[0].text, 'newer edit elsewhere');
  assert.equal(backend.puts.length, 0, 'the older edit is not written over the newer one');
  assert.equal(store.pending(), 0);
});

test('a newer offline edit wins over an older edit from another device', async () => {
  const { backend, store } = await setup();
  await store.save(item('a', T1, 'original'));
  await store.sync();
  await backend.putItem(item('a', T2, 'older edit elsewhere'));
  backend.failing = true;
  await store.save(item('a', T3, 'newer offline edit'));
  backend.failing = false;
  await store.sync();
  assert.equal(store.all()[0].text, 'newer offline edit');
  assert.equal((await backend.getItem('a')).text, 'newer offline edit');
});

test('an older remote copy does not replace a newer synced one, and the newer is re-sent', async () => {
  const { backend, store } = await setup();
  await store.save(item('a', T2, 'newer'));
  await store.sync();
  await backend.putItem(item('a', T1, 'stale overwrite'));
  backend.puts.length = 0;
  await store.sync();
  assert.equal(store.all()[0].text, 'newer');
  assert.deepEqual(backend.puts.map((i) => i.text), ['newer']);
});

test('a sync that fails part-way keeps the unsent items queued', async () => {
  const { backend, store } = await setup();
  backend.failing = true;
  await store.save(item('a', T1));
  await store.save(item('b', T1));
  await store.save(item('c', T1));
  backend.failing = false;
  backend.failAfterPuts = 1;
  await assert.rejects(store.sync());
  assert.equal(backend.puts.length, 1);
  assert.equal(store.pending(), 2);
  assert.equal(store.all().length, 3, 'nothing is lost locally');
  backend.failAfterPuts = null;
  await store.sync();
  assert.deepEqual(backend.puts.map((i) => i.id), ['a', 'b', 'c']);
});

test('items the backend has never seen are uploaded (first sign-in after local use)', async () => {
  const { cache, store } = await setup();
  await store.save(item('a', T1));
  await store.save(item('b', T1));
  const fresh = createMemoryBackend();
  const moved = createStore({ backend: fresh, cache });
  await moved.load();
  await moved.sync();
  assert.deepEqual(fresh.puts.map((i) => i.id).sort(), ['a', 'b']);
  await moved.sync();
  assert.equal(fresh.puts.length, 2);
});

test('media is queued offline and uploaded later', async () => {
  const { backend, store } = await setup();
  backend.failing = true;
  await store.saveMedia('m1.webm', 'BLOB');
  assert.equal(store.pending(), 1);
  assert.equal(await store.mediaUrl('m1.webm', (blob) => `local:${blob}`), 'local:BLOB');
  backend.failing = false;
  await store.sync();
  assert.deepEqual(backend.media, { 'm1.webm': 'BLOB' });
  assert.equal(await store.mediaUrl('m1.webm', (blob) => `local:${blob}`), 'memory://m1.webm');
});

test('onChange fires when items change', async () => {
  const { store } = await setup();
  let calls = 0;
  store.onChange(() => { calls += 1; });
  await store.save(item('a', T1));
  assert.ok(calls >= 1);
});

const within = (promise, ms = 300) =>
  Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('timed out')), ms))]);

test('an edit saved while its upload is in flight is uploaded too', async () => {
  const { backend, store } = await setup();
  let once = true;
  backend.beforePut = async () => {
    if (once) { once = false; store.save(item('a', T2, 'second')); }
  };
  await store.save(item('a', T1, 'first'));
  await store.sync();
  assert.equal((await backend.getItem('a')).text, 'second');
  assert.equal(store.pending(), 0);
});

test('a local save made while a remote copy is being fetched is not overwritten', async () => {
  const { backend, store } = await setup();
  await store.save(item('a', T1, 'original'));
  await store.sync();
  await backend.putItem(item('a', T2, 'remote edit'));
  let once = true;
  backend.beforeGet = async () => {
    if (once) { once = false; store.save(item('a', T3, 'local edit during fetch')); }
  };
  await store.sync();
  await store.sync();
  assert.equal(store.all()[0].text, 'local edit during fetch');
  assert.equal((await backend.getItem('a')).text, 'local edit during fetch');
  assert.equal(store.pending(), 0);
});

test('saveMedia returns once stored locally, without waiting for the network', async () => {
  const { backend, store } = await setup();
  backend.gate = new Promise(() => {});
  await within(store.saveMedia('m.png', 'BLOB'));
  assert.equal(store.pending(), 1);
});

// Two open tabs share one local cache but each keeps its own copy in memory.
async function twoTabs() {
  const backend = createMemoryBackend();
  backend.failing = true; // offline, so nothing is settled by the server
  const cache = createMapCache();
  const a = createStore({ backend, cache });
  const b = createStore({ backend, cache });
  await a.load();
  await b.load();
  return { backend, cache, a, b };
}

test('a save in one tab does not wipe out an item saved in another tab', async () => {
  const { cache, a, b } = await twoTabs();
  await b.save(item('fromB', T1));
  await a.save(item('fromA', T2));
  const stored = await cache.get('items');
  assert.deepEqual(Object.keys(stored).sort(), ['fromA', 'fromB']);
  assert.ok(a.get('fromB'), 'the other tab learns about it too');
  const queued = (await cache.get('outbox')).map((e) => e.id).sort();
  assert.deepEqual(queued, ['fromA', 'fromB'], 'both still wait to upload');
});

test('a tab holding an older copy cannot overwrite a newer edit from another tab', async () => {
  const { cache, a, b } = await twoTabs();
  await a.save(item('x', T1, 'first'));
  await b.refresh();
  await b.save(item('x', T3, 'newest'));
  await a.save(item('y', T2)); // a still holds the T1 copy of x in memory
  assert.equal((await cache.get('items')).x.item.text, 'newest');
  assert.equal(a.get('x').text, 'newest');
});

test('refresh picks up changes made in another tab and tells listeners', async () => {
  const { a, b } = await twoTabs();
  let told = 0;
  a.onChange(() => { told += 1; });
  await b.save(item('late', T1));
  await a.refresh();
  assert.ok(a.get('late'));
  assert.ok(told >= 1);
});

test('an upload finished in one tab is not queued again by that tab', async () => {
  const { backend, cache, a } = await twoTabs();
  await a.save(item('z', T1));
  backend.failing = false;
  await a.sync();
  assert.deepEqual(await cache.get('outbox'), []);
});

test('every write is announced to other tabs', async () => {
  let heard = 0;
  const store = createStore({ backend: createMemoryBackend(), cache: createMapCache(), announce: () => { heard += 1; } });
  await store.load();
  await store.save(item('a', T1));
  assert.ok(heard >= 1);
});

const extractedRec = (id, text) => ({ itemId: id, sourceUpdatedAt: T1, status: 'done', attempts: 1, lastTriedAt: T1, transcript: text });

test('extracted text is pulled and cached but never uploaded', async () => {
  const { backend, cache, store } = await setup();
  backend.setExtracted('a', extractedRec('a', 'hello'));
  assert.equal(store.extracted('a'), null);
  await store.sync();
  assert.equal(store.extracted('a').transcript, 'hello');
  assert.deepEqual([...store.allExtracted().keys()], ['a']);
  assert.equal(backend.puts.length, 0);
  assert.equal(store.pending(), 0);
  assert.deepEqual(await cache.get('outbox'), []);
  assert.equal((await cache.get('extracted')).a.record.transcript, 'hello');

  const reopened = createStore({ backend, cache });
  await reopened.load();
  assert.equal(reopened.extracted('a').transcript, 'hello');
});

test('changed extracted text is refreshed by etag', async () => {
  const { backend, store } = await setup();
  backend.setExtracted('a', extractedRec('a', 'one'));
  backend.setExtracted('b', extractedRec('b', 'keep'));
  await store.sync();
  let gets = 0;
  const original = backend.getExtracted;
  backend.getExtracted = async (id) => { gets += 1; return original(id); };

  await store.sync();
  assert.equal(gets, 0, 'unchanged etags are not re-downloaded');

  backend.setExtracted('a', extractedRec('a', 'two'));
  let notified = 0;
  store.onChange(() => { notified += 1; });
  await store.sync();
  assert.equal(gets, 1);
  assert.equal(store.extracted('a').transcript, 'two');
  assert.equal(store.extracted('b').transcript, 'keep');
  assert.ok(notified > 0);
  assert.equal(backend.puts.length, 0);
});

test('extracted text no longer listed is dropped', async () => {
  const { backend, store } = await setup();
  backend.setExtracted('a', extractedRec('a', 'one'));
  await store.sync();
  backend.setExtracted('b', extractedRec('b', 'two'));
  backend.removeExtracted('a');
  await store.sync();
  assert.equal(store.extracted('a'), null);
  assert.deepEqual([...store.allExtracted().keys()], ['b']);
});

test('a failure pulling extracted text does not fail the item sync', async () => {
  const { backend, store } = await setup();
  backend.setExtracted('a', extractedRec('a', 'one'));
  await store.sync();
  await backend.putItem(item('x', T1));
  backend.getExtracted = async () => { throw new Error('boom'); };
  backend.setExtracted('a', extractedRec('a', 'two'));
  const result = await store.sync();
  assert.equal(result.pulled, 1);
  assert.equal(store.get('x').id, 'x');
  assert.equal(store.extracted('a').transcript, 'one', 'old cache kept');
});

test('one malformed extracted file is skipped and the rest still arrive', async () => {
  const { backend, store } = await setup();
  backend.setExtracted('a', extractedRec('a', 'one'));
  await store.sync();
  backend.setExtracted('a', extractedRec('a', 'half-written'));
  backend.setExtracted('b', extractedRec('b', 'two'));
  backend.setExtracted('c', extractedRec('c', 'bad'));
  const original = backend.getExtracted;
  backend.getExtracted = async (id) => {
    if (id === 'a' || id === 'c') throw new SyntaxError('Unexpected end of JSON input');
    return original(id);
  };
  await store.sync();
  assert.equal(store.extracted('b').transcript, 'two', 'good file still pulled');
  assert.equal(store.extracted('a').transcript, 'one', 'bad update keeps the old copy');
  assert.equal(store.extracted('c'), null, 'bad new file is skipped');
  assert.equal(backend.puts.length, 0);

  backend.getExtracted = original;
  await store.sync();
  assert.equal(store.extracted('a').transcript, 'half-written', 'retried next sync');
  assert.equal(store.extracted('c').transcript, 'bad');
});

test('settled waits until a save is in the local cache, outbox included', async () => {
  const { backend, cache, store } = await setup();
  backend.failing = true; // offline, so the outbox entry stays put
  store.save(item('a', T1)); // not awaited, as the app does
  await store.settled();
  assert.ok((await cache.get('items')).a, 'item cached');
  assert.deepEqual(await cache.get('outbox'), [{ type: 'item', id: 'a' }]);
});

test('settled also waits for a photo or recording saved with saveMedia', async () => {
  // A cache whose writes take real time, like IndexedDB.
  const inner = createMapCache();
  const later = () => new Promise((r) => setTimeout(r, 5));
  const cache = {
    ...inner,
    async set(k, v) { await later(); return inner.set(k, v); },
    async update(k, fn) { await later(); return inner.update(k, fn); },
  };
  const backend = createMemoryBackend();
  backend.failing = true;
  const store = createStore({ backend, cache });
  await store.load();
  const blob = { size: 3 };
  store.saveMedia('m1.jpg', blob); // not awaited
  await store.settled();
  assert.deepEqual(await inner.get('media:m1.jpg'), blob);
  assert.deepEqual(await inner.get('outbox'), [{ type: 'media', file: 'm1.jpg' }]);
});
