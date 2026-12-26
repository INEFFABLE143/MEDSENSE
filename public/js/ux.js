/* Med Sense: tools bar and usability tips. Adds on top of the pages; does not change stored data. */
(function () {
  "use strict";
  var page = (location.pathname.split("/").pop() || "index.html").toLowerCase();
  function $(id) { return document.getElementById(id); }
  function all(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }

  /* Tools bar on the dashboard */
  function toolsBar() {
    if (page === "tools.html" || page.indexOf(".html") > -1 && page !== "index.html" && page !== "dashboard.html") return;
    var main = document.querySelector(".container .main");
    if (!main || !$("app")) return;
    var nav = document.createElement("nav");
    nav.className = "ux-tools"; nav.setAttribute("aria-label", "Health tools");
    nav.innerHTML = [["rem", "⏰ Reminders"], ["cab", "🗄️ Cabinet"], ["log", "✅ Dose log"], ["ix", "⚠️ Interactions"],
      ["sym", "🤒 Symptoms"], ["alt", "💰 Generics"], ["share", "📤 Share card"], ["notify", "🔔 Alerts"]]
      .map(function (t) { return '<a href="tools.html#' + t[0] + '">' + t[1] + "</a>"; }).join("");
    main.parentNode.insertBefore(nav, main);
  }

  /* Labels above inputs */
  var LABELS = { altq: "Medicine", ix1: "Medicine 1", ix2: "Medicine 2", ix3: "Medicine 3 (optional)", ix4: "Medicine 4 (optional)",
    remn: "Medicine", remt: "Time", cabn: "Medicine", cabd: "Expiry date", cabq: "Quantity (optional)", symq: "Your symptoms", shareq: "Medicine" };
  function labels() {
    if (page !== "tools.html") return;
    Object.keys(LABELS).forEach(function (id) {
      var el = $(id); if (!el || el.closest(".ux-field")) return;
      var wrap = document.createElement("label"), text = document.createElement("span");
      wrap.className = "ux-field"; text.textContent = LABELS[id];
      if (el.style.maxWidth) wrap.style.maxWidth = "140px";
      el.parentNode.insertBefore(wrap, el); wrap.appendChild(text); wrap.appendChild(el);
    });
  }

  /* Say what to fix when Add would otherwise do nothing */
  var NEEDS = { remadd: [["remn", "a medicine name"], ["remt", "a time"]], cabadd: [["cabn", "a medicine name"], ["cabd", "an expiry date"]] };
  function validate(btn) {
    var row = btn.closest(".row"), missing = [];
    NEEDS[btn.id].forEach(function (f) {
      var el = $(f[0]), bad = !el.value.trim();
      el.setAttribute("aria-invalid", bad); if (bad) missing.push(f[1]);
    });
    var msg = row.querySelector(".ux-msg");
    if (!msg) { msg = document.createElement("div"); msg.className = "ux-msg"; msg.setAttribute("role", "alert"); row.appendChild(msg); }
    msg.textContent = missing.length ? "Enter " + missing.join(" and ") + ", then press Add." : "";
  }

  /* Confirm before deleting. Capture phase, so it runs before the page's own handler. */
  function isDanger(b) {
    return b.id === "logclear" || !!b.closest("#remout") || b.getAttribute("data-act") === "rm";
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("button");
    if (b && page === "tools.html") {
      if (isDanger(b) && !confirm(b.id === "logclear" ? "Clear all of today's ticks?" : "Remove this item?")) {
        e.preventDefault(); e.stopPropagation(); return;
      }
      if (NEEDS[b.id]) validate(b);
    }
    /* remember where the list was before opening a detail view */
    if (e.target.closest && e.target.closest('a[href^="#d/"],a[href^="#m/"]')) {
      var h = location.hash.split("/")[0] || "#home";
      if (h === "#home" || h === "#medicines") saved[h] = window.pageYOffset;
    }
  }, true);

  /* Keep scroll position when coming back to a list */
  var saved = {};
  addEventListener("hashchange", function () {
    var y = saved[location.hash || "#home"];
    if (y) setTimeout(function () { window.scrollTo({ top: y, behavior: "instant" }); }, 60);
  });

  /* Selected states, empty states, loading, destructive styling */
  var EMPTY = { "No reminders yet.": "No reminders yet. Enter a medicine and a time, then press Add.",
    "Your cabinet is empty.": "Your cabinet is empty. Enter a medicine and its expiry date, then press Add." };
  function set(el, k, v) { if (el.getAttribute(k) !== v) el.setAttribute(k, v); }
  function refresh() {
    all(".chip,.chip-sm").forEach(function (c) { if (!c.closest("#symchips")) set(c, "aria-pressed", String(c.classList.contains("on"))); });
    all("#remout .hint,#cabout .hint").forEach(function (p) { if (EMPTY[p.textContent]) p.textContent = EMPTY[p.textContent]; });
    all('#remout button,#cabout button[data-act="rm"],#logclear').forEach(function (b) { if (!b.classList.contains("ux-danger")) b.classList.add("ux-danger"); });
    all("#app>.lead").forEach(function (p) { var on = p.textContent === "Loading..."; if (p.classList.contains("ux-loading") !== on) p.classList.toggle("ux-loading", on); });
  }

  /* Put the floating buttons in one row */
  function dock() {
    var btns = all(".feedback-fab,.ms-read,.theme-toggle");
    
    var d = document.querySelector(".ux-dock");
    if (!d) {
      var menu = document.createElement("details"); menu.className = "ux-menu";
      menu.innerHTML = '<summary aria-label="Settings" title="Settings"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-2.82 1.17V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-2.82-1.17l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 3.26 14H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.17-2.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 10 3.26V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 2.82 1.17l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 20.74 10H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg></summary><div class="ux-dock"><button type="button" class="ux-text">Larger text</button></div>';
      document.body.appendChild(menu); d = menu.lastChild;
      d.firstChild.style.cssText = "border:0;border-radius:99px;background:#0b6f69;color:#fff;font-weight:700;cursor:pointer";
      document.addEventListener("click", function (e) { if (!menu.contains(e.target)) menu.open = false; });
      document.addEventListener("keydown", function (e) { if (e.key === "Escape") menu.open = false; });
      d.addEventListener("click", function (e) { if (e.target.closest(".feedback-fab,.ux-rate,.ms-read")) menu.open = false; });
      if (page !== "index.html" && page !== "dashboard.html" && page !== "" && page !== "admin.html") {
        var rate = document.createElement("button");
        rate.type = "button"; rate.className = "ux-rate"; rate.textContent = "⭐ Rate & Suggest";
        rate.style.cssText = "border:0;border-radius:99px;background:#f5a524;color:#1a1200;font-weight:700;cursor:pointer";
        rate.onclick = function () { location.href = "index.html?rate=1"; };
        d.appendChild(rate);
      }
      d.firstChild.onclick = function () {
        var on = document.documentElement.classList.toggle("ux-big");
        try { localStorage.setItem("ux-big", on ? "1" : ""); } catch (e) {}
      };
    }
    [".feedback-fab", ".ms-read", ".theme-toggle"].forEach(function (sel) {
      var b = document.querySelector(sel);
      if (b && b.parentNode !== d) d.appendChild(b);
    });
  }

  function init() {
    try { if (localStorage.getItem("ux-big")) document.documentElement.classList.add("ux-big"); } catch (e) {}
    labels(); refresh(); dock(); setTimeout(dock, 500);
    var queued = false;
    new MutationObserver(function () { if (queued) return; queued = true; requestAnimationFrame(function () { queued = false; refresh(); dock(); }); }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
