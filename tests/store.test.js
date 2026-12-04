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
