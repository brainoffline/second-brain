// Backend that keeps everything in this browser. Used until OneDrive
// sign-in is configured, so the page is usable straight away.

import { createIdbCache } from '../idb.js';

export function createLocalBackend(kv = createIdbCache('secondbrain-local')) {
  const index = async () => (await kv.get('index')) ?? {};
  return {
    async listItems() {
      return Object.entries(await index()).map(([id, etag]) => ({ id, etag }));
    },
    async getItem(id) {
      return kv.get(`item:${id}`);
    },
    // Extracted text comes from the Mac job via OneDrive; none exists locally.
    async listExtracted() {
      return [];
    },
    async getExtracted() {
      return null;
    },
    async putItem(item) {
      const etag = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      await kv.set(`item:${item.id}`, item);
      await kv.set('index', { ...(await index()), [item.id]: etag });
      return { etag };
    },
    async putMedia(file, blob) {
      await kv.set(`media:${file}`, blob);
    },
    async getMediaUrl(file) {
      const blob = await kv.get(`media:${file}`);
      return blob ? URL.createObjectURL(blob) : '';
    },
  };
}
