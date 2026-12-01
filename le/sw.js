/*
 * Service worker for the le apps: network-first for pages and code so updates
 * show up on the next open; works offline from the cache. Flags cached as shown.
 * Bump CACHE to ship an update.
 */
var CACHE = 'le-apps-v14';
var FILES = ['./', './index.html', './globe.html', './outline.html', './words.html', './flaggle.html', './flagcolors.html', './flagmatch.html', './elementle.html', './chain.html', './quordle.html', './bee.html',
             './common.css', './common.js', './bonus.js', './gate.js', './update.js', './vendor-d3geo.js',
             './data/countries.js', './data/words.js', './data/elements.js', './data/chain.js', './data/bee.js', './manifest.webmanifest', './icon-192.png', './icon-512.png',
             './icons/globe.svg', './icons/outline.svg', './icons/words.svg', './icons/flaggle.svg', './icons/flagcolors.svg', './icons/flagmatch.svg', './icons/elementle.svg', './icons/chain.svg', './icons/quordle.svg', './icons/bee.svg'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('message', function (e) {
  if (e.data === 'skipWaiting') self.skipWaiting();
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.map(function (k) { return k === CACHE || k.indexOf('le-apps-') !== 0 ? null : caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
// Pages, scripts, styles and data: network first (so a fresh open always gets the
// latest version), falling back to the cache when offline or slow. Flags and icons
// rarely change: cache first.
function fromNetwork(req, cache) {
  return new Promise(function (resolve, reject) {
    var t = setTimeout(function () { reject(new Error('timeout')); }, 4000);
    fetch(req, { cache: 'no-cache' }).then(function (res) {
      clearTimeout(t);
      if (res && res.ok && res.type === 'basic') cache.put(req, res.clone());
      resolve(res);
    }, function (e) { clearTimeout(t); reject(e); });
  });
}
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  var url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  var stable = /\/(flags|icons)\//.test(url.pathname) || /\.png$/.test(url.pathname);
  e.respondWith(caches.open(CACHE).then(function (cache) {
    if (stable) {
      return cache.match(e.request, { ignoreSearch: true }).then(function (hit) {
        return hit || fetch(e.request).then(function (res) {
          if (res && res.ok && res.type === 'basic') cache.put(e.request, res.clone());
          return res;
        });
      });
    }
    return fromNetwork(e.request, cache).catch(function () {
      return cache.match(e.request, { ignoreSearch: true }).then(function (hit) { return hit || fetch(e.request); });
    });
  }));
});
