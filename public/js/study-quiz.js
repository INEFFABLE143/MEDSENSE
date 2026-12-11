/* Med Sense — student quiz + flashcards (Medicine Study Library). */
(function () {
  var box = document.getElementById("quizbox");
  if (!box) return;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  };
  var ING = {}, score = 0, asked = 0, mode = "quiz";

  function setMode(m) {
    mode = m;
    var q = $("qmode-quiz"), f = $("qmode-flash");
    if (q) q.classList.toggle("on", m === "quiz");
    if (f) f.classList.toggle("on", m === "flash");
    if (m === "quiz") quiz(); else flash();
  }
  if ($("qmode-quiz")) $("qmode-quiz").onclick = function () { setMode("quiz"); };
  if ($("qmode-flash")) $("qmode-flash").onclick = function () { setMode("flash"); };

  function quiz() {
    var names = Object.keys(ING);
    var classes = Array.from(new Set(names.map(function (n) { return ING[n].class; }).filter(Boolean)));
    if (classes.length < 4) {
      box.innerHTML = "<p class=\"hint\">Quiz data is still loading…</p>";
      return;
    }
    var q = names[Math.floor(Math.random() * names.length)];
    var right = ING[q].class;
    var opts = [right];
    while (opts.length < 4) {
      var c = classes[Math.floor(Math.random() * classes.length)];
      if (opts.indexOf(c) < 0) opts.push(c);
    }
    opts.sort(function () { return Math.random() - 0.5; });
    box.innerHTML =
      '<p class="hint">Score: ' + score + " / " + asked + "</p>" +
      "<h3 style=\"margin:8px 0;font-size:17px;color:var(--pine,#0a4d4e)\">Which class does <b>" + esc(q) + "</b> belong to?</h3>" +
      '<div class="opts">' + opts.map(function (o) { return '<button type="button" class="opt">' + esc(o) + "</button>"; }).join("") + "</div>";
    box.querySelectorAll(".opt").forEach(function (b) {
      b.onclick = function () {
        asked++;
        if (b.textContent === right) score++;
        box.querySelectorAll(".opt").forEach(function (x) {
          x.disabled = true;
          x.classList.add(x.textContent === right ? "ok" : x === b ? "no" : "z");
        });
        var nx = document.createElement("button");
        nx.type = "button";
        nx.className = "opt";
        nx.textContent = "Next question →";
        nx.onclick = quiz;
        box.appendChild(nx);
      };
    });
  }

  function flash() {
    var names = Object.keys(ING);
    if (!names.length) {
      box.innerHTML = "<p class=\"hint\">No ingredient data yet.</p>";
      return;
    }
    var q = names[Math.floor(Math.random() * names.length)];
    var rec = ING[q];
    box.innerHTML =
      "<h3 style=\"margin:0 0 6px;color:var(--pine,#0a4d4e)\">" + esc(q) + "</h3>" +
      '<p class="hint">Tap reveal for class / notes</p>' +
      '<div class="opts"><button type="button" class="opt" id="reveal">Reveal</button>' +
      '<button type="button" class="opt" id="nextf">Next card →</button></div>' +
      '<div id="flashans" hidden style="margin-top:12px;padding:12px 14px;border-radius:12px;background:var(--mist,#eaf6f3)"></div>';
    $("reveal").onclick = function () {
      var a = $("flashans");
      a.hidden = false;
      a.innerHTML = "<p><b>Class:</b> " + esc(rec.class || "—") + "</p>" +
        (rec.notes ? "<p>" + esc(rec.notes) + "</p>" : "");
    };
    $("nextf").onclick = flash;
  }

  fetch("data/ingredients.json")
    .then(function (r) { return r.json(); })
    .then(function (d) {
      ING = d || {};
      setMode("quiz");
    })
    .catch(function () {
      box.innerHTML = "<p class=\"hint\">Could not load ingredient data for the quiz.</p>";
    });

  // Deep link #study
  if (location.hash === "#study") {
    setTimeout(function () {
      var el = document.getElementById("study");
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 200);
  }
})();
