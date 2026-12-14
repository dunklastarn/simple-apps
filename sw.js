/*
 * Service worker for the Apps launcher: offline-first.
 *
 * Every file the app needs is downloaded when a version is installed, and pages are
 * always served from that saved copy, so the app opens instantly and works with no
 * signal at all. Updates: the phone re-checks this file each time the app is opened;
 * when CACHE changes, the new version downloads in full in the background and takes
 * over (update.js reloads once, never in the middle of a workout).
 * Bump CACHE on every deploy.
 */
var CACHE = 'apps-launcher-v1';
var PREFIX = 'apps-launcher-';
var FILES = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./icon-maskable.png", "./le/icon-192.png", "./core-trainer/icon-192.png", "./interval-timer/icon-192.png", "./water-sort/icon-192.png", "./update.js"];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    // cache: 'reload' skips the browser's HTTP cache so a new version never stores stale files
    return c.addAll(FILES.map(function (f) { return new Request(f, { cache: 'reload' }); }));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('message', function (e) { if (e.data === 'skipWaiting') self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.map(function (k) {
      return (k.indexOf(PREFIX) === 0 && k !== CACHE) ? caches.delete(k) : null;
    }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return;
  // only the launcher's own files; each app folder has its own worker
  var base = new URL('./', location.href).pathname, rel = url.pathname.slice(base.length);
  var mine = ['', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable.png', 'update.js',
              'le/icon-192.png', 'core-trainer/icon-192.png', 'interval-timer/icon-192.png', 'water-sort/icon-192.png'];
  if (url.pathname.indexOf(base) !== 0 || mine.indexOf(rel) < 0) return;
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(function (hit) {
    if (hit) return hit;
    return fetch(req).then(function (res) {
      if (res && res.ok && res.type === 'basic') { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }); }
      return res;
    }).catch(function () {
      // offline and not saved: for a page, fall back to the app's start page
      if (req.mode === 'navigate') return caches.match('./', { ignoreSearch: true });
      return Response.error();
    });
  }));
});
