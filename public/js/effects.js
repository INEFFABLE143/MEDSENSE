/* Med Sense — polished visual effects (vanilla JS)
   Inspired by modern motion libraries, rewritten for plain HTML.
   All effects respect prefers-reduced-motion and never alter medical content. */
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
      c.width = Math.max(1, w * dpr * .6) | 0; c.height = Math.max(1, hh * dpr * .6) | 0;
      gl.viewport(0, 0, c.width, c.height);
    }
    function colors() {
      if (isDark()) {
        gl.uniform3f(U.c1, 0.04, 0.22, 0.24); gl.uniform3f(U.c2, 0.06, 0.42, 0.40); gl.uniform3f(U.c3, 0.12, 0.55, 0.50);
      } else {
        gl.uniform3f(U.c1, 0.05, 0.28, 0.30); gl.uniform3f(U.c2, 0.08, 0.48, 0.45); gl.uniform3f(U.c3, 0.18, 0.62, 0.55);
      }
    }
    function draw(now) {
      if (!visible) { raf = 0; return; }
      var t = (now - start) / 1000;
      mouse[0] += (target[0] - mouse[0]) * 0.06;
      mouse[1] += (target[1] - mouse[1]) * 0.06;
      gl.uniform2f(U.r, c.width, c.height);
      gl.uniform1f(U.t, t);
      gl.uniform2f(U.m, mouse[0], mouse[1]);
      colors();
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      raf = requestAnimationFrame(draw);
    }
    size(); colors();
    c.classList.add("on");
    if (finePointer) {
      hero.addEventListener("pointermove", function (e) {
        var rect = hero.getBoundingClientRect();
        target[0] = (e.clientX - rect.left) / rect.width * 2 - 1;
        target[1] = 1 - (e.clientY - rect.top) / rect.height * 2;
      }, { passive: true });
    }
    var io = new IntersectionObserver(function (ents) {
      visible = ents[0].isIntersecting;
      if (visible && !raf) raf = requestAnimationFrame(draw);
    }, { threshold: 0.05 });
    io.observe(hero);
    addEventListener("resize", size);
    raf = requestAnimationFrame(draw);
  }

  /* ---------- 2. Split text animation for titles ---------- */
  function splitText(el) {
    if (!el || reduce || el.classList.contains("fx-split")) return;
    var text = el.textContent.trim();
    if (!text) return;
    el.classList.add("fx-split");
    el.setAttribute("aria-label", text);
    el.innerHTML = text.split("").map(function (ch, i) {
      if (ch === " ") return '<span class="sp">&nbsp;</span>';
      return '<span class="ch" style="--i:' + i + '">' + ch + "</span>";
    }).join("");
  }

  /* ---------- 3. Spotlight + gentle tilt on cards ---------- */
  var SPOT = ".card,.audience-card,.box,.ms-link,.stat,.tool-card,.lib-card";
  function enhanceCard(el) {
    if (el.__fx || reduce) return;
    el.__fx = true;
    el.classList.add("fx-spot");
    if (true) return; /* tilt off: it repainted cards on every mouse move */
    el.classList.add("fx-tilt");
    var rect, mx = 0.5, my = 0.5;
    function onMove(e) {
      rect = el.getBoundingClientRect();
      mx = (e.clientX - rect.left) / rect.width;
      my = (e.clientY - rect.top) / rect.height;
      el.style.setProperty("--mx", (mx * 100) + "%");
      el.style.setProperty("--my", (my * 100) + "%");
      var rx = (my - 0.5) * -6;
      var ry = (mx - 0.5) * 6;
      el.style.transform = "perspective(800px) rotateX(" + rx + "deg) rotateY(" + ry + "deg) translateZ(0)";
    }
    function onLeave() {
      el.style.transform = "";
      el.style.setProperty("--mx", "50%");
      el.style.setProperty("--my", "50%");
    }
    el.addEventListener("pointermove", onMove, { passive: true });
    el.addEventListener("pointerleave", onLeave);
  }

  /* ---------- 4. Fade-in on scroll (staggered) ---------- */
  function fadeIn(el) {
    if (el.__fade || reduce) { el.classList.add("fx-in", "shown"); return; }
    el.__fade = true;
    el.classList.add("fx-in");
    var delay = (Math.random() * 120) | 0;
    el.style.setProperty("--d", delay + "ms");
    var io = new IntersectionObserver(function (ents) {
      if (ents[0].isIntersecting) {
        el.classList.add("shown");
        io.disconnect();
      }
    }, { threshold: 0.12, rootMargin: "0px 0px -30px 0px" });
    io.observe(el);
  }

  /* ---------- 5. Count-up for stats ---------- */
  function countUp(el) {
    if (el.__count || reduce) return;
    var raw = el.textContent.replace(/[^\d.]/g, "");
    var target = parseFloat(raw);
    if (!target || isNaN(target)) return;
    el.__count = true;
    var suffix = el.textContent.replace(/[\d.,\s]/g, "") || "";
    var isInt = target === Math.floor(target);
    var start = 0, duration = 1100, startTime = null;
    function step(now) {
      if (!startTime) startTime = now;
      var p = Math.min(1, (now - startTime) / duration);
      var ease = 1 - Math.pow(1 - p, 3);
      var val = start + (target - start) * ease;
      el.textContent = (isInt ? Math.round(val) : val.toFixed(1)) + suffix;
      if (p < 1) requestAnimationFrame(step);
    }
    var io = new IntersectionObserver(function (ents) {
      if (ents[0].isIntersecting) {
        requestAnimationFrame(step);
        io.disconnect();
      }
    }, { threshold: 0.4 });
    io.observe(el);
  }

  /* ---------- 6. Click sparks (micro feedback) ---------- */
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
      if (!e.target.closest("a,button,.chip,.card,.audience-card,.ms-link,.btn")) return;
      var col = isDark() ? "#7ff0d0" : "#0f8a82", now = performance.now();
      for (var i = 0; i < 8; i++) list.push({ x: e.clientX, y: e.clientY, a: (Math.PI * 2 * i) / 8, t: now, col: col });
      if (!running) { running = true; requestAnimationFrame(loop); }
    }, { passive: true });
  }

  /* ---------- 7. Soft ripple on primary buttons ---------- */
  function ripples() {
    if (reduce) return;
    document.addEventListener("pointerdown", function (e) {
      var btn = e.target.closest(".btn, button.primary, .ux-actions a, .ms-go");
      if (!btn || btn.querySelector(".fx-ripple")) return;
      var r = document.createElement("span");
      r.className = "fx-ripple";
      var rect = btn.getBoundingClientRect();
      var size = Math.max(rect.width, rect.height) * 2.2;
      r.style.width = r.style.height = size + "px";
      r.style.left = (e.clientX - rect.left - size / 2) + "px";
      r.style.top = (e.clientY - rect.top - size / 2) + "px";
      btn.style.position = btn.style.position || "relative";
      btn.style.overflow = "hidden";
      btn.appendChild(r);
      setTimeout(function () { r.remove(); }, 650);
    }, { passive: true });
  }

  /* ---------- 8. Smooth page enter for main content ---------- */
  function pageEnter() {
    if (reduce) return;
    var main = document.querySelector(".main, .container > main, #app");
    if (main && !main.classList.contains("fx-page")) {
      main.classList.add("fx-page");
    }
  }

  /* ---------- 9. Focus ring polish (keyboard users) ---------- */
  function focusRing() {
    var usingKeyboard = false;
    document.addEventListener("keydown", function (e) {
      if (e.key === "Tab") usingKeyboard = true;
    });
    document.addEventListener("mousedown", function () { usingKeyboard = false; });
    document.addEventListener("focusin", function (e) {
      if (usingKeyboard && e.target.matches("a,button,input,select,textarea,[tabindex]")) {
        e.target.classList.add("fx-focus");
      }
    });
    document.addEventListener("focusout", function (e) {
      e.target.classList.remove("fx-focus");
    });
  }

  /* ---------- wire up ---------- */
  function scan(scope) {
    scope.querySelectorAll(SPOT).forEach(function (el) { enhanceCard(el); fadeIn(el); });
    scope.querySelectorAll(".stat b, .stat-number, [data-count]").forEach(countUp);
    scope.querySelectorAll(".tabs .chip, .chip").forEach(fadeIn);
    scope.querySelectorAll("h1, h2.hero-title").forEach(splitText);
  }

  function init() {
    pageEnter();
    var hero = document.querySelector(".hero");
    if (hero) {
      splitText(hero.querySelector("h1"));
      var sub = hero.querySelector(".subtitle"); if (sub && !reduce) sub.classList.add("fx-blur");
    }
    scan(document);
    ripples();
    focusRing();

    var pending = false;
    new MutationObserver(function () {
      if (pending) return;
      pending = true;
      requestAnimationFrame(function () {
        pending = false;
        scan(document);
      });
    }).observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
