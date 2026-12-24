/* Med Sense dashboard layout. Rearranges what the page renders; stores nothing new. */
(function () {
  var app = document.getElementById("app");
  if (!app) return;
  var P = { check: "M20 6 9 17l-5-5", scan: "M4 8V5h4M16 5h4v3M20 16v3h-4M8 19H4v-3M8 12h8", bell: "M6 9a6 6 0 0 1 12 0v5l2 3H4l2-3zM10 20h4", cross: "M9 4h6v5h5v6h-5v5H9v-5H4V9h5z",
    "Child Care": "M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM6 21c0-8 12-8 12 0", "Aged Care": "M9 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM4 21c0-9 10-9 10 0M19 11v10", "Pregnancy": "M11 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM9 21V12c7 0 8 7 1 7", "Veterinary": "M12 13c-5 0-7 8 0 7 7 1 5-7 0-7zM6 9v1M10 5v1M14 5v1M18 9v1" };
  function icon(k) { return '<svg class="ux-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="' + P[k] + '"/></svg>'; }
  function link(h, k, t) { return '<a href="' + h + '">' + icon(k) + "<span>" + t + "</span></a>"; }
  function read(k) { try { return JSON.parse(localStorage.getItem(MSX.key(k))); } catch (e) { return null; } }
  function today() {
    var r = read("medsense-reminders") || [], s = read("medsense-doselog") || {}, d = new Date();
    var now = ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
    var taken = s.day === MSX.day() ? s.taken || {} : {};
    var done = r.filter(function (x) { return taken[x.t + "|" + x.n]; }).length;
    var next = r.filter(function (x) { return x.t >= now && !taken[x.t + "|" + x.n]; })[0];
    var box = document.createElement("a"); box.className = "ux-today"; box.href = "tools.html#" + (r.length ? "log" : "rem");
    var h = document.createElement("b"), p = document.createElement("span");
    h.textContent = !r.length ? "Set your first reminder" : next ? "Next: " + next.n + " at " + next.t : "No more reminders due later today";
    p.textContent = r.length ? done + " of " + r.length + " doses taken · streak " + (s.c >= MSX.day(-1) ? s.streak : 0) + " day(s)" : "Your doses and streak will show here.";
    box.append(h, p);
    if ((read("medsense-refill") || []).some(function (x) { return (x.c - x.d * Math.round((Date.parse(MSX.day()) - Date.parse(x.on)) / 864e5)) / x.d <= 7; })) {
      var w = document.createElement("span"); w.textContent = "⚠️ A medicine needs a refill soon (see More tools, My records)"; box.append(w);
    }
    return box;
  }
  function arrange() {
    var search = app.querySelector(".search-top");
    if (!search || app.querySelector(".ux-home")) return;
    var home = document.createElement("div"); home.className = "ux-home";
    home.innerHTML = '<nav class="ux-actions" aria-label="Main actions">' + link("checker.html", "check", "Check a medicine") + link("medicine-scan.html", "scan", "Scan a pack") + link("tools.html#rem", "bell", "Set a reminder") + link("emergency.html", "cross", "Emergency card") + "</nav>" +
      '<a class="ux-today" href="how-to.html"><b>▶ New here? Watch how to use Med Sense</b><span>A 2-minute video tour of every feature.</span></a>' +
      '<details class="ux-more"><summary>More tools</summary><div>' + [["tools.html#cab", "Cabinet"], ["tools.html#log", "Dose log"], ["tools.html#ix", "Interactions"], ["tools.html#sym", "Symptoms"], ["tools.html#alt", "Generics"], ["tools.html#share", "Share card"], ["tools.html#notify", "Alerts"], ["medicine-library.html#study", "Quiz"], ["records.html", "My records & backup"]].map(function (t) { return '<a href="' + t[0] + '">' + t[1] + "</a>"; }).join("") + "</div></details>";
    home.appendChild(today());
    var bell = document.createElement("a"); bell.className = "ux-notify"; bell.href = "tools.html#notify"; bell.hidden = true;
    bell.textContent = "🔔 Turn on notifications"; home.prepend(bell);
    var granted = "Notification" in window && Notification.permission === "granted";
    if (!granted || !("serviceWorker" in navigator)) bell.hidden = false;
    else navigator.serviceWorker.getRegistration()
      .then(function (r) { return r && r.pushManager && r.pushManager.getSubscription(); })
      .then(function (s) { bell.hidden = !!s; })
      .catch(function () { bell.hidden = false; });
    app.prepend(search); search.after(home);
    app.querySelectorAll(".howto,.section-label").forEach(function (e) { e.hidden = true; });
    app.querySelectorAll(".audience-card").forEach(function (c) {
      var i = c.querySelector(".icon") || c.firstElementChild;
      if (P[c.dataset.aud]) i.innerHTML = icon(c.dataset.aud);
    });
    var cov = app.querySelector("#coverage-panel") || app.querySelector(".stats");
    if (cov) {
      var d = document.createElement("details"); d.className = "ux-more";
      d.innerHTML = "<summary>What Med Sense covers</summary>";
      cov.before(d); d.appendChild(cov);
    }
  }
  new MutationObserver(arrange).observe(app, { childList: true });
  arrange();
})();
