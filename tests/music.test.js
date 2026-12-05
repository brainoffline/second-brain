import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createMusicLibrary, isAudio, toTrack, sortTracks, makeQueue, currentTrack, nextInQueue, prevInQueue, setShuffle, REPEAT_NEXT,
} from '../js/music.js';

const GRAPH = 'https://graph.microsoft.com/v1.0';

function fakeFetch(routes) {
  const calls = [];
  const fetch = async (url, options = {}) => {
    calls.push({ url, ...options });
    const handler = routes.find((r) => r.match(url));
    if (!handler) throw new Error(`unexpected request: ${url}`);
    const { status = 200, body = {} } = handler.reply(url);
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  return { fetch, calls };
}

const lib = (routes) => {
  const { fetch, calls } = fakeFetch(routes);
  return { library: createMusicLibrary({ getToken: async () => 'TOKEN', fetch }), calls };
};

const parent = { parentReference: { driveId: 'D' } };
const song = (id, name, audio) => ({ id, name, file: { mimeType: 'audio/mpeg' }, ...parent, ...(audio ? { audio } : {}) });

test('recognises songs by tag, extension or type, never folders', () => {
  assert.ok(isAudio({ name: 'a.MP3' }));
  assert.ok(isAudio({ name: 'noext', file: { mimeType: 'audio/flac' } }));
  assert.ok(isAudio({ name: 'x.bin', audio: {} }));
  assert.ok(!isAudio({ name: 'cover.jpg', file: { mimeType: 'image/jpeg' } }));
  assert.ok(!isAudio({ name: 'Album.mp3', folder: { childCount: 3 } }));
});

test('track details come from the tags, falling back to the file name', () => {
  const t = toTrack(song('1', '01 Song.mp3', { title: 'Song', artist: 'Band', album: 'LP', track: 1, duration: 185400 }));
  assert.deepEqual(t, { id: '1', driveId: 'D', name: '01 Song.mp3', title: 'Song', artist: 'Band', album: 'LP', number: 1, duration: 185 });
  assert.equal(toTrack(song('2', 'Loose track.m4a')).title, 'Loose track');
});

test('albums sort by track number, other files by natural name order', () => {
  const album = [2, 10, 1].map((n) => ({ ...toTrack(song(`a${n}`, `z${n}.mp3`, { album: 'LP', track: n })) }));
  assert.deepEqual(sortTracks(album).map((t) => t.number), [1, 2, 10]);
  const loose = ['b10.mp3', 'b2.mp3', 'a.mp3'].map((n, i) => toTrack(song(`${i}`, n)));
  assert.deepEqual(sortTracks(loose).map((t) => t.name), ['a.mp3', 'b2.mp3', 'b10.mp3']);
});

test('listFolder splits folders and songs, follows paging and sends the token', async () => {
  const { library, calls } = lib([
    {
      match: (url) => url.startsWith(`${GRAPH}/drives/D/items/F/children`),
      reply: () => ({ body: { value: [{ id: 'sub', name: 'Live', folder: { childCount: 4 }, ...parent }, song('s2', 'b.mp3')], '@odata.nextLink': 'https://graph.microsoft.com/next' } }),
    },
    { match: (url) => url === 'https://graph.microsoft.com/next', reply: () => ({ body: { value: [song('s1', 'a.mp3'), { id: 'j', name: 'cover.jpg', file: { mimeType: 'image/jpeg' }, ...parent }] } }) },
  ]);
  const { folders, tracks } = await library.listFolder({ driveId: 'D', id: 'F' });
  assert.deepEqual(folders, [{ driveId: 'D', id: 'sub', name: 'Live', count: 4 }]);
  assert.deepEqual(tracks.map((t) => t.id), ['s1', 's2']);
  assert.equal(calls[0].headers.Authorization, 'Bearer TOKEN');
});

test('the drive root is listed when no folder is given', async () => {
  const { library, calls } = lib([{ match: () => true, reply: () => ({ body: { value: [] } }) }]);
  await library.listFolder(null);
  assert.ok(calls[0].url.startsWith(`${GRAPH}/me/drive/root/children`));
});

test('allTracks walks into sub-folders', async () => {
  const { library } = lib([
    { match: (url) => url.includes('/items/top/children'), reply: () => ({ body: { value: [song('a', 'a.mp3'), { id: 'inner', name: 'In', folder: {}, ...parent }] } }) },
    { match: (url) => url.includes('/items/inner/children'), reply: () => ({ body: { value: [song('b', 'b.mp3')] } }) },
  ]);
  assert.deepEqual((await library.allTracks({ driveId: 'D', id: 'top' })).map((t) => t.id), ['a', 'b']);
});

test('streamUrl asks for a fresh link each time', async () => {
  let n = 0;
  const { library } = lib([{ match: (url) => url === `${GRAPH}/drives/D/items/s1`, reply: () => ({ body: { '@microsoft.graph.downloadUrl': `https://dl/${n += 1}` } }) }]);
  const t = { id: 's1', driveId: 'D' };
  assert.equal(await library.streamUrl(t), 'https://dl/1');
  assert.equal(await library.streamUrl(t), 'https://dl/2');
});

test('missing permission and expired sign-in are told apart', async () => {
  await assert.rejects(lib([{ match: () => true, reply: () => ({ status: 403 }) }]).library.listFolder(null), { code: 'scope' });
  await assert.rejects(lib([{ match: () => true, reply: () => ({ status: 401 }) }]).library.listFolder(null), { code: 'auth' });
});

const tracks = ['a', 'b', 'c'].map((id) => ({ id }));

test('queue plays in order, stops at the end, or wraps with repeat', () => {
  let q = makeQueue(tracks, { start: 1 });
  assert.equal(currentTrack(q).id, 'b');
  q = nextInQueue(q, { auto: true });
  assert.equal(currentTrack(q).id, 'c');
  assert.equal(nextInQueue(q, { auto: true }), null, 'stops after the last song');
  assert.equal(currentTrack(nextInQueue(q)).id, 'a', 'pressing next wraps round');
  assert.equal(currentTrack(nextInQueue({ ...q, repeat: 'all' }, { auto: true })).id, 'a');
  assert.equal(currentTrack(nextInQueue({ ...q, repeat: 'one' }, { auto: true })).id, 'c');
  assert.equal(currentTrack(prevInQueue(makeQueue(tracks))).id, 'a', 'previous at the start stays');
});

test('shuffle keeps the playing song first and covers every song once', () => {
  const many = Array.from({ length: 20 }, (_, i) => ({ id: `t${i}` }));
  let q = makeQueue(many, { start: 7, shuffle: true });
  assert.equal(currentTrack(q).id, 't7');
  assert.equal(new Set(q.order).size, 20);
  q = setShuffle({ ...q, at: 3 }, false);
  assert.equal(currentTrack(q).id, many[q.order[q.at]].id);
  assert.deepEqual(q.order, many.map((_, i) => i));
  assert.equal(REPEAT_NEXT.off, 'all');
  assert.equal(makeQueue([], { shuffle: true }).order.length, 0);
});
