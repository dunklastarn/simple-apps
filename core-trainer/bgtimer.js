/*
 * bgtimer.js — a background-reliable interval-timer engine.
 *
 * The problem: mobile browsers freeze JS timers (setInterval/rAF) when the tab is
 * backgrounded or the screen locks, so a timer that counts with setInterval drifts
 * or stalls, and audio cues are missed.
 *
 * The fix, in two parts:
 *  1. All state derives from the wall clock (Date.now). Whenever the page wakes, the
 *     current phase is recomputed from elapsed time — always exact, no drift, no
 *     replaying missed phases one tick at a time.
 *  2. Every beep for the whole remaining workout is scheduled up front on the Web
 *     Audio timeline (createAudio below). The audio thread renders those cues even
 *     while the main thread is frozen, so they fire at the right moments with the
 *     screen off. A very quiet 25 Hz Web Audio hum keeps the page counted as playing
 *     sound, so Chrome keeps it running (voice + dips) with the screen off.
 *     Web Audio mixes with other apps' audio; a short silent clip started just before
 *     each beep makes Android dip other audio for that moment only.
 *     Optional "screen-off mode" (palette.holdFocus) also loops a silent <audio>
 *     element with a media session, which Android won't freeze with the screen
 *     locked, but Android then lowers other apps' audio for the whole workout.
 *
 * The timer core (BGTimer) is pure and DOM-free so it can be unit-tested with a fake
 * clock. The audio scheduler (BGTimer.createAudio) is browser-only.
 */
