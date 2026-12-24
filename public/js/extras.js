/* Med Sense extras: profiles, "did you take it?", shortcuts, share links, quiz progress. */
window.MSX = (function () {
  var page = (location.pathname.split("/").pop() || "index.html").toLowerCase();
  function $(q) { return document.querySelector(q); }
  function get(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
  function set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function day(off) { var d = new Date(Date.now() + (off || 0) * 864e5); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); }
  function people() { return get("medsense-people", ["Me"]); }
  function me() { var p = get("medsense-person", "Me"); return people().indexOf(p) < 0 ? "Me" : p; }
  /* "Me" keeps the original keys, so existing data stays where it is */
  function key(base, p) { p = p || me(); return p === "Me" ? base : base + "::" + p; }
  function label(n, p) { return p === "Me" ? n : n + " (" + p + ")"; }
  function reminders() {
    var out = [];
    people().forEach(function (p) { get(key("medsense-reminders", p), []).forEach(function (x) { out.push({ n: label(x.n, p), t: x.t }); }); });
    return out.concat(get("medsense-snooze", []).filter(function (x) { return x.d >= day(); }));
  }
  /* one streak point per day, on the first dose marked taken */
  function count(s) {
    if (s.c === day()) return;
    s.streak = !s.c || s.c === day(-1) ? (s.streak || 0) + 1 : 1; s.c = day();
  }
  function dialog(html) {
    var b = document.createElement("div"); b.className = "ux-ask";
    b.innerHTML = '<div role="dialog" aria-modal="true">' + html + "</div>";
    document.body.appendChild(b); return b;
  }
  function ask(name, t) {
    if ($(".ux-ask")) return;
    var b = dialog("<h3>Did you take " + esc(name) + "?</h3><p>Reminder for " + esc(t) + '</p><button data-y>Yes, taken</button><p><label>Not yet. Remind me in <input type="number" min="1" max="720" value="10"> minutes</label></p><button data-n>Remind me again</button>');
    b.querySelector("[data-y]").onclick = function () {
      var p = people().filter(function (x) { return x !== "Me" && name.slice(-x.length - 3) === " (" + x + ")"; })[0] || "Me";
      var med = p === "Me" ? name : name.slice(0, -p.length - 3), k = key("medsense-doselog", p);
      var s = get(k, { day: day(), taken: {}, streak: 0 });
      if (s.day !== day()) { s.day = day(); s.taken = {}; }
      s.taken[t + "|" + med] = true; count(s); set(k, s);
      b.firstChild.innerHTML = "<h3>Marked as taken</h3><p>Streak: " + s.streak + " day(s)</p><button>Close</button>";
      b.querySelector("button").onclick = function () { b.remove(); if (page === "tools.html") location.reload(); };
    };
    b.querySelector("[data-n]").onclick = function () {
      var m = Math.min(720, Math.max(1, parseInt(b.querySelector("input").value, 10) || 10));
      var at = new Date(Date.now() + m * 6e4), d = new Date(at - at.getTimezoneOffset() * 6e4).toISOString();
      var list = get("medsense-snooze", []).filter(function (x) { return x.d >= day() && !(x.n === name && x.o === t); });
      list.push({ n: name, t: d.slice(11, 16), d: d.slice(0, 10), o: t }); set("medsense-snooze", list);
      if (window.MSPush) MSPush.syncReminders(reminders());
      b.remove();
    };
  }
  function ready() {
    var q = new URLSearchParams(location.search);
    if (q.get("due")) { ask(q.get("due"), q.get("t") || ""); history.replaceState(null, "", location.pathname + location.hash); }
    if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", function (e) { if (e.data && e.data.due) ask(e.data.due, e.data.t); });
    var app = $("#app"), main = $(".container .main");
    if (app && main && (page === "index.html" || page === "dashboard.html")) {
      var share = function () {
        var m = location.hash.match(/^#([dm])\/(.+)/), old = $(".ux-share");
        if (old) old.remove();
        if (!m) return;
        var btn = document.createElement("button"); btn.className = "ux-share"; btn.textContent = "🔗 Share this page";
        btn.onclick = function () {
          var url = location.origin + "/share/" + m[1] + "/" + m[2];
          if (navigator.share) navigator.share({ title: decodeURIComponent(m[2]), text: window.MS_INVITE, url: url }).catch(function () {});
          else prompt("Copy this link", url);
        };
        app.parentNode.insertBefore(btn, app);
      };
      addEventListener("hashchange", share); share();
    }
    if (page === "tools.html" && main) {
      main.insertAdjacentHTML("afterbegin", '<div class="ux-people"><label>Reminders, cabinet and dose log for <select>' + people().map(function (p) { return "<option" + (p === me() ? " selected" : "") + ">" + esc(p) + "</option>"; }).join("") + "</select></label><button>Add family member</button></div>");
      $(".ux-people select").onchange = function () { set("medsense-person", this.value); location.reload(); };
      $(".ux-people button").onclick = function () {
        var n = (prompt("Name (for example Mum)") || "").replace(/[()<>]/g, "").trim().slice(0, 20);
        if (!n) return;
        var l = people(); if (l.indexOf(n) < 0) l.push(n);
        set("medsense-people", l); set("medsense-person", n); location.reload();
      };
    }
    var quiz = $("#quizbox");
    if (quiz) {
      var card = document.createElement("div"); card.className = "ux-card"; quiz.parentNode.insertBefore(card, quiz.nextSibling);
      var K = "medsense-quiz";
      var draw = function () {
        var s = get(K, { total: 0, right: 0, today: 0, streak: 0 }), today = s.day === day() ? s.today : 0;
        var streak = s.c === day() || s.c === day(-1) ? s.streak : 0;
        var level = s.right >= 100 ? "Expert" : s.right >= 50 ? "Advanced" : s.right >= 15 ? "Learner" : "Beginner";
        card.innerHTML = "<h3>Your progress: " + level + "</h3><p>" + s.right + " correct out of " + s.total + " (" + (s.total ? Math.round(100 * s.right / s.total) : 0) + "%)</p><p>Daily quiz: " + Math.min(today, 5) + ' of 5 questions</p><progress max="5" value="' + Math.min(today, 5) + '"></progress><p>Daily streak: ' + streak + " day(s)</p><button type=\"button\">Share my result</button>";
        card.querySelector("button").onclick = function () {
          var text = "My Med Sense quiz: " + level + ", " + s.right + "/" + s.total + " correct, " + streak + "-day streak.";
          if (navigator.share) navigator.share({ text: text + "\n" + window.MS_INVITE }).catch(function () {}); else prompt("Copy your result", text);
        };
      };
      document.addEventListener("click", function (e) {
        var b = e.target.closest && e.target.closest("#quizbox .opt.ok, #quizbox .opt.no");
        if (!b || !e.target.closest(".opt")) return;
        var s = get(K, { total: 0, right: 0, today: 0, streak: 0 });
        if (s.day !== day()) { s.day = day(); s.today = 0; }
        s.total++; s.today++; if (b.classList.contains("ok")) s.right++;
        if (s.today === 5) count(s);
        set(K, s); draw();
      });
      draw();
    }
  }
  /* daily dose history for the weekly report */
  function snapshot() {
    people().forEach(function (p) {
      var r = get(key("medsense-reminders", p), []); if (!r.length) return;
      var s = get(key("medsense-doselog", p), {}), t = s.day === day() ? s.taken || {} : {};
      var h = get(key("medsense-history", p), {});
      h[day()] = { due: r.length, taken: r.filter(function (x) { return t[x.t + "|" + x.n]; }).length };
      Object.keys(h).sort().slice(0, -30).forEach(function (k) { delete h[k]; });
      set(key("medsense-history", p), h);
    });
  }
  snapshot();
  document.addEventListener("click", function () { setTimeout(snapshot, 50); });
  /* report a mistake, and send star ratings to the site owner */
  function send(o) { return fetch("/api/report", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(o) }).then(function (r) { if (!r.ok) throw 0; }); }
  document.addEventListener("click", function (e) {
    if (e.target.id === "fb-send") { var i = document.getElementById("fb-idea"); if (i && i.value.trim()) send({ page: "feedback", text: i.value }).catch(function () {}); }
  }, true);
  function reportButton() {
    var old = $(".ux-report"), app = $("#app"); if (old) old.remove();
    if (!app || !/^#[dm]\//.test(location.hash)) return;
    var b = document.createElement("button"); b.className = "ux-report"; b.textContent = "⚠️ Report a mistake";
    b.onclick = function () {
      var t = prompt("What is wrong on this page? Do not include personal health details.");
      if (t && t.trim()) send({ page: location.hash, text: t }).then(function () { alert("Thank you. Your report was sent."); }, function () { alert("Could not send. Please try again later."); });
    };
    app.parentNode.insertBefore(b, app);
  }
  addEventListener("hashchange", reportButton);
  document.addEventListener("DOMContentLoaded", reportButton);
  document.addEventListener("DOMContentLoaded", ready);
  return { key: key, day: day, count: count, reminders: reminders, ask: ask };
})();
