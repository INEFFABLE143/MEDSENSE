/* Med Sense backdrop: drifting cells and capsules, plus a heartbeat line. */
(function () {
  "use strict";
  var c = document.createElement("canvas"); c.className = "ms-stage"; c.setAttribute("aria-hidden", "true");
  var x = c.getContext("2d"), reduce = matchMedia("(prefers-reduced-motion: reduce)").matches, W, H, last = 0;
  var beat = "l90 0 8-10 8 10 10 0 7 14 11-58 11 70 8-26 14 0 ", d = "M0 62 ";
  for (var i = 0; i < 4; i++) d += beat + "l133 0 ";
  document.body.insertAdjacentHTML("afterbegin", '<svg class="ms-ecg" viewBox="0 0 1200 90" preserveAspectRatio="none" aria-hidden="true"><path d="' + d + '"/></svg>');
  document.body.prepend(c);
  /* x, y (fractions), size, kind (0 cell, 1 capsule), blur */
  var items = [[.04,.16,70,0,2],[.93,.09,46,0,1],[.88,.72,90,0,5],[.1,.8,44,0,3],[.6,.04,22,0,3],[.96,.4,20,0,1],
    [.08,.44,24,1,0],[.82,.24,20,1,1],[.2,.06,16,1,2],[.92,.56,26,1,0],[.3,.9,18,1,3],[.7,.88,22,1,1]];
  function sprite(r, kind, blur) {
    var s = document.createElement("canvas"), p = r * 2.6 + blur * 4; s.width = s.height = p * 2;
    var g = s.getContext("2d"); g.translate(p, p); if (blur) g.filter = "blur(" + blur + "px)";
    var f = g.createRadialGradient(-r * .4, -r * .4, r * .1, 0, 0, r * 1.2);
    f.addColorStop(0, "#8ff0e0"); f.addColorStop(.45, "#178b86"); f.addColorStop(1, "#05343f");
    g.fillStyle = f; g.shadowColor = "#37e6c0"; g.shadowBlur = 18;
    g.beginPath();
    if (!kind) {
      g.arc(0, 0, r, 0, 7); g.fill(); g.shadowBlur = 0; g.fillStyle = "rgba(160,255,240,.35)";
      for (var i = 1; i < 90; i++) { var a = i * 2.4, q = Math.sqrt(i / 90) * r * .92; g.beginPath(); g.arc(Math.cos(a) * q, Math.sin(a) * q, r * .045, 0, 7); g.fill(); }
    } else {
      var w = r * 2.6; g.moveTo(-w / 2 + r / 2, -r / 2); g.arc(w / 2 - r / 2, 0, r / 2, -Math.PI / 2, Math.PI / 2); g.arc(-w / 2 + r / 2, 0, r / 2, Math.PI / 2, -Math.PI / 2); g.fill();
      g.shadowBlur = 0; g.clip(); g.fillStyle = "rgba(225,255,250,.6)"; g.fillRect(0, -r, w, r * 2);
    }
    return s;
  }
  items.forEach(function (t, i) { t.s = sprite(t[2], t[3], t[4]); t.a = i * 1.7; });
  function draw(ms) {
    var bg = x.createRadialGradient(W * .85, 0, 0, W * .6, H * .4, Math.max(W, H));
    bg.addColorStop(0, "#139a8d"); bg.addColorStop(.3, "#07545a"); bg.addColorStop(1, "#021a26");
    x.fillStyle = bg; x.fillRect(0, 0, W, H);
    var k = W < 700 ? .6 : 1;
    items.forEach(function (t) {
      x.save(); x.translate(t[0] * W + Math.sin(ms / 5000 + t.a) * 12, t[1] * H + Math.cos(ms / 4000 + t.a) * 18);
      if (t[3]) x.rotate(t.a + ms / 14000);
      x.globalAlpha = .75; x.drawImage(t.s, -t.s.width / 2 * k, -t.s.height / 2 * k, t.s.width * k, t.s.height * k); x.restore();
    });
  }
  function size() { W = c.width = innerWidth; H = c.height = innerHeight; draw(last); }
  addEventListener("resize", size); size();
  if (!reduce) (function loop(ms) {
    if (ms - last > 33 && document.documentElement.getAttribute("data-theme") === "dark") { last = ms; draw(ms); }
    requestAnimationFrame(loop);
  })(0);
})();
