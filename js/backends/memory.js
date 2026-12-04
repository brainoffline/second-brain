// In-memory backend used by tests. `failing` makes every call reject;
// `failAfterPuts` lets that many putItem calls succeed, then rejects.

export function createMemoryBackend() {
  const items = new Map();
  let counter = 0;

  const backend = {
    failing: false,
    failAfterPuts: null,
    puts: [],
    media: {},
    gate: null, // a promise every call waits on, to simulate a stalled network
    beforePut: null,
    beforeGet: null,

    async listItems() {
      await check();
      return [...items.entries()].map(([id, rec]) => ({ id, etag: rec.etag }));
    },
    async getItem(id) {
      await check();
      await backend.beforeGet?.(id);
      return structuredClone(items.get(id).item);
    },
    async putItem(item) {
      await check();
      await backend.beforePut?.(item);
      if (backend.failAfterPuts !== null) {
        if (backend.failAfterPuts <= 0) throw new Error('backend unavailable');
        backend.failAfterPuts -= 1;
      }
      const etag = `e${++counter}`;
      items.set(item.id, { item: structuredClone(item), etag });
      backend.puts.push(structuredClone(item));
      return { etag };
    },
    async putMedia(file, blob) {
      await check();
      backend.media[file] = blob;
    },
    async getMediaUrl(file) {
      await check();
      return `memory://${file}`;
    },
  };

  async function check() {
    if (backend.gate) await backend.gate;
    if (backend.failing) throw new Error('backend unavailable');
  }

  return backend;
}
