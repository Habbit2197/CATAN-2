/*
 * Offline copy of the game. The build replaces the two constants below with the list of
 * files in dist/ and a hash of their contents (see precache.ts).
 *
 * - Only files of this site are served from here: the online server is never intercepted.
 * - A new version installs in the background and waits until every tab is closed, or until
 *   the menu asks for it, so that it never swaps files in the middle of a match.
 */
const VERSION = '__VERSION__';
const PRECACHE = __PRECACHE__;

const PREFIX = 'obsidiana-';
const CACHE = PREFIX + VERSION;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' })))),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key.startsWith(PREFIX) && key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  const isPrecached = PRECACHE.includes(url.pathname);
  if (!isPrecached && request.mode !== 'navigate') return;

  // Any address of the app, such as an invitation (/?room=ABCD), opens the same page
  const key = isPrecached ? url.pathname : '/';
  event.respondWith(
    caches
      .open(CACHE)
      .then((cache) => cache.match(key))
      .then((cached) => cached ?? fetch(request)),
  );
});
