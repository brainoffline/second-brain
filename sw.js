// Lets the page open with no network. Network first (so updates arrive as
// soon as there is a connection), with a short wait before falling back to
// the saved copy on a bad connection.

const CACHE = 'secondbrain-shell-v13';
const WAIT_MS = 4000;
const SHELL = [
  './', 'index.html', 'styles.css', 'icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest',
  'js/main.js', 'js/config.js', 'js/model.js', 'js/store.js', 'js/idb.js', 'js/art.js',
  'js/views.js', 'js/capture.js', 'js/ink.js', 'js/ink-editor.js', 'js/page.js', 'js/page-art.js', 'js/inspiration-seed.js', 'js/music.js', 'js/player.js', 'js/gcal.js', 'js/auth-ms.js', 'js/auth-google.js',
  'js/backends/local.js', 'js/backends/onedrive.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cached = await caches.match(request, { ignoreSearch: true });
    const network = fetch(request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(request, copy));
      }
      return response;
    });
    if (!cached) return network;
    const timeout = new Promise((resolve) => setTimeout(() => resolve(cached), WAIT_MS));
    return Promise.race([network.catch(() => cached), timeout]);
  })());
});
