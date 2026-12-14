/*
 * Service worker for Le apps: offline-first.
 *
 * Every file the app needs is downloaded when a version is installed, and pages are
 * always served from that saved copy, so the app opens instantly and works with no
 * signal at all. Updates: the phone re-checks this file each time the app is opened;
 * when CACHE changes, the new version downloads in full in the background and takes
 * over (update.js reloads once, never in the middle of a workout).
 * Bump CACHE on every deploy.
 */
var CACHE = 'le-apps-v18';
var PREFIX = 'le-apps-';
var FILES = ['./', './index.html', './globe.html', './outline.html', './words.html', './flaggle.html', './flagcolors.html', './flagmatch.html', './elementle.html', './chain.html', './quordle.html', './bee.html',
             './common.css', './common.js', './bonus.js', './gate.js', './update.js', './vendor-d3geo.js',
             './data/countries.js', './data/words.js', './data/elements.js', './data/chain.js', './data/bee.js', './manifest.webmanifest', './icon-192.png', './icon-512.png',
             './icons/globe.svg', './icons/outline.svg', './icons/words.svg', './icons/flaggle.svg', './icons/flagcolors.svg', './icons/flagmatch.svg', './icons/elementle.svg', './icons/chain.svg', './icons/quordle.svg', './icons/bee.svg'];
