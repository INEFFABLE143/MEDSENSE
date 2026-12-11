/* Med Sense — short “ting” sound for reminders / in-app alerts.
   Uses Web Audio API (no audio file needed). Safe to call many times. */
window.MSTing = (function () {
  var ctx = null;
  function ac() {
    if (ctx) return ctx;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    return ctx;
  }
  /** Play a bright two-note ting (~0.35s). Resolves when done or immediately if blocked. */
  function play() {
    try {
      var c = ac();
      if (!c) return Promise.resolve();
      if (c.state === "suspended") c.resume();
      var now = c.currentTime;
      function tone(freq, start, dur, gain) {
        var o = c.createOscillator();
        var g = c.createGain();
        o.type = "sine";
        o.frequency.value = freq;
        g.gain.setValueAtTime(0.0001, start);
        g.gain.exponentialRampToValueAtTime(gain, start + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
        o.connect(g);
        g.connect(c.destination);
        o.start(start);
        o.stop(start + dur + 0.02);
      }
      // High “ting” + soft lower harmonic
      tone(1320, now, 0.18, 0.22);
      tone(1760, now + 0.08, 0.22, 0.12);
      return new Promise(function (res) { setTimeout(res, 400); });
    } catch (e) {
      return Promise.resolve();
    }
  }
  // Unlock audio on first user gesture (required on many mobile browsers)
  function unlock() {
    try {
      var c = ac();
      if (!c) return;
      if (c.state === "suspended") c.resume();
      var o = c.createOscillator();
      var g = c.createGain();
      g.gain.value = 0.0001;
      o.connect(g);
      g.connect(c.destination);
      o.start(0);
      o.stop(0.01);
    } catch (e) {}
  }
  ["pointerdown", "keydown", "touchstart"].forEach(function (ev) {
    window.addEventListener(ev, function once() {
      unlock();
      window.removeEventListener(ev, once, true);
    }, true);
  });
  // Play when the service worker asks (push arrived while a tab is open)
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("message", function (e) {
      if (e.data && e.data.type === "ms-ting") play();
    });
  }
  return { play: play, unlock: unlock };
})();
