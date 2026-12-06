// Local-first store. Every save lands in the local cache and an outbox
// first, so capture works with no network. sync() reconciles with the
// backend: the copy with the newer `updatedAt` always wins.

export function createMapCache() {
  const map = new Map();
  return {
    async get(key) { return map.has(key) ? structuredClone(map.get(key)) : undefined; },
    async set(key, value) { map.set(key, structuredClone(value)); },
    async delete(key) { map.delete(key); },
    // Read-modify-write as one step, so two tabs cannot interleave.
    async update(key, fn) {
      const next = fn(map.has(key) ? structuredClone(map.get(key)) : undefined);
      map.set(key, structuredClone(next));
      return structuredClone(next);
    },
  };
}

const entryKey = (e) => (e.type === 'media' ? `media:${e.file}` : `item:${e.id}`);
const newer = (x, y) => (x.item.updatedAt ?? '') > (y.item.updatedAt ?? '');

const mediaKey = (file) => `media:${file}`;

// announce(): called after each write, so other open tabs can refresh().
export function createStore({ backend, cache, announce = () => {} }) {
  let records = {}; // id -> { item, etag }
  let extractedRecords = {}; // id -> { record, etag }; read-only, written by the Mac job
  let saving = Promise.resolve(); // the local writes of saves so far
  let outbox = []; // [{ type: 'item', id } | { type: 'media', file }]
  const listeners = new Set();
  let chain = Promise.resolve();

  let finished = new Set(); // outbox entries this tab settled since its last write

  const notify = () => listeners.forEach((fn) => fn());

  // Another tab may have written since we last read. Take whatever it has
  // that is newer than ours; never replace our record when ours wins, so
  // the identity checks in sync() keep working.
  function adoptItems(stored) {
    let changed = false;
    for (const [id, theirs] of Object.entries(stored ?? {})) {
      const ours = records[id];
      if (!ours || newer(theirs, ours)) {
        records[id] = theirs;
        changed = true;
      } else if (!ours.etag && theirs.etag && theirs.item.updatedAt === ours.item.updatedAt) {
        ours.etag = theirs.etag;
      }
    }
    return changed;
  }

  function adoptOutbox(stored) {
    const have = new Set(outbox.map(entryKey));
    let changed = false;
    for (const e of stored ?? []) {
      const key = entryKey(e);
      if (!have.has(key) && !finished.has(key)) {
        outbox.push(e);
        have.add(key);
        changed = true;
      }
    }
    return changed;
  }

  // Merge into what is stored instead of writing our copy over it.
  const persist = async () => {
    let changed = false;
    const done = finished;
    finished = new Set();
    await cache.update('items', (stored) => {
      changed = adoptItems(stored) || changed;
      return { ...stored, ...records };
    });
    await cache.update('outbox', (stored) => {
      const before = new Set(outbox.map(entryKey));
      const keep = (stored ?? []).filter((e) => !done.has(entryKey(e)) && !before.has(entryKey(e)));
      for (const e of keep) { outbox.push(e); changed = true; }
      return outbox;
    });
    announce();
    if (changed) notify();
  };
  const dequeue = (entry) => {
    outbox = outbox.filter((e) => e !== entry);
    finished.add(entryKey(entry));
  };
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

  // Pull extracted text after the items. Never pushed, never queued. A
  // failure keeps the old cache rather than failing the item sync.
  async function pullExtracted() {
    try {
      const remote = await backend.listExtracted();
      const next = {};
      let changed = false;
      for (const { id, etag } of remote) {
        const have = extractedRecords[id];
        if (have && have.etag === etag) {
          next[id] = have;
          continue;
        }
        // One bad or half-written file must not stop the rest: keep the
        // copy we had (it is retried next sync, its etag being stale) or skip it.
        try {
          const record = await backend.getExtracted(id);
          if (!record || typeof record !== 'object') throw new Error('not a record');
          next[id] = { record, etag };
          changed = true;
        } catch {
          if (have) next[id] = have;
        }
      }
      if (Object.keys(extractedRecords).some((id) => !next[id])) changed = true;
      if (!changed) return;
      extractedRecords = next;
      await cache.set('extracted', extractedRecords);
      notify();
    } catch {
      // keep what we have
    }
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

      await pullExtracted();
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
      extractedRecords = (await cache.get('extracted')) ?? {};
      notify();
    },

    // Pick up what other tabs have saved.
    async refresh() {
      const itemsChanged = adoptItems(await cache.get('items'));
      const outboxChanged = adoptOutbox(await cache.get('outbox'));
      if (itemsChanged || outboxChanged) notify();
    },

    all() {
      return Object.values(records).map((rec) => rec.item);
    },

    get(id) {
      return records[id]?.item ?? null;
    },

    extracted(id) {
      return extractedRecords[id]?.record ?? null;
    },

    allExtracted() {
      return new Map(Object.entries(extractedRecords).map(([id, rec]) => [id, rec.record]));
    },

    pending() {
      return outbox.length;
    },

    // Resolves once every save made so far is in the local cache (items and
    // outbox), e.g. before the page is about to be navigated away.
    async settled() {
      await saving;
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
      const written = persist();
      saving = saving.then(() => written).catch(() => {});
      await written;
      await store.sync().catch(() => {});
    },

    // Resolves as soon as the blob is stored locally; the upload runs in
    // the background so a slow network never holds up the capture.
    async saveMedia(file, blob) {
      const written = (async () => {
        await cache.set(mediaKey(file), blob);
        outbox.push({ type: 'media', file });
        notify();
        await persist();
      })();
      saving = saving.then(() => written).catch(() => {});
      await written;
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