// All flags, kept in their own cache that survives app updates (they rarely change).
var FLAGS_CACHE = 'le-apps-flags-v1';
var FLAGS = ["./flags/abw.svg","./flags/afg.svg","./flags/ago.svg","./flags/aia.svg","./flags/ala.svg","./flags/alb.svg","./flags/and.svg","./flags/are.svg","./flags/arg.svg","./flags/arm.svg","./flags/asm.svg","./flags/atg.svg","./flags/aus.svg","./flags/aut.svg","./flags/aze.svg","./flags/bdi.svg","./flags/bel.svg","./flags/ben.svg","./flags/bes.svg","./flags/bfa.svg","./flags/bgd.svg","./flags/bgr.svg","./flags/bhr.svg","./flags/bhs.svg","./flags/bih.svg","./flags/blm.svg","./flags/blr.svg","./flags/blz.svg","./flags/bmu.svg","./flags/bol.svg","./flags/bra.svg","./flags/brb.svg","./flags/brn.svg","./flags/btn.svg","./flags/bwa.svg","./flags/caf.svg","./flags/can.svg","./flags/cck.svg","./flags/che.svg","./flags/chl.svg","./flags/chn.svg","./flags/civ.svg","./flags/cmr.svg","./flags/cod.svg","./flags/cog.svg","./flags/cok.svg","./flags/col.svg","./flags/com.svg","./flags/cpv.svg","./flags/cri.svg","./flags/cub.svg","./flags/cuw.svg","./flags/cxr.svg","./flags/cym.svg","./flags/cyp.svg","./flags/cze.svg","./flags/deu.svg","./flags/dji.svg","./flags/dma.svg","./flags/dnk.svg","./flags/dom.svg","./flags/dza.svg","./flags/ecu.svg","./flags/egy.svg","./flags/eri.svg","./flags/esh.svg","./flags/esp.svg","./flags/est.svg","./flags/eth.svg","./flags/fin.svg","./flags/fji.svg","./flags/flk.svg","./flags/fra.svg","./flags/fro.svg","./flags/fsm.svg","./flags/gab.svg","./flags/gbr.svg","./flags/geo.svg","./flags/ggy.svg","./flags/gha.svg","./flags/gib.svg","./flags/gin.svg","./flags/glp.svg","./flags/gmb.svg","./flags/gnb.svg","./flags/gnq.svg","./flags/grc.svg","./flags/grd.svg","./flags/grl.svg","./flags/gtm.svg","./flags/guf.svg","./flags/gum.svg","./flags/guy.svg","./flags/hkg.svg","./flags/hnd.svg","./flags/hrv.svg","./flags/hti.svg","./flags/hun.svg","./flags/idn.svg","./flags/imn.svg","./flags/ind.svg","./flags/irl.svg","./flags/irn.svg","./flags/irq.svg","./flags/isl.svg","./flags/isr.svg","./flags/ita.svg","./flags/jam.svg","./flags/jey.svg","./flags/jor.svg","./flags/jpn.svg","./flags/kaz.svg","./flags/ken.svg","./flags/kgz.svg","./flags/khm.svg","./flags/kir.svg","./flags/kna.svg","./flags/kor.svg","./flags/kwt.svg","./flags/lao.svg","./flags/lbn.svg","./flags/lbr.svg","./flags/lby.svg","./flags/lca.svg","./flags/lie.svg","./flags/lka.svg","./flags/lso.svg","./flags/ltu.svg","./flags/lux.svg","./flags/lva.svg","./flags/mac.svg","./flags/maf.svg","./flags/mar.svg","./flags/mco.svg","./flags/mda.svg","./flags/mdg.svg","./flags/mdv.svg","./flags/mex.svg","./flags/mhl.svg","./flags/mkd.svg","./flags/mli.svg","./flags/mlt.svg","./flags/mmr.svg","./flags/mne.svg","./flags/mng.svg","./flags/mnp.svg","./flags/moz.svg","./flags/mrt.svg","./flags/msr.svg","./flags/mtq.svg","./flags/mus.svg","./flags/mwi.svg","./flags/mys.svg","./flags/myt.svg","./flags/nam.svg","./flags/ncl.svg","./flags/ner.svg","./flags/nfk.svg","./flags/nga.svg","./flags/nic.svg","./flags/niu.svg","./flags/nld.svg","./flags/nor.svg","./flags/npl.svg","./flags/nru.svg","./flags/nzl.svg","./flags/omn.svg","./flags/pak.svg","./flags/pan.svg","./flags/pcn.svg","./flags/per.svg","./flags/phl.svg","./flags/plw.svg","./flags/png.svg","./flags/pol.svg","./flags/pri.svg","./flags/prk.svg","./flags/prt.svg","./flags/pry.svg","./flags/pse.svg","./flags/pyf.svg","./flags/qat.svg","./flags/reu.svg","./flags/rou.svg","./flags/rus.svg","./flags/rwa.svg","./flags/sau.svg","./flags/sdn.svg","./flags/sen.svg","./flags/sgp.svg","./flags/shn.svg","./flags/slb.svg","./flags/sle.svg","./flags/slv.svg","./flags/smr.svg","./flags/som.svg","./flags/spm.svg","./flags/srb.svg","./flags/ssd.svg","./flags/stp.svg","./flags/sur.svg","./flags/svk.svg","./flags/svn.svg","./flags/swe.svg","./flags/swz.svg","./flags/sxm.svg","./flags/syc.svg","./flags/syr.svg","./flags/tca.svg","./flags/tcd.svg","./flags/tgo.svg","./flags/tha.svg","./flags/tjk.svg","./flags/tkl.svg","./flags/tkm.svg","./flags/tls.svg","./flags/ton.svg","./flags/tto.svg","./flags/tun.svg","./flags/tur.svg","./flags/tuv.svg","./flags/twn.svg","./flags/tza.svg","./flags/uga.svg","./flags/ukr.svg","./flags/ury.svg","./flags/usa.svg","./flags/uzb.svg","./flags/vat.svg","./flags/vct.svg","./flags/ven.svg","./flags/vgb.svg","./flags/vir.svg","./flags/vnm.svg","./flags/vut.svg","./flags/wlf.svg","./flags/wsm.svg","./flags/yem.svg","./flags/zaf.svg","./flags/zmb.svg","./flags/zwe.svg"];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    // cache: 'reload' skips the browser's HTTP cache so a new version never stores stale files
    return c.addAll(FILES.map(function (f) { return new Request(f, { cache: 'reload' }); }));
  }).then(function () {
    return caches.open(FLAGS_CACHE).then(function (c) {
      return c.keys().then(function (have) {
        if (have.length >= FLAGS.length) return; // already saved
        return c.addAll(FLAGS.map(function (f) { return new Request(f, { cache: 'reload' }); }));
      });
    });
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('message', function (e) { if (e.data === 'skipWaiting') self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.map(function (k) {
      return (k.indexOf(PREFIX) === 0 && k !== CACHE && k !== FLAGS_CACHE) ? caches.delete(k) : null;
    }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return;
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
