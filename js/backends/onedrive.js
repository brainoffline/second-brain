// OneDrive backend over Microsoft Graph. Works only inside the app's own
// folder (special/approot), which is all the sign-in scope allows.

const ROOT = 'https://graph.microsoft.com/v1.0/me/drive/special/approot';

export function createOneDriveBackend({ getToken, fetch, dataPath }) {
  const itemPath = (id) => `${ROOT}:/${dataPath}/items/${encodeURIComponent(id)}.json`;
  const itemUrl = (id) => `${itemPath(id)}:/content`;
  const DOWNLOAD = '@microsoft.graph.downloadUrl';
  const downloadUrls = new Map(); // id -> short-lived link from the last listing
  const extractedUrls = new Map(); // id -> download link from the last extracted listing
  const mediaPath = (file) => `${ROOT}:/${dataPath}/media/${encodeURIComponent(file)}`;

  async function call(url, { method = 'GET', headers = {}, body, allow404 = false } = {}) {
    const token = await getToken();
    const response = await fetch(url, { method, headers: { Authorization: `Bearer ${token}`, ...headers }, body });
    if (response.status === 401) throw Object.assign(new Error('OneDrive sign-in expired'), { code: 'auth' });
    if (response.status === 404 && allow404) return null;
    if (!response.ok) throw new Error(`OneDrive request failed (${response.status})`);
    return response;
  }

  return {
    async listItems() {
      const found = [];
      let url = `${ROOT}:/${dataPath}/items:/children?$top=200`;
      while (url) {
        const response = await call(url, { allow404: true });
        if (!response) return [];
        const page = await response.json();
        for (const entry of page.value ?? []) {
          if (!entry.name.endsWith('.json')) continue;
          const id = entry.name.slice(0, -5);
          found.push({ id, etag: entry.eTag });
          if (entry[DOWNLOAD]) downloadUrls.set(id, entry[DOWNLOAD]);
        }
        url = page['@odata.nextLink'] ?? null;
      }
      return found;
    },

    // A browser cannot read `/content` with a bearer token (it redirects
    // across origins), so items are read through their download link.
    async getItem(id) {
      let url = downloadUrls.get(id);
      downloadUrls.delete(id);
      if (!url) url = (await (await call(itemPath(id))).json())[DOWNLOAD];
      const response = await fetch(url);
      if (!response.ok) throw new Error(`OneDrive download failed (${response.status})`);
      return response.json();
    },

    // Extracted text is written only by the Mac job; the app just reads it.
    async listExtracted() {
      const found = [];
      let url = `${ROOT}:/${dataPath}/extracted:/children?$top=200`;
      while (url) {
        const response = await call(url, { allow404: true });
        if (!response) return [];
        const page = await response.json();
        for (const entry of page.value ?? []) {
          if (!entry.name.endsWith('.json')) continue;
          const id = entry.name.slice(0, -5);
          found.push({ id, etag: entry.eTag });
          if (entry[DOWNLOAD]) extractedUrls.set(id, entry[DOWNLOAD]);
        }
        url = page['@odata.nextLink'] ?? null;
      }
      return found;
    },

    async getExtracted(id) {
      let url = extractedUrls.get(id);
      extractedUrls.delete(id);
      if (!url) {
        const meta = await call(`${ROOT}:/${dataPath}/extracted/${encodeURIComponent(id)}.json`);
        url = (await meta.json())[DOWNLOAD];
      }
      const response = await fetch(url);
      if (!response.ok) throw new Error(`OneDrive download failed (${response.status})`);
      return response.json();
    },

    async putItem(item) {
      const response = await call(itemUrl(item.id), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(item),
      });
      return { etag: (await response.json()).eTag };
    },

    async putMedia(file, blob) {
      await call(`${mediaPath(file)}:/content`, {
        method: 'PUT',
        headers: { 'Content-Type': blob?.type || 'application/octet-stream' },
        body: blob,
      });
    },

    async getMediaUrl(file) {
      const response = await call(mediaPath(file), { allow404: true });
      if (!response) return '';
      return (await response.json())[DOWNLOAD] ?? '';
    },
  };
}
