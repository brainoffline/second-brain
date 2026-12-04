// Local-first store. Every save lands in the local cache and an outbox
// first, so capture works with no network. sync() reconciles with the
// backend: the copy with the newer `updatedAt` always wins.

export function createMapCache() {
  const map = new Map();
  return {
    async get(key) { return map.has(key) ? structuredClone(map.get(key)) : undefined; },
    async set(key, value) { map.set(key, structuredClone(value)); },
    async delete(key) { map.delete(key); },
  };
}

const mediaKey = (file) => `media:${file}`;

export function createStore({ backend, cache }) {
  let records = {}; // id -> { item, etag }
  let outbox = []; // [{ type: 'item', id } | { type: 'media', file }]
  const listeners = new Set();
  let chain = Promise.resolve();

  const notify = () => listeners.forEach((fn) => fn());
  const persist = async () => {
    await cache.set('items', records);
    await cache.set('outbox', outbox);
  };
  const dequeue = (entry) => { outbox = outbox.filter((e) => e !== entry); };
  const isQueued = (id) => outbox.some((e) => e.type === 'item' && e.id === id);

  // Uploads one item. Returns false if the item was saved again while the
  // upload was in flight, in which case it is (still) queued for another go.
  async function push(id, etags) {
    const rec = records[id];
    const { etag } = await backend.putItem(rec.item);
    etags.set(id, etag);
    records[id].etag = etag;
    if (records[id] === rec) return true;
    if (!isQueued(id)) outbox.push({ type: 'item', id });
    return false;
  }

  async function runSync() {
    const result = { pulled: 0, pushed: 0, pending: 0 };
    try {
      const remote = await backend.listItems();
      const etags = new Map(remote.map((r) => [r.id, r.etag]));

      for (const entry of [...outbox]) {
        if (entry.type === 'media') {
          const blob = await cache.get(mediaKey(entry.file));
          if (blob !== undefined) {
            await backend.putMedia(entry.file, blob);
            await cache.delete(mediaKey(entry.file));
          }
          result.pushed += 1;
        } else {
          const rec = records[entry.id];
          const remoteEtag = etags.get(entry.id);
          let settled = true;
          let remoteWins = false;
          if (remoteEtag && remoteEtag !== rec.etag) {
            const remoteItem = await backend.getItem(entry.id);
            if (records[entry.id] !== rec) continue; // saved again meanwhile; stays queued
            if (remoteItem.updatedAt > rec.item.updatedAt) {
              records[entry.id] = { item: remoteItem, etag: remoteEtag };
              result.pulled += 1;
              remoteWins = true;
            }
          }
          if (!remoteWins) {
            settled = await push(entry.id, etags);
            result.pushed += 1;
          }
          if (!settled) { await persist(); continue; }
        }
        dequeue(entry);
        await persist();
      }

      for (const { id } of remote) {
        const rec = records[id];
        const remoteEtag = etags.get(id);
        if (rec && rec.etag === remoteEtag) continue;
        if (isQueued(id)) continue; // a newer local save is waiting its turn
        const remoteItem = await backend.getItem(id);
        if (records[id] !== rec) continue; // saved locally meanwhile
        if (!rec || remoteItem.updatedAt > rec.item.updatedAt) {
          records[id] = { item: remoteItem, etag: remoteEtag };
          result.pulled += 1;
        } else if (remoteItem.updatedAt < rec.item.updatedAt) {
          await push(id, etags);
          result.pushed += 1;
        } else {
          rec.etag = remoteEtag;
        }
      }

      for (const id of Object.keys(records)) {
        if (!etags.has(id) && !isQueued(id)) {
          await push(id, etags);
          result.pushed += 1;
        }
      }
    } finally {
      await persist();
      result.pending = outbox.length;
      notify();
    }
    return result;
  }

  const store = {
    async load() {
      records = (await cache.get('items')) ?? {};
      outbox = (await cache.get('outbox')) ?? [];
      notify();
    },

    all() {
      return Object.values(records).map((rec) => rec.item);
    },

    get(id) {
      return records[id]?.item ?? null;
    },

    pending() {
      return outbox.length;
    },

    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    // Resolves once the item is stored locally and one sync attempt has
    // finished. The local update is synchronous, so callers need not await.
    async save(item) {
      records[item.id] = { item, etag: records[item.id]?.etag ?? null };
      if (!isQueued(item.id)) outbox.push({ type: 'item', id: item.id });
      notify();
      await persist();
      await store.sync().catch(() => {});
    },

    // Resolves as soon as the blob is stored locally; the upload runs in
    // the background so a slow network never holds up the capture.
    async saveMedia(file, blob) {
      await cache.set(mediaKey(file), blob);
      outbox.push({ type: 'media', file });
      notify();
      await persist();
      store.sync().catch(() => {});
    },

    async mediaUrl(file, toUrl) {
      const blob = await cache.get(mediaKey(file));
      if (blob !== undefined) return toUrl(blob);
      return backend.getMediaUrl(file);
    },

    sync() {
      const run = chain.then(runSync, runSync);
      chain = run.catch(() => {});
      return run;
    },
  };

  return store;
}
