(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var picked = {}, meds = {}, seq = {}, run = 0;
  fetch("data/medicines.json").then(function (r) { return r.json(); }).then(function (m) { meds = m; }).catch(function () {});
  function get(url) { return fetch(url).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }); }

  function search(k) {
    var q = $("q" + k).value.trim(), out = $("l" + k), n = seq[k] = (seq[k] || 0) + 1;
    delete picked[k]; run++; $("out").innerHTML = "";
    if (q.length < 2) { out.innerHTML = ""; return; }
    get("/api/disb/search?type=brand&limit=8&q=" + encodeURIComponent(q)).then(function (d) {
      if (n !== seq[k]) return;
      var items = (d.brands && d.brands.items) || [];
      out.innerHTML = items.length ? "<p>Tap the exact one on your strip:</p>" + items.map(function (i) {
        return '<button type="button" class="mm-item" data-id="' + esc(i.id) + '"><b>' + esc(i.brand) + "</b><small>" + esc(i.medicine) + "<br>" + esc(i.manufacturer) + "</small></button>";
      }).join("") : '<div class="box">Not found, so it cannot be verified. Check the spelling, or show both strips to your pharmacist.</div>';
    }).catch(function () { if (n === seq[k]) out.innerHTML = '<div class="box">The medicine directory could not be reached. Nothing has been checked.</div>'; });
  }

  function guides(f) {
    return f.list.map(function (i) {
      var base = i.name.toLowerCase().split(" (")[0];
      var key = Object.keys(meds).find(function (k) {
        var a = meds[k].actives || [];
        return a.length === 1 && (base === a[0].toLowerCase() || base.indexOf(a[0].toLowerCase() + " ") === 0);
      });
      if (!key) return '<div class="box"><h3>' + esc(i.name) + "</h3><p>No Med Sense guide for this ingredient yet. Ask your pharmacist what it is for.</p></div>";
      var m = meds[key];
      return '<div class="box"><h3>' + esc(i.name) + "</h3><p><b>Used for:</b> " + esc(m.uses) + "</p><p><b>Precautions:</b> " + esc(m.precautions) + '</p><p><a href="index.html#m/' + encodeURIComponent(key) + '">Read the full guide</a></p></div>';
    }).join("");
  }

  var V = {
    same: ["🟢", "Same listed formula", "Ingredients, strength, form and release type match. Confirm with your pharmacist: inactive ingredients can differ, and some medicines (such as thyroid, epilepsy or blood thinners) should not change brand without a doctor's advice."],
    check: ["🟡", "Check first", "Same main ingredients, but something differs. Do not take the new one until your pharmacist confirms."],
    different: ["🔴", "Different ingredients", "Do not take the new one until your pharmacist or doctor confirms."],
    unknown: ["⚪", "Cannot verify", "The directory is missing details for one of these. Show both strips to your pharmacist."]
  };

  function show() {
    if (!picked[1] || !picked[2]) return;
    var n = ++run, out = $("out");
    out.innerHTML = '<div class="box">Checking…</div>';
    Promise.all([1, 2].map(function (k) { return get("/api/disb/brand/" + encodeURIComponent(picked[k])); })).then(function (d) {
      if (n !== run) return;
      var a = d[0], b = d[1], r = MSMatch.compare(a, b), v = V[r.level];
      var row = function (label, x, y) { return '<tr class="' + (r.diffs.indexOf(label) >= 0 ? "mm-diff" : "") + '"><th>' + label + (r.diffs.indexOf(label) >= 0 ? " ⚠️" : "") + "</th><td>" + esc(x || "Not listed") + "</td><td>" + esc(y || "Not listed") + "</td></tr>"; };
      var f = function (o, p) { return o ? o[p] : ""; };
      var ing = function (o) { return o ? o.list.map(function (i) { return i.name; }).join(" + ") : ""; };
      out.innerHTML = '<div class="box mm-' + r.level + '" id="verdict"><h2>' + v[0] + " " + v[1] + "</h2><p>" + v[2] + "</p></div>" +
        '<div class="box"><table><tr><th></th><th>Asked for<br>' + esc(a.brand) + "</th><th>Given<br>" + esc(b.brand) + "</th></tr>" +
        row("Ingredients", ing(r.a), ing(r.b)) + row("Strength", f(r.a, "strengths"), f(r.b, "strengths")) + row("Form", f(r.a, "form"), f(r.b, "form")) +
        row("Release type", f(r.a, "release"), f(r.b, "release")) + row("Company", a.manufacturer.name, b.manufacturer.name) + "</table></div>" +
        (r.a ? "<h3>About the medicine asked for</h3>" + guides(r.a) : "") +
        (r.b && r.a && r.b.names !== r.a.names ? "<h3>About the medicine you were given</h3>" + guides(r.b) : "") +
        '<div id="janm"></div>' +
        '<p><button type="button" id="share">Share with my pharmacist</button></p>';
      MSJan.load().then(function (j) {
        if (n !== run) return;
        var m = j.items.filter(function (i) { return MSJan.same(a.generic, i[1]); });
        if (m.length) $("janm").innerHTML = "<h3>Jan Aushadhi option for the medicine asked for</h3><p>Listed with the same ingredient and strength. Confirm with your pharmacist before switching.</p>" + m.slice(0, 3).map(MSJan.card).join("");
      }).catch(function () {});
      $("share").onclick = function () {
        var t = "Med Sense check\nAsked for: " + a.medicine + " (" + a.manufacturer.name + ")\nGiven: " + b.medicine + " (" + b.manufacturer.name + ")\nResult: " + v[1] + (r.diffs.length ? " (" + r.diffs.join(", ") + ")" : "") + "\nPlease confirm before I take it.";
        var btn = this;
        if (navigator.share) navigator.share({ text: t }).catch(function () {});
        else navigator.clipboard.writeText(t).then(function () { btn.textContent = "Copied"; }, function () { btn.textContent = "Could not copy"; });
      };
      $("verdict").scrollIntoView({ behavior: "smooth", block: "nearest" });
    }).catch(function () { if (n === run) out.innerHTML = '<div class="box">Could not load the details. Nothing has been checked.</div>'; });
  }

  /* Photo of a strip: text is read on the device; the person still picks the exact brand. */
  var lib;
  function ocr(k, file) {
    var out = $("l" + k); delete picked[k]; run++; $("out").innerHTML = "";
    out.innerHTML = '<div class="box">Reading the photo…</div>';
    lib = lib || new Promise(function (ok, no) {
      var s = document.createElement("script"); s.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
      s.onload = ok; s.onerror = function () { lib = null; no(); }; document.head.appendChild(s);
    });
    lib.then(function () { return Tesseract.recognize(file, "eng"); }).then(function (r) {
      var words = Array.from(new Set((r.data.text.match(/[A-Za-z][A-Za-z0-9-]{3,}/g) || [])))
        .filter(function (w) { return !/^(tablet|tablets|capsules?|contains|store|protect|schedule|warning|marketed|manufactured|dosage|film|coated)$/i.test(w); }).slice(0, 8);
      out.innerHTML = words.length ? "<p>Tap the brand name:</p>" + words.map(function (w) { return '<button type="button" class="mm-word">' + esc(w) + "</button>"; }).join("") : '<div class="box">Could not read it. Please type the name.</div>';
    }).catch(function () { out.innerHTML = '<div class="box">Photo reading is not available right now. Please type the name.</div>'; });
  }

  [1, 2].forEach(function (k) {
    var timer;
    $("q" + k).addEventListener("input", function () { delete picked[k]; run++; $("out").innerHTML = ""; clearTimeout(timer); timer = setTimeout(function () { search(k); }, 300); });
    $("p" + k).addEventListener("change", function () { if (this.files[0]) ocr(k, this.files[0]); this.value = ""; });
    $("l" + k).addEventListener("click", function (e) {
      var w = e.target.closest(".mm-word"), it = e.target.closest(".mm-item");
      if (w) { $("q" + k).value = w.textContent; search(k); }
      if (it) { picked[k] = it.dataset.id; $("q" + k).value = it.querySelector("b").textContent; $("l" + k).innerHTML = '<div class="box">✅ ' + it.innerHTML + "</div>"; show(); }
    });
  });
})();
