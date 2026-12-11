/* Med Sense — My health tools: generic alternatives, reminders, medicine cabinet, quiz.
   Personal lists stay in this browser only (localStorage). */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var load = function (k) { try { return JSON.parse(localStorage.getItem(k)) || []; } catch (e) { return []; } };
  var save = function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  var M = {}, ING = {};
  var core = function (s) { return String(s || "").toLowerCase().replace(/\(.*?\)/g, "").split(/\+|,| and /).map(function (x) { return x.trim(); }).filter(Boolean); };
  var find = function (n) { n = n.trim().toLowerCase(); return Object.keys(M).find(function (k) { return k.toLowerCase() === n; }); };

  // Tabs
  document.querySelectorAll(".tabs .chip").forEach(function (b) {
    b.onclick = function () {
      document.querySelectorAll(".tabs .chip").forEach(function (x) { x.classList.toggle("on", x === b); });
      document.querySelectorAll(".tool").forEach(function (t) { t.classList.toggle("on", t.id === b.dataset.t); });
    };
  });
  function fromHash() { var t = document.querySelector('.tabs [data-t="' + location.hash.slice(1) + '"]'); if (t) t.click(); }
  fromHash(); addEventListener("hashchange", fromHash);

  // 1. Cheaper alternatives
  function alt() {
    var k = find($("altq").value), out = $("altout");
    if (!k) { out.innerHTML = '<p class="lead">Not found in Med Sense. Try the full name, or use “Search all medicines”.</p>'; return; }
    var ings = core(M[k].ingredient);
    var same = Object.keys(M).filter(function (o) { return o !== k && core(M[o].ingredient).join("+") === ings.join("+"); });
    out.innerHTML = '<div class="box"><h3>' + esc(k) + '</h3><p><b>Active ingredient:</b> ' + esc(M[k].ingredient) + "</p>" +
      '<p class="hint">Ask the pharmacist for the generic “' + esc(ings.join(" + ")) + '”. It works the same way as branded versions at the same strength.</p></div>' +
      (same.length ? '<div class="box"><h3>Same ingredient in Med Sense</h3><p>' + same.map(esc).join(" · ") + "</p></div>" : "") +
      '<div class="box"><h3>Buy it cheaper</h3><p>Jan Aushadhi Kendras sell quality generics at low prices. <a href="https://janaushadhi.gov.in/" target="_blank" rel="noopener">Find products and stores on janaushadhi.gov.in</a>.</p></div>';
  }
  $("altgo").onclick = alt; $("altq").onkeydown = function (e) { if (e.key === "Enter") alt(); };

  // 2. Reminders
  var RK = "medsense-reminders";
  function drawRem() {
    var r = load(RK);
    $("remout").innerHTML = r.map(function (x, i) { return '<div class="box item"><span><b>' + esc(x.t) + "</b> — " + esc(x.n) + '</span><button data-i="' + i + '">Remove</button></div>'; }).join("") || '<p class="hint">No reminders yet.</p>';
    $("remout").querySelectorAll("button").forEach(function (b) { b.onclick = function () { var r = load(RK); r.splice(+b.dataset.i, 1); save(RK, r); drawRem(); syncRem(); }; });
  }
  $("remadd").onclick = function () {
    var n = $("remn").value.trim(), t = $("remt").value; if (!n || !t) return;
    var r = load(RK); r.push({ n: n, t: t }); r.sort(function (a, b) { return a.t < b.t ? -1 : 1; }); save(RK, r);
    $("remn").value = ""; drawRem(); syncRem();
  };
  function syncRem() { if (window.MSPush) MSPush.syncReminders(load(RK)); }
  var fired = {}, pushOn = false;
  setInterval(function () {
    if (pushOn) return;
    var d = new Date(), now = ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
    load(RK).forEach(function (x) {
      var key = d.toDateString() + x.t + x.n; if (x.t !== now || fired[key]) return; fired[key] = 1;
      var msg = "Time for " + x.n;
      if ("Notification" in window && Notification.permission === "granted") new Notification("Med Sense reminder", { body: msg, icon: "img/icon-192.png" });
      else alert("⏰ " + msg);
    });
  }, 20000);

  // Notifications
  function drawNotify() {
    if (!window.MSPush) return;
    MSPush.status().then(function (st) {
      pushOn = st === "on";
      var msg = { on: "✅ Notifications are on. Your reminders will arrive even when Med Sense is closed.",
        off: "Notifications are off.", blocked: "Notifications are blocked. Allow them for this site in your browser settings.",
        "ios-install": "On iPhone: tap Share → Add to Home Screen, open Med Sense from the home screen, then turn notifications on (iOS 16.4 or later).",
        unsupported: "This browser doesn't support notifications." }[st];
      $("nstatus").textContent = msg;
      $("non").hidden = st !== "off"; $("noff").hidden = st !== "on";
      document.querySelector(".bell").classList.toggle("live", pushOn);
    });
  }
  $("non").onclick = function () {
    $("non").disabled = true; $("nstatus").textContent = "Turning on…";
    MSPush.enable().then(function () { return MSPush.syncReminders(load(RK)); })
      .catch(function (e) { alert(e.message); }).then(function () { $("non").disabled = false; drawNotify(); });
  };
  $("noff").onclick = function () { MSPush.disable().then(drawNotify); };
  drawNotify();

  // 3. Medicine cabinet
  var CK = "medsense-cabinet";
  function drawCab() {
    var c = load(CK), today = new Date().toISOString().slice(0, 10), soon = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10), seen = {}, dup = [];
    c.forEach(function (x) { var k = find(x.n); core(k ? M[k].ingredient : x.n).forEach(function (g) { (seen[g] = seen[g] || []).push(x.n); }); });
    Object.keys(seen).forEach(function (g) { if (seen[g].length > 1) dup.push("<b>" + esc(g) + "</b> is in " + seen[g].map(esc).join(" and ")); });
    $("cabout").innerHTML = (dup.length ? '<div class="box warn"><h3>⚠️ Same ingredient twice</h3><p>' + dup.join("<br>") + "</p><p class=\"hint\">Taking both together can mean a double dose. Check with a pharmacist.</p></div>" : "") +
      (c.map(function (x, i) {
        var st = x.d < today ? ["expired", "❌ Expired"] : x.d <= soon ? ["soon", "⚠️ Expires soon"] : ["", "✅ OK"];
        return '<div class="box item ' + st[0] + '"><span><b>' + esc(x.n) + "</b> — expires " + esc(x.d) + " · " + st[1] + '</span><button data-i="' + i + '">Remove</button></div>';
      }).join("") || '<p class="hint">Your cabinet is empty.</p>');
    $("cabout").querySelectorAll("button").forEach(function (b) { b.onclick = function () { var c = load(CK); c.splice(+b.dataset.i, 1); save(CK, c); drawCab(); }; });
  }
  $("cabadd").onclick = function () {
    var n = $("cabn").value.trim(), d = $("cabd").value; if (!n || !d) return;
    var c = load(CK); c.push({ n: n, d: d }); c.sort(function (a, b) { return a.d < b.d ? -1 : 1; }); save(CK, c);
    $("cabn").value = ""; drawCab();
  };

  // 4. Student quiz
  var score = 0, asked = 0;
  function quiz() {
    var names = Object.keys(ING), classes = Array.from(new Set(names.map(function (n) { return ING[n].class; }).filter(Boolean)));
    if (classes.length < 4) { $("quizbox").innerHTML = "<p>Quiz data unavailable.</p>"; return; }
    var q = names[Math.floor(Math.random() * names.length)], right = ING[q].class;
    var opts = [right]; while (opts.length < 4) { var c = classes[Math.floor(Math.random() * classes.length)]; if (opts.indexOf(c) < 0) opts.push(c); }
    opts.sort(function () { return Math.random() - .5; });
    $("quizbox").innerHTML = '<p class="hint">Score: ' + score + " / " + asked + "</p><h3>Which class does <b>" + esc(q) + "</b> belong to?</h3>" +
      '<div class="opts">' + opts.map(function (o) { return '<button class="opt">' + esc(o) + "</button>"; }).join("") + "</div>";
    $("quizbox").querySelectorAll(".opt").forEach(function (b) {
      b.onclick = function () {
        asked++; if (b.textContent === right) score++;
        $("quizbox").querySelectorAll(".opt").forEach(function (x) { x.disabled = true; x.classList.add(x.textContent === right ? "ok" : x === b ? "no" : "z"); });
        var nx = document.createElement("button"); nx.className = "opt"; nx.textContent = "Next question →"; nx.onclick = quiz;
        $("quizbox").appendChild(nx);
      };
    });
  }

  Promise.all([fetch("data/medicines.json").then(function (r) { return r.json(); }), fetch("data/ingredients.json").then(function (r) { return r.json(); })])
    .then(function (d) {
      M = d[0]; ING = d[1];
      $("medlist").innerHTML = Object.keys(M).sort().map(function (n) { return '<option value="' + esc(n) + '">'; }).join("");
      drawRem(); drawCab(); quiz();
    }).catch(function () { $("altout").innerHTML = '<p class="lead">Could not load medicine data. Check your connection.</p>'; });
})();
