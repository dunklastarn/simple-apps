/*
 * update.js — offline install + in-place updates (shared by every app; keep copies identical).
 *
 * - Registers the app's service worker, which saves everything the app needs so it
 *   works with no signal at all.
 * - Asks the browser to keep that saved data permanently (not cleared to free space).
 * - Checks for a new version every time the app is opened or brought back. A new
 *   version downloads in the background and takes over; the page reloads once to
 *   show it, but never in the middle of a workout (window.appBusy) — then a small
 *   "Updated — Reload" toast is shown instead.
 */
(function () {
  if (!('serviceWorker' in navigator) || location.protocol.indexOf('http') !== 0) return;

  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}

  function busy() { try { return typeof window.appBusy === 'function' && window.appBusy(); } catch (e) { return false; } }

  function toast() {
    if (document.getElementById('update-toast') || !document.body) return;
    var t = document.createElement('div');
    t.id = 'update-toast';
    t.style.cssText = 'position:fixed;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 16px);' +
      'transform:translateX(-50%);z-index:99999;display:flex;align-items:center;gap:12px;' +
      'background:#1c1c1e;color:#fff;padding:10px 12px 10px 18px;border-radius:16px;' +
      'font:500 15px system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;' +
      'box-shadow:0 10px 36px rgba(0,0,0,.4);max-width:calc(100vw - 32px)';
    var span = document.createElement('span'); span.textContent = 'Updated';
    var btn = document.createElement('button'); btn.textContent = 'Reload';
    btn.style.cssText = 'border:0;border-radius:11px;padding:9px 16px;font:inherit;font-weight:700;' +
      'background:#0a84ff;color:#fff;cursor:pointer';
    btn.onclick = function () { location.reload(); };
    t.appendChild(span); t.appendChild(btn);
    document.body.appendChild(t);
  }

  var hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(function (reg) {
    if (reg.waiting) reg.waiting.postMessage('skipWaiting'); // an update left over from last time
    // check again whenever the app comes back to the screen
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') { try { reg.update(); } catch (e) {} }
    });
  }).catch(function () {});

  // A new version took over: reload once to show it (not on the very first install,
  // and not in the middle of a workout).
  var reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', function () {
    if (reloaded || !hadController) { hadController = true; return; }
    if (busy()) { toast(); return; }
    reloaded = true; location.reload();
  });
})();
