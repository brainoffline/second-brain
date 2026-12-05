import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createOneDriveBackend } from '../js/backends/onedrive.js';

const ROOT = 'https://graph.microsoft.com/v1.0/me/drive/special/approot';

function fakeFetch(routes) {
  const calls = [];
  const fetch = async (url, options = {}) => {
    calls.push({ url, ...options });
    const handler = routes.find((r) => r.match(url, options));
    if (!handler) throw new Error(`unexpected request: ${options.method ?? 'GET'} ${url}`);
    const { status = 200, body = {} } = handler.reply(url, options);
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  return { fetch, calls };
}

const make = (routes) => {
  const { fetch, calls } = fakeFetch(routes);
  const backend = createOneDriveBackend({ getToken: async () => 'TOKEN', fetch, dataPath: 'data' });
  return { backend, calls };
};

test('listItems maps file names and etags, and follows nextLink', async () => {
  const { backend, calls } = make([
    {
      match: (url) => url.startsWith(`${ROOT}:/data/items:/children`),
      reply: () => ({ body: { value: [{ name: 'a.json', eTag: 'e1' }], '@odata.nextLink': 'https://graph.microsoft.com/next-page' } }),
    },
    {
      match: (url) => url === 'https://graph.microsoft.com/next-page',
      reply: () => ({ body: { value: [{ name: 'b.json', eTag: 'e2' }, { name: 'ignore.txt', eTag: 'e3' }] } }),
    },
  ]);
  assert.deepEqual(await backend.listItems(), [{ id: 'a', etag: 'e1' }, { id: 'b', etag: 'e2' }]);
  assert.equal(calls[0].headers.Authorization, 'Bearer TOKEN');
});

test('listItems on a missing folder is an empty list', async () => {
  const { backend } = make([{ match: () => true, reply: () => ({ status: 404 }) }]);
  assert.deepEqual(await backend.listItems(), []);
});

test('getItem reads through the download link, without the auth header', async () => {
  const { backend, calls } = make([
    { match: (url) => url === `${ROOT}:/data/items/a.json`, reply: () => ({ body: { '@microsoft.graph.downloadUrl': 'https://dl.example/a' } }) },
    { match: (url) => url === 'https://dl.example/a', reply: () => ({ body: { id: 'a', text: 'hi' } }) },
  ]);
  assert.deepEqual(await backend.getItem('a'), { id: 'a', text: 'hi' });
  assert.equal(calls[0].headers.Authorization, 'Bearer TOKEN');
  assert.equal(calls[1].headers?.Authorization, undefined);
});

test('getItem reuses the download link that came with the listing', async () => {
  const { backend, calls } = make([
    {
      match: (url) => url.startsWith(`${ROOT}:/data/items:/children`),
      reply: () => ({ body: { value: [{ name: 'a.json', eTag: 'e1', '@microsoft.graph.downloadUrl': 'https://dl.example/a' }] } }),
    },
    { match: (url) => url === 'https://dl.example/a', reply: () => ({ body: { id: 'a' } }) },
  ]);
  await backend.listItems();
  assert.deepEqual(await backend.getItem('a'), { id: 'a' });
  assert.equal(calls.length, 2);
});

test('putItem sends JSON with a bearer token and returns the etag', async () => {
  const { backend, calls } = make([{ match: () => true, reply: () => ({ status: 201, body: { eTag: 'e9' } }) }]);
  const result = await backend.putItem({ id: 'a', text: 'hi' });
  assert.deepEqual(result, { etag: 'e9' });
  assert.equal(calls[0].method, 'PUT');
  assert.equal(calls[0].url, `${ROOT}:/data/items/a.json:/content`);
  assert.equal(calls[0].headers.Authorization, 'Bearer TOKEN');
  assert.equal(calls[0].headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(calls[0].body), { id: 'a', text: 'hi' });
});

test('putMedia uploads the blob to the media folder', async () => {
  const { backend, calls } = make([{ match: () => true, reply: () => ({ status: 201 }) }]);
  await backend.putMedia('m1.png', 'BLOB');
  assert.equal(calls[0].method, 'PUT');
  assert.equal(calls[0].url, `${ROOT}:/data/media/m1.png:/content`);
  assert.equal(calls[0].body, 'BLOB');
});

test('getMediaUrl returns the download link', async () => {
  const { backend, calls } = make([
    { match: () => true, reply: () => ({ body: { '@microsoft.graph.downloadUrl': 'https://dl.example/m1' } }) },
  ]);
  assert.equal(await backend.getMediaUrl('m1.png'), 'https://dl.example/m1');
  assert.equal(calls[0].url, `${ROOT}:/data/media/m1.png`);
});

test('a 401 rejects with an auth code', async () => {
  const { backend } = make([{ match: () => true, reply: () => ({ status: 401 }) }]);
  await assert.rejects(backend.putItem({ id: 'a' }), (error) => error.code === 'auth');
  await assert.rejects(backend.listItems(), (error) => error.code === 'auth');
});

test('other failures reject without an auth code', async () => {
  const { backend } = make([{ match: () => true, reply: () => ({ status: 503 }) }]);
  await assert.rejects(backend.putItem({ id: 'a' }), (error) => error.code !== 'auth' && /503/.test(error.message));
});

test('listExtracted maps names and follows nextLink', async () => {
  const { backend } = make([
    {
      match: (url) => url.startsWith(`${ROOT}:/data/extracted:/children`),
      reply: () => ({ body: { value: [{ name: 'a.json', eTag: 'e1' }], '@odata.nextLink': 'https://graph.microsoft.com/next-extracted' } }),
    },
    {
      match: (url) => url === 'https://graph.microsoft.com/next-extracted',
      reply: () => ({ body: { value: [{ name: 'b.json', eTag: 'e2' }, { name: 'ignore.txt', eTag: 'e3' }] } }),
    },
  ]);
  assert.deepEqual(await backend.listExtracted(), [{ id: 'a', etag: 'e1' }, { id: 'b', etag: 'e2' }]);
});

test('listExtracted on a missing folder is empty', async () => {
  const { backend } = make([{ match: () => true, reply: () => ({ status: 404 }) }]);
  assert.deepEqual(await backend.listExtracted(), []);
});

test('getExtracted reads through the download link from the listing', async () => {
  const { backend, calls } = make([
    {
      match: (url) => url.startsWith(`${ROOT}:/data/extracted:/children`),
      reply: () => ({ body: { value: [{ name: 'a.json', eTag: 'e1', '@microsoft.graph.downloadUrl': 'https://dl.example/x' }] } }),
    },
    { match: (url) => url === 'https://dl.example/x', reply: () => ({ body: { itemId: 'a', status: 'done' } }) },
  ]);
  await backend.listExtracted();
  assert.deepEqual(await backend.getExtracted('a'), { itemId: 'a', status: 'done' });
  assert.equal(calls.length, 2);
});
