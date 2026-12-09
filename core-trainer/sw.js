/*
 * Service worker: network first for pages and code, so a fresh open always gets the
 * latest version (4 s timeout), falling back to the cache when offline. Icons are
 * cache-first. New versions take over right away.
 */
var CACHE = 'core-trainer-v13';
var FILES = ['./', './index.html', './editor.html', './figure.js', './bgtimer.js', './update.js', './manifest.json',
             './icon-192.png', './icon-512.png', './icon-maskable.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('message', function (e) {
  if (e.data === 'skipWaiting') self.skipWaiting();
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.map(function (k) { return k === CACHE ? null : caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
function fromNetwork(req, cache) {
  return new Promise(function (resolve, reject) {
    var t = setTimeout(function () { reject(new Error('timeout')); }, 4000);
    fetch(req, { cache: 'no-cache' }).then(function (res) {
      clearTimeout(t);
      if (res && res.ok && res.type === 'basic') cache.put(req, res.clone());
      resolve(res);
    }, function (err) { clearTimeout(t); reject(err); });
  });
}
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  var url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(function (cache) {
    if (/\.png$/.test(url.pathname)) {
      return cache.match(e.request, { ignoreSearch: true }).then(function (hit) { return hit || fetch(e.request); });
    }
    return fromNetwork(e.request, cache).catch(function () {
      return cache.match(e.request, { ignoreSearch: true }).then(function (hit) { return hit || fetch(e.request); });
    });
  }));
});
