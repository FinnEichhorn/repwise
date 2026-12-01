// Service worker template. The build (vite.config.ts) replaces the two
// placeholders below and writes the result to dist/sw.js.
// Strategy: precache the whole app on install and serve it cache-first, so it
// opens instantly with no signal in the gym. A new deploy installs alongside
// the running version and waits; the page tells it to take over (SKIP_WAITING)
// and then reloads, so a page never mixes files from two versions.

const VERSION = '__VERSION__';
const PRECACHE = __PRECACHE__;
const CACHE = `repwise-${VERSION}`;
// Caches from before the app was renamed, removed on activation.
const OLD_PREFIXES = ['repwise-', 'ratchet-'];
const INDEX_URL = new URL('./index.html', self.location).href;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE.map((path) => new URL(path, self.location).href))),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE && OLD_PREFIXES.some((p) => key.startsWith(p))).map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  if (new URL(request.url).origin !== self.location.origin) return;

  // The app uses #hash routes, so every page load is index.html.
  const lookup = request.mode === 'navigate' ? INDEX_URL : request;
  // ignoreVary: hosts may send "Vary: Origin", and module scripts carry an
  // Origin header that the install-time fetch didn't, which would miss.
  event.respondWith(
    caches.open(CACHE).then((cache) =>
      cache.match(lookup, { ignoreSearch: true, ignoreVary: true }).then((hit) => hit ?? fetch(request)),
    ),
  );
});
