(function () {
  function $(i) { return document.getElementById(i); }
  function get(k, d) { try { return JSON.parse(localStorage.getItem(MSX.key(k))) || d; } catch (e) { return d; } }
  function set(k, v) { localStorage.setItem(MSX.key(k), JSON.stringify(v)); }
  function li(ul, text, cls) { var x = document.createElement("li"); x.textContent = text + " "; if (cls) x.className = cls; $(ul).appendChild(x); return x; }
  function button(el, text, fn) { var b = document.createElement("button"); b.textContent = text; b.onclick = fn; el.appendChild(b); }
  function file(name, text, type) { var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: type })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); }
  var report = [];
  function draw() {
    ["rl", "week", "vl", "pl"].forEach(function (i) { $(i).textContent = ""; });
    get("medsense-refill", []).forEach(function (r, i) {
      var days = Math.max(0, Math.floor((r.c - r.d * Math.round((Date.parse(MSX.day()) - Date.parse(r.on)) / 864e5)) / r.d));
      button(li("rl", r.n + ": about " + days + " day(s) left" + (days <= 7 ? " — refill soon" : ""), days <= 7 ? "low" : ""), "Remove", function () { var l = get("medsense-refill", []); l.splice(i, 1); set("medsense-refill", l); draw(); });
    });
    var h = get("medsense-history", {});
    report = [];
    for (var k = 0; k < 7; k++) {
      var day = MSX.day(-k), x = h[day];
      var t = day + ": " + (x && x.due ? x.taken + " of " + x.due + " marked taken" : "no record");
      report.push(t); li("week", t);
    }
    get("medsense-visits", []).forEach(function (v, i) {
      var el = li("vl", v.w + " — " + v.d + " " + v.t);
      button(el, "Add to calendar", function () {
        var s = v.d.replace(/-/g, "") + "T" + (v.t || "09:00").replace(":", "") + "00";
        file("visit.ics", ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//MedSense//EN", "BEGIN:VEVENT", "UID:" + s + "-" + i + "@medsense", "DTSTAMP:" + new Date().toISOString().replace(/[-:]|\.\d+/g, ""), "DTSTART:" + s, "DURATION:PT1H", "SUMMARY:" + v.w.replace(/[\\;,]/g, " "), "BEGIN:VALARM", "TRIGGER:-P1D", "ACTION:DISPLAY", "DESCRIPTION:Visit tomorrow", "END:VALARM", "END:VEVENT", "END:VCALENDAR"].join("\r\n"), "text/calendar");
      });
      button(el, "Remove", function () { var l = get("medsense-visits", []); l.splice(i, 1); set("medsense-visits", l); draw(); });
    });
    var em = {}; try { em = JSON.parse(localStorage.getItem("medsense-emergency")) || {}; } catch (e) {}
    var lines = get("medsense-reminders", []).map(function (r) { return r.n + " at " + r.t; })
      .concat(get("medsense-cabinet", []).map(function (c) { return c.n + " (in cabinet)"; }));
    if (MSX.key("x") === "x" && em.allergy) lines.unshift("Allergies: " + em.allergy);
    (lines.length ? lines : ["Nothing saved yet."]).forEach(function (t) { var p = document.createElement("p"); p.textContent = t; $("pl").appendChild(p); });
  }
  $("radd").onclick = function () {
    var n = $("rn").value.trim(), c = +$("rc").value, d = +$("rd").value;
    if (!n || !(c > 0) || !(d > 0)) return alert("Enter the medicine, how many tablets you have and how many you take a day.");
    var l = get("medsense-refill", []).filter(function (r) { return r.n !== n; }); l.push({ n: n, c: c, d: d, on: MSX.day() }); set("medsense-refill", l); draw();
  };
  $("vadd").onclick = function () {
    if (!$("vw").value.trim() || !$("vd").value) return alert("Enter what the visit is for and the date.");
    var l = get("medsense-visits", []); l.push({ w: $("vw").value.trim(), d: $("vd").value, t: $("vt").value }); set("medsense-visits", l); draw();
  };
  $("print").onclick = function () { window.print(); };
  $("share").onclick = function () { var t = "Med Sense dose report\n" + report.join("\n") + "\n\n" + window.MS_INVITE; if (navigator.share) navigator.share({ text: t }).catch(function () {}); else prompt("Copy the report", t); };
  function mine(k) { return /^(medsense|ux-)/.test(k); }
  $("save").onclick = function () {
    var o = {}; Object.keys(localStorage).filter(mine).forEach(function (k) { o[k] = localStorage.getItem(k); });
    file("medsense-backup-" + MSX.day() + ".json", JSON.stringify({ app: "medsense", data: o }), "application/json");
  };
  $("file").onchange = function () {
    var f = this.files[0]; if (!f) return;
    f.text().then(function (text) {
      var b = JSON.parse(text);
      if (b.app !== "medsense" || !b.data) throw 0;
      if (!confirm("Restore this backup? Saved items with the same name will be replaced.")) return;
      Object.keys(b.data).filter(mine).forEach(function (k) { localStorage.setItem(k, String(b.data[k])); });
      $("msg").textContent = "Restored. Open My health tools once to update your reminders."; draw();
    }).catch(function () { $("msg").textContent = "That is not a Med Sense backup file."; });
  };
  $("who").textContent = "Showing: " + (localStorage.getItem("medsense-person") || '"Me"').replace(/"/g, "");
  draw();
})();
