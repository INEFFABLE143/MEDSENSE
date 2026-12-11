/* Med Sense — visual effects inspired by React Bits, rewritten in plain JS
   (the site is not a React app). Everything switches off for
   "reduce motion" users and nothing touches the medical content itself. */
(function () {
  "use strict";
  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var finePointer = matchMedia("(hover: hover) and (pointer: fine)").matches;
  var root = document.documentElement;
  var isDark = function () { return root.getAttribute("data-theme") === "dark"; };

  /* ---------- 1. Aurora hero background (WebGL shader) ---------- */
  function aurora(hero) {
    if (reduce || hero.querySelector(".fx-aurora")) return;
    var c = document.createElement("canvas");
    c.className = "fx-aurora"; c.setAttribute("aria-hidden", "true");
    var gl = c.getContext("webgl", { premultipliedAlpha: false, alpha: true, antialias: false });
    if (!gl) return;
    hero.insertBefore(c, hero.firstChild);
    var vs = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
    var fs = [
      "precision mediump float;uniform vec2 r;uniform float t;uniform vec3 c1,c2,c3;uniform vec2 m;",
      "float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}",
      "float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);",
      "return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}",
      "void main(){vec2 uv=gl_FragCoord.xy/r;float x=uv.x*3.+m.x*.6;",
      "float w=n(vec2(x+t*.12,t*.08))*.55+n(vec2(x*2.1-t*.09,t*.05))*.3;",
      "float band=smoothstep(.0,.55,uv.y-w*.55+.05)*smoothstep(1.05,.35,uv.y-w*.3);",
      "float g=n(vec2(uv.x*1.5-t*.05,uv.y+t*.03));",
      "vec3 col=mix(c1,c2,smoothstep(.2,.8,uv.x+g*.4));col=mix(col,c3,smoothstep(.55,1.,g));",
      "float a=band*(.55+.45*g)*(.6+.4*sin(t*.4+uv.x*4.));",
      "gl_FragColor=vec4(col*a,a*.9);}"
    ].join("");
    function sh(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; }
    var pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { c.remove(); return; }
    gl.useProgram(pr);
    var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(pr, "p"); gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    var U = {}; ["r", "t", "c1", "c2", "c3", "m"].forEach(function (k) { U[k] = gl.getUniformLocation(pr, k); });
    var mouse = [0, 0], target = [0, 0], visible = true, raf = 0, start = performance.now();
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    function size() {
      var w = hero.clientWidth, hh = hero.clientHeight;
      c.width = Math.max(1, w * dpr * .6) | 0; c.height = Math.max(1, hh * dpr * .6) | 0; // render small, scale up: cheap
      gl.viewport(0, 0, c.width, c.height);
    }
    function colors() {
      return isDark()
        ? [[.10, .65, .62], [.45, .35, .95], [.50, .95, .82]]   // teal → violet → mint
        : [[.50, .94, .82], [.20, .75, .70], [.75, .85, 1.0]];  // mint → teal → sky
    }
    function frame(now) {
      raf = 0;
      if (!visible || document.hidden) return;
      mouse[0] += (target[0] - mouse[0]) * .05; mouse[1] += (target[1] - mouse[1]) * .05;
      var col = colors();
      gl.uniform2f(U.r, c.width, c.height); gl.uniform1f(U.t, (now - start) / 1000);
      gl.uniform3fv(U.c1, col[0]); gl.uniform3fv(U.c2, col[1]); gl.uniform3fv(U.c3, col[2]);
      gl.uniform2f(U.m, mouse[0], mouse[1]);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      raf = requestAnimationFrame(frame);
    }
    function go() { if (!raf) raf = requestAnimationFrame(frame); }
    size(); c.classList.add("on");
    new ResizeObserver(size).observe(hero);
    new IntersectionObserver(function (e) { visible = e[0].isIntersecting; if (visible) go(); }).observe(hero);
    document.addEventListener("visibilitychange", go);
    if (finePointer) hero.addEventListener("pointermove", function (e) {
      var r = hero.getBoundingClientRect();
      target = [(e.clientX - r.left) / r.width - .5, (e.clientY - r.top) / r.height - .5];
    });
    go();
  }

  /* ---------- 2. Split text title + blur-in subtitle ---------- */
  function splitText(el) {
    if (reduce || !el || el.dataset.fx || el.children.length) return;
    var text = el.textContent; el.dataset.fx = "1";
    el.setAttribute("aria-label", text); el.classList.add("fx-split");
    el.innerHTML = Array.from(text).map(function (ch, i) {
      return ch === " " ? '<span class="sp" aria-hidden="true"> </span>'
        : '<span class="ch" aria-hidden="true" style="--i:' + i + '">' + ch.replace(/[&<>]/g, "") + "</span>";
    }).join("");
  }

  /* ---------- 3. Spotlight + tilt cards ---------- */
  var SPOT = ".card,.audience-card,.stat,.box,.seek-box";
  var TILT = ".audience-card,.stat";
  function enhanceCard(el) {
    if (el.dataset.fxc) return; el.dataset.fxc = "1";
    el.classList.add("fx-spot");
    if (!finePointer || reduce) return;
    var tilt = el.matches(TILT);
    if (tilt) el.classList.add("fx-tilt");
    el.addEventListener("pointermove", function (e) {
      var r = el.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      el.style.setProperty("--mx", x + "px"); el.style.setProperty("--my", y + "px");
      if (tilt) el.style.transform = "perspective(700px) rotateX(" + ((.5 - y / r.height) * 6).toFixed(2) +
        "deg) rotateY(" + ((x / r.width - .5) * 6).toFixed(2) + "deg) translateY(-2px)";
    });
    if (tilt) el.addEventListener("pointerleave", function () { el.style.transform = ""; });
  }

  /* ---------- 4. Fade-in on scroll (staggered) ---------- */
  var io = ("IntersectionObserver" in window && !reduce) ? new IntersectionObserver(function (entries) {
    var n = 0;
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      e.target.style.setProperty("--d", Math.min(n++ * 45, 360) + "ms");
      e.target.classList.add("shown"); io.unobserve(e.target);
    });
  }, { rootMargin: "0px 0px -5% 0px" }) : null;
  function fadeIn(el) {
    if (!io || el.dataset.fxi) return; el.dataset.fxi = "1";
    el.classList.add("fx-in"); io.observe(el);
  }

  /* ---------- 5. Count-up numbers in stat boxes ---------- */
  function countUp(el) {
    if (el.dataset.fxn) return; el.dataset.fxn = "1";
    var m = el.textContent.trim().match(/^([\d,]+)(\+?)$/);
    if (!m || reduce) return;
    var end = parseInt(m[1].replace(/,/g, ""), 10), suf = m[2], t0 = 0, dur = 1100;
    if (!end || end < 5) return;
    var fmt = function (v) { return v.toLocaleString("en-IN") + suf; };
    var final = el.textContent;
    el.textContent = fmt(0);
    function step(now) {
      if (!t0) t0 = now;
      var p = Math.min((now - t0) / dur, 1), e = 1 - Math.pow(1 - p, 3);
      el.textContent = p < 1 ? fmt(Math.round(end * e)) : final;
      if (p < 1) requestAnimationFrame(step);
    }
    var ob = new IntersectionObserver(function (en) { if (en[0].isIntersecting) { ob.disconnect(); requestAnimationFrame(step); } });
    ob.observe(el);
  }

  /* ---------- 6. Click sparks on buttons, links and cards ---------- */
  function sparks() {
    if (reduce) return;
    var cv = document.createElement("canvas"), ctx = cv.getContext("2d"), list = [], running = false;
    cv.className = "fx-spark-layer"; cv.setAttribute("aria-hidden", "true");
    document.body.appendChild(cv);
    function size() { cv.width = innerWidth; cv.height = innerHeight; }
    size(); addEventListener("resize", size);
    function loop(now) {
      ctx.clearRect(0, 0, cv.width, cv.height);
      list = list.filter(function (s) { return now - s.t < 420; });
      list.forEach(function (s) {
        var p = (now - s.t) / 420, e = p * (2 - p), d = e * 22, len = 9 * (1 - e);
        ctx.strokeStyle = s.col; ctx.lineWidth = 2; ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(s.x + Math.cos(s.a) * d, s.y + Math.sin(s.a) * d);
        ctx.lineTo(s.x + Math.cos(s.a) * (d + len), s.y + Math.sin(s.a) * (d + len));
        ctx.stroke();
      });
      if (list.length) requestAnimationFrame(loop); else running = false;
    }
    document.addEventListener("pointerdown", function (e) {
      if (!e.target.closest("a,button,.chip,.card,.audience-card")) return;
      var col = isDark() ? "#7ff0d0" : "#0f8a82", now = performance.now();
      for (var i = 0; i < 8; i++) list.push({ x: e.clientX, y: e.clientY, a: (Math.PI * 2 * i) / 8, t: now, col: col });
      if (!running) { running = true; requestAnimationFrame(loop); }
    }, { passive: true });
  }

  /* ---------- wire up (works with the hash-routed pages that re-render #app) ---------- */
  function scan(scope) {
    scope.querySelectorAll(SPOT).forEach(function (el) { enhanceCard(el); fadeIn(el); });
    scope.querySelectorAll(".stat b").forEach(countUp);
    scope.querySelectorAll(".tabs .chip").forEach(fadeIn);
  }
  function init() {
    var hero = document.querySelector(".hero");
    if (hero) {
      aurora(hero);
      splitText(hero.querySelector("h1"));
      var sub = hero.querySelector(".subtitle"); if (sub && !reduce) sub.classList.add("fx-blur");
    }
    scan(document);
    var pending = false;
    new MutationObserver(function () {
      if (pending) return; pending = true;
      requestAnimationFrame(function () { pending = false; scan(document); });
    }).observe(document.body, { childList: true, subtree: true });
    sparks();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