(function (root) {
  'use strict';

  // phases: [{ name, sec, ... }]  (sec > 0, may be fractional)
  // opts:   { now?: () => ms, countdown?: number (beeps before each phase end, default 3) }
  function BGTimer(phases, opts) {
    opts = opts || {};
    var nowFn = opts.now || function () { return Date.now(); };
    var countdown = opts.countdown == null ? 3 : opts.countdown;

    var total = 0;
    for (var i = 0; i < phases.length; i++) total += phases[i].sec;

    var self = {
      phases: phases,
      total: total,
      startAt: 0,      // epoch ms when phase 0 begins
      paused: false,
      pausedAt: 0,
      started: false,
      done: false      // caller-owned flag (engine never reads it)
    };

    function effNow() { return self.paused ? self.pausedAt : nowFn(); }

    // Current state from an absolute time. Pure: same input → same output.
    self.stateAt = function (nowMs) {
      var e = (nowMs - self.startAt) / 1000;
      if (e < 0) e = 0;
      if (e >= total) {
        var lastP = phases[phases.length - 1];
        return { done: true, index: phases.length - 1, phase: lastP, elapsed: total,
                 phaseStart: total - (lastP ? lastP.sec : 0), leftExact: 0, left: 0,
                 frac: 0, remainingTotal: 0 };
      }
      var acc = 0, idx = 0;
      for (idx = 0; idx < phases.length; idx++) {
        if (e < acc + phases[idx].sec) break;
        acc += phases[idx].sec;
      }
      var ph = phases[idx];
      var leftExact = acc + ph.sec - e;
      return {
        done: false, index: idx, phase: ph, elapsed: e, phaseStart: acc,
        leftExact: leftExact, left: Math.max(0, Math.ceil(leftExact - 1e-6)),
        frac: leftExact / ph.sec, remainingTotal: total - e
      };
    };
    self.state = function () { return self.stateAt(effNow()); };

    // Every audio cue boundary after `fromMs`, as absolute epoch ms. 'count' = a
    // countdown blip, 'transition' = phase changeover, 'finish' = workout complete.
    self.cues = function (fromMs) {
      var out = [], acc = self.startAt;
      for (var i = 0; i < phases.length; i++) {
        var start = acc, end = acc + phases[i].sec * 1000;
        for (var k = countdown; k >= 1; k--) {
          var t = end - k * 1000;
          if (t > fromMs && t > start) out.push({ at: t, type: 'count' });
        }
        if (end > fromMs) out.push({ at: end, type: i === phases.length - 1 ? 'finish' : 'transition', index: i });
        acc = end;
      }
      return out;
    };

    self.start = function (atMs) {
      self.startAt = (atMs == null ? nowFn() : atMs);
      self.paused = false; self.started = true; self.done = false;
      return self;
    };
    self.pause = function () {
      if (self.started && !self.paused) { self.pausedAt = nowFn(); self.paused = true; }
      return self;
    };
    self.resume = function () {
      if (self.started && self.paused) { self.startAt += nowFn() - self.pausedAt; self.paused = false; }
      return self;
    };
    self.togglePause = function () { return self.paused ? self.resume() : self.pause(); };

    // End the current phase now: advance to the next boundary.
    self.skip = function () {
      var s = self.stateAt(effNow());
      if (s.done) return self;
      var remainingMs = (s.phaseStart + s.phase.sec - s.elapsed) * 1000;
      self.startAt -= remainingMs;
      return self;
    };
    // Restart the current phase from its beginning.
    self.restartPhase = function () {
      var s = self.stateAt(effNow());
      if (s.done) return self;
      self.startAt += (s.elapsed - s.phaseStart) * 1000;
      return self;
    };

    return self;
  }

  // ---- browser-only audio scheduler ----
  if (typeof window !== 'undefined') {
    BGTimer.createAudio = function (palette) {
      palette = palette || {};
      var AC = window.AudioContext || window.webkitAudioContext;
      var ac = null, silent = null, scheduled = [], mediaEl = null, silentUrl = null;
      var humGain = null, HUM_HIDDEN = 0.004, HUM_VISIBLE = 0.0006, lastCues = null;
      var duckEl = null, duckUrl = null, duckTimers = [];

      function ensure() {
        if (!AC) return null;
        if (!ac) { try { ac = new AC(); } catch (e) { return null; } }
        if (ac.state === 'suspended') { try { ac.resume(); } catch (e) {} }
        return ac;
      }
      // A 2s all-silence WAV, built once, for the keep-alive media element.
      function silentWav() {
        if (silentUrl) return silentUrl;
        var sr = 8000, n = sr * 2, len = 44 + n, b = new ArrayBuffer(len), v = new DataView(b);
        function w(o, s) { for (var i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); }
        w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVE'); w(12, 'fmt ');
        v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
        v.setUint32(24, sr, true); v.setUint32(28, sr, true); v.setUint16(32, 1, true);
        v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true);
        for (var i = 0; i < n; i++) v.setUint8(44 + i, 128);
        try { silentUrl = URL.createObjectURL(new Blob([b], { type: 'audio/wav' })); } catch (e) { silentUrl = null; }
        return silentUrl;
      }
      // Dips ease in and out: the music starts lowering LEAD ms before a sound and stays
      // down about TAIL ms after it, so cues don't slam the volume.
      var LEAD = 600, TAIL = 800, CLIP = 1.7;
      // A 1.7 s silent clip. Android treats short media as a brief interruption and lowers
      // other apps' audio only while it plays, so starting it just before each beep dips
      // the music for that moment and lets it come straight back.
      function duckWav() {
        if (duckUrl) return duckUrl;
        var sr = 8000, n = Math.round(sr * CLIP), b = new ArrayBuffer(44 + n), v = new DataView(b);
        function w(o, s) { for (var i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); }
        w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVE'); w(12, 'fmt ');
        v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
        v.setUint32(24, sr, true); v.setUint32(28, sr, true); v.setUint16(32, 1, true);
        v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true);
        for (var i = 0; i < n; i++) v.setUint8(44 + i, 128);
        try { duckUrl = URL.createObjectURL(new Blob([b], { type: 'audio/wav' })); } catch (e) { duckUrl = null; }
        return duckUrl;
      }
      function duckNow() {
        if (holding()) return; // screen-off mode already keeps music lowered
        try {
          if (!duckEl) { var u = duckWav(); if (!u) return; duckEl = new Audio(u); duckEl.loop = false; try { duckEl.setAttribute('playsinline', ''); } catch (e) {} }
          if (duckEl.loop) return; // a voice dip is already holding the music down
          duckEl.currentTime = 0; // restarting keeps one continuous dip across the 3-2-1 countdown
          var pr = duckEl.play(); if (pr && pr.catch) pr.catch(function () {});
        } catch (e) {}
      }
      // Speak with the same gentle dip: lower first, talk, then let the music back up a
      // moment after the voice ends.
      var speakTimer = null, speakSafety = null;
      function speak(text, rate, onDone) {
        var synth = window.speechSynthesis;
        if (!synth) return;
        try { synth.cancel(); } catch (e) {}
        clearTimeout(speakTimer); clearTimeout(speakSafety);
        function talk() {
          try {
            var u = new SpeechSynthesisUtterance(text);
            if (rate) u.rate = rate;
            u.onend = u.onerror = function () { endDip(); if (onDone) { var f = onDone; onDone = null; setTimeout(f, TAIL + 150); } };
            synth.speak(u); synth.resume();
          } catch (e) { endDip(); if (onDone) { var f = onDone; onDone = null; f(); } }
        }
        if (holding()) { talk(); return; }
        try {
          if (!duckEl) { var url = duckWav(); if (url) { duckEl = new Audio(url); try { duckEl.setAttribute('playsinline', ''); } catch (e) {} } }
          if (duckEl) { duckEl.loop = true; duckEl.currentTime = 0; var pr = duckEl.play(); if (pr && pr.catch) pr.catch(function () {}); }
        } catch (e) {}
        speakTimer = setTimeout(talk, LEAD - 150);
        speakSafety = setTimeout(function () { endDip(); if (onDone) { var f = onDone; onDone = null; f(); } }, 10000); // never hold the dip if the voice never reports back
      }
      function endDip() {
        clearTimeout(speakSafety);
        if (!duckEl || !duckEl.loop) return;
        try {
          duckEl.loop = false; // let the clip run out: music comes back ~TAIL ms later
          if (isFinite(duckEl.duration)) duckEl.currentTime = Math.max(0, duckEl.duration - TAIL / 1000);
        } catch (e) {}
      }
      function clearDucks() { for (var i = 0; i < duckTimers.length; i++) clearTimeout(duckTimers[i]); duckTimers = []; }
      // Dip other audio around each beep. Uses main-thread timers, so it works while the
      // page is awake; if the phone freezes the page, the beeps still play (undipped).
      function planDucks(cues) {
        clearDucks();
        var now = Date.now();
        for (var i = 0; i < cues.length; i++) {
          // with the screen off the browser only wakes timers about once a second, so
          // start the dip earlier to be sure it is down before the beep
          var lead = cues[i].at - now - (document.hidden ? 1300 : LEAD);
          if (lead < -200 || lead > 6 * 3600e3) continue;
          duckTimers.push(setTimeout(duckNow, Math.max(0, lead)));
        }
      }

      // Keep the audio clock running. By default only Web Audio is used: it does not
      // take audio focus, so other apps' music is not lowered (spoken cues duck it
      // briefly while they speak, then it comes back). With holdFocus on, a looping
      // silent <audio> element + media session is added as well: Android won't freeze
      // that with the screen locked, but it holds audio focus and keeps music lowered
      // until release().
      function holding() { return typeof palette.holdFocus === 'function' ? !!palette.holdFocus() : !!palette.holdFocus; }
      function keepAlive() {
        ensure();
        if (ac && !silent) {
          try {
            // A very quiet 25 Hz hum (below what phone speakers can reproduce). Chrome only
            // keeps a page running with the screen off while it is actually making sound;
            // pure silence counts as "not playing", so the page got frozen and the voice
            // and music dips stopped. Web Audio doesn't take audio focus, so music keeps
            // playing at full volume. Louder only while the screen is off.
            silent = ac.createOscillator(); silent.type = 'sine'; silent.frequency.value = 25;
            humGain = ac.createGain(); humGain.gain.value = document.hidden ? HUM_HIDDEN : HUM_VISIBLE;
            silent.connect(humGain).connect(ac.destination); silent.start();
          } catch (e) { silent = null; }
        }
        if (!holding()) {
          // A MUTED looping media element: muted players don't take audio focus (music
          // isn't lowered), but an active player is one more reason for the phone to
          // keep the page running with the screen off.
          try {
            if (!mediaEl) {
              var su = silentWav(); if (!su) throw 0;
              mediaEl = new Audio(su); mediaEl.loop = true;
              try { mediaEl.setAttribute('playsinline', ''); } catch (e) {}
            }
            mediaEl.muted = true;
            if (mediaEl.paused) { var pm = mediaEl.play(); if (pm && pm.catch) pm.catch(function () {}); }
          } catch (e) {}
          try { if (navigator.mediaSession) navigator.mediaSession.playbackState = 'none'; } catch (e) {}
          return;
        }
        if (mediaEl) mediaEl.muted = false;
        try {
          if (!mediaEl) {
            var url = silentWav();
            if (url) { mediaEl = new Audio(url); mediaEl.loop = true; try { mediaEl.setAttribute('playsinline', ''); } catch (e) {} }
          }
          if (mediaEl) { var pr = mediaEl.play(); if (pr && pr.catch) pr.catch(function () {}); }
          if (navigator.mediaSession) {
            try { if (window.MediaMetadata) navigator.mediaSession.metadata = new MediaMetadata({ title: palette.title || 'Timer', artist: 'Workout in progress' }); } catch (e) {}
            try { navigator.mediaSession.playbackState = 'playing'; } catch (e) {}
            ['play', 'pause', 'stop'].forEach(function (a) { try { navigator.mediaSession.setActionHandler(a, function () {}); } catch (e) {} });
          }
        } catch (e) {}
      }
      function clear() {
        clearDucks();
        for (var i = 0; i < scheduled.length; i++) {
          try { scheduled[i].stop(); } catch (e) {}
          try { scheduled[i].disconnect(); } catch (e) {}
        }
        scheduled = [];
      }
      function toneAt(audioTime, freq, dur, vol) {
        if (!ac) return;
        var t0 = Math.max(audioTime, ac.currentTime + 0.001);
        var o = ac.createOscillator(), g = ac.createGain();
        o.frequency.value = freq;
        o.connect(g); g.connect(ac.destination);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        o.start(t0); o.stop(t0 + dur + 0.03);
        scheduled.push(o);
      }
      // Pre-schedule EVERY beep for the whole workout onto the audio clock up front, so the
      // audio thread fires them at the right moment even while the main thread is frozen in
      // the background (that is why a 5-minute step's end beep is not missed).
      function schedule(cues) {
        ensure(); if (!ac) return;
        clear();
        lastCues = cues;
        planDucks(cues);
        var now = Date.now(), base = ac.currentTime;
        for (var i = 0; i < cues.length; i++) {
          var c = cues[i], at = base + (c.at - now) / 1000;
          if (at < ac.currentTime - 0.05) continue;
          if (c.type === 'count') toneAt(at, palette.count || 880, 0.12, 0.28);
          else if (c.type === 'transition') toneAt(at, palette.transition || 1320, 0.3, 0.32);
          else if (c.type === 'finish') {
            var mel = palette.finish || [523, 659, 784, 1047];
            for (var j = 0; j < mel.length; j++) toneAt(at + j * 0.14, mel[j], 0.42, 0.24);
          }
        }
      }
      // Screen on/off: raise the keep-alive hum while hidden, and re-plan the dips with
      // the right lead time for the new timer precision.
      document.addEventListener('visibilitychange', function () {
        if (humGain && ac) { try { humGain.gain.setTargetAtTime(document.hidden ? HUM_HIDDEN : HUM_VISIBLE, ac.currentTime, 0.05); } catch (e) {} }
        if (lastCues && silent) planDucks(lastCues);
      });
      // End of workout: let the finish melody ring out, say the closing line with the
      // usual gentle dip, then release everything so other audio comes fully back.
      var finishTimer = null;
      function finish(text, rate) {
        clearDucks(); clearTimeout(finishTimer);
        finishTimer = setTimeout(function () {
          if (text && window.speechSynthesis) speak(text, rate, release);
          else release();
        }, 650);
      }
      // Stop and unload a media element so the browser gives up audio focus for it.
      function unload(el) {
        if (!el) return;
        try { el.loop = false; el.pause(); } catch (e) {}
        try { el.removeAttribute('src'); el.load(); } catch (e) {}
      }
      // Release audio focus so other apps' audio recovers right away: stop the keep-alive
      // media element and silent loop, drop the media session, and suspend the context.
      function release() {
        clear();
        if (silent) { try { silent.stop(); } catch (e) {} try { silent.disconnect(); } catch (e) {} silent = null; humGain = null; }
        lastCues = null;
        unload(mediaEl); mediaEl = null;
        clearTimeout(speakTimer); clearTimeout(speakSafety); clearTimeout(finishTimer);
        unload(duckEl); duckEl = null;
        try { if (navigator.mediaSession) navigator.mediaSession.playbackState = 'none'; } catch (e) {}
        if (ac && ac.state === 'running') { try { ac.suspend(); } catch (e) {} }
      }

      return {
        ensure: ensure, keepAlive: keepAlive, release: release, clear: clear, schedule: schedule, speak: speak, finish: finish,
        get ctx() { return ac; }
      };
    };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = BGTimer;
  else root.BGTimer = BGTimer;
})(typeof self !== 'undefined' ? self : this);
