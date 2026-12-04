// Tiny key-value wrapper over IndexedDB. Values may be Blobs.

function open(name) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('kv');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function createIdbCache(name) {
  const ready = open(name);
  const run = async (mode, fn) => {
    const db = await ready;
    return new Promise((resolve, reject) => {
      const tx = db.transaction('kv', mode);
      const request = fn(tx.objectStore('kv'));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  };
  return {
    get: (key) => run('readonly', (kv) => kv.get(key)),
    set: (key, value) => run('readwrite', (kv) => kv.put(value, key)),
    delete: (key) => run('readwrite', (kv) => kv.delete(key)),
  };
}
