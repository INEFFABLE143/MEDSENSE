/* Med Sense: splash reveal, staggered cards, liquid glass tab bar. */
(function () {
  "use strict";
  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  function get(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function put(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }

  /* splash once per visit; removed by timers so it can never get stuck */
  if (!reduce && !get("mo-seen")) {
    put("mo-seen", "1");
    var s = document.createElement("div");
    s.className = "mo-splash"; s.setAttribute("aria-hidden", "true");
    s.innerHTML = '<img src="img/med-sense-icon.svg" alt="">Med Sense';
    document.body.appendChild(s);
    setTimeout(function () {
      var t0 = performance.now(), max = Math.hypot(innerWidth, innerHeight) / 2 + 2;
      (function step(now) {
        var p = Math.min(1, Math.max(0, now - t0) / 650);
        s.style.setProperty("--r", (p * p * max) + "px");
        if (p < 1) requestAnimationFrame(step);
      })(t0);
    }, 700);
    setTimeout(function () { s.remove(); }, 1450);
  }

  function icon(d) { return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>'; }
  var TABS = [
    ["index.html#home", "Home", "M3 11l9-8 9 8M5 9.5V21h14V9.5"],
    ["search.html", "Search", "M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14M16 16l5 5"],
    ["checker.html", "Checker", "M12 3l8 3v6c0 5-3.5 8-8 9c-4.5-1-8-4-8-9V6zM8.5 12l2.5 2.5 4.5-5"],
    ["medicine-scan.html", "Scan", "M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M7 12h10"],
    ["index.html#saved", "Saved", "M12 20S4 15 4 9a4 4 0 0 1 8-1a4 4 0 0 1 8 1c0 6-8 11-8 11z"]
  ];
  function current() {
    var page = location.pathname.split("/").pop() || "index.html";
    if (page === "index.html") return location.hash.indexOf("#saved") === 0 ? 4 : 0;
    for (var i = 1; i < 4; i++) if (TABS[i][0] === page) return i;
    return -1;
  }
  var nav = document.createElement("nav");
  nav.className = "mo-nav"; nav.setAttribute("aria-label", "Quick navigation");
  nav.innerHTML = '<span class="mo-pill"></span>' + TABS.map(function (t) {
    return '<a href="' + t[0] + '">' + icon(t[2]) + "<span>" + t[1] + "</span></a>";
  }).join("");
  document.body.appendChild(nav);
  var pill = nav.firstChild, links = nav.querySelectorAll("a"), at = -1;

  function move(i, from) {
    pill.style.opacity = i < 0 ? 0 : 1;
    links.forEach(function (a, n) { if (n === i) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    if (i < 0) { at = i; return; }
    var x = function (n) { return "translateX(" + n * 100 + "%)"; };
    pill.style.transform = x(i);
    if (!reduce && from >= 0 && from !== i && pill.animate) {
      /* stretch toward the target, then settle like a drop of liquid */
      pill.animate([
        { transform: x(from) + " scale(1,1)" },
        { transform: x((from + i) / 2) + " scale(1.5,.86)", offset: 0.45 },
        { transform: x(i) + " scale(.92,1.06)", offset: 0.8 },
        { transform: x(i) + " scale(1,1)" }
      ], { duration: 480, easing: "ease-out" });
    }
    at = i; put("mo-tab", i);
  }
  var last = get("mo-tab");
  move(current(), last === null ? -1 : Number(last));
  addEventListener("hashchange", function () { move(current(), at); });

  /* cards appear one after another, not in random order */
  requestAnimationFrame(function () {
    document.querySelectorAll(".fx-in").forEach(function (el, i) { el.style.setProperty("--d", (i % 8) * 70 + "ms"); });
  });

  /* every other section rises in too; content stays visible if animation is unsupported */
  if (!reduce && document.body.animate) {
    var box = document.querySelector(".main") || document.body, n = 0;
    Array.prototype.forEach.call(box.children, function (el) {
      if (/^(SCRIPT|STYLE|NAV|CANVAS)$/.test(el.tagName) || el.matches(".fx-in,.mo-splash,.fx-spark-layer") || getComputedStyle(el).position === "fixed") return;
      el.animate([{ opacity: 0, transform: "translateY(16px)" }, { opacity: 1, transform: "none" }],
        { duration: 450, delay: Math.min(n++, 8) * 70, easing: "ease-out", fill: "backwards" });
    });
  }
})();
