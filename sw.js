// Lets the page open with no network. Network first (so updates arrive as
// soon as there is a connection), with a short wait before falling back to
// the saved copy on a bad connection.

const CACHE = 'secondbrain-shell-v29';
const WAIT_MS = 4000;
const SHELL = [
  './', 'index.html', 'styles.css', 'icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest',
  'js/art.js', 'js/bank.js', 'js/auth-google.js', 'js/auth-ms.js', 'js/backends/local.js', 'js/backends/memory.js', 'js/backends/onedrive.js',
  'js/capture.js', 'js/checkin.js', 'js/celebrate/anims/_fade.js', 'js/celebrate/anims/_stage.js', 'js/celebrate/anims/balloon.js',
  'js/celebrate/anims/basketball.js', 'js/celebrate/anims/bowling.js', 'js/celebrate/anims/bubbles.js',
  'js/celebrate/anims/butterfly.js', 'js/celebrate/anims/confetti.js', 'js/celebrate/anims/dandelion.js',
  'js/celebrate/anims/disco.js', 'js/celebrate/anims/dominoes.js', 'js/celebrate/anims/fireworks.js',
  'js/celebrate/anims/fish.js', 'js/celebrate/anims/fling.js', 'js/celebrate/anims/flower.js', 'js/celebrate/anims/gift.js',
  'js/celebrate/anims/golf.js', 'js/celebrate/anims/index.js', 'js/celebrate/anims/kite.js', 'js/celebrate/anims/origami.js',
  'js/celebrate/anims/paint.js', 'js/celebrate/anims/paper-plane.js', 'js/celebrate/anims/pinball.js',
  'js/celebrate/anims/popcorn.js', 'js/celebrate/anims/puzzle.js', 'js/celebrate/anims/rabbit.js',
  'js/celebrate/anims/rainbow.js', 'js/celebrate/anims/rocket.js', 'js/celebrate/anims/shooting-star.js',
  'js/celebrate/anims/slot.js', 'js/celebrate/anims/snow-globe.js', 'js/celebrate/anims/stamp.js', 'js/celebrate/anims/tree.js',
  'js/celebrate/anims/unicorn.js', 'js/celebrate/anims/wave.js', 'js/celebrate/anims/whale.js', 'js/celebrate/bag.js',
  'js/celebrate/index.js', 'js/config.js', 'js/contexts.js', 'js/gcal.js', 'js/grid.js', 'js/idb.js', 'js/ideas.js', 'js/image-edit.js',
  'js/ink-editor.js', 'js/ink.js', 'js/menu.js', 'js/me.js', 'js/strengths.js', 'js/inspiration-seed.js', 'js/main.js', 'js/migrate.js', 'js/model.js', 'js/music.js',
  'js/page-art.js', 'js/page.js', 'js/player.js', 'js/lowday.js', 'js/projects.js', 'js/search.js', 'js/stop.js', 'js/store.js', 'js/tasks.js', 'js/views.js',
  'js/views/bank.js', 'js/views/checkin.js', 'js/views/compose.js', 'js/views/me.js', 'js/views/grid-drag.js', 'js/views/ideas.js', 'js/views/menu.js', 'js/views/process.js', 'js/views/projects.js', 'js/views/search.js', 'js/views/stop.js', 'js/views/strengths.js',
  'js/views/task-fields.js', 'js/views/tasks.js', 'js/views/viewer.js', 'js/waiting.js', 'js/wins.js',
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
