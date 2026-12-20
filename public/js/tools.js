/* Med Sense — My health tools: generics, interactions, reminders, dose log,
   cabinet, symptom helper, share card, quiz/flashcards. Lists stay in localStorage. */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var load = function (k) { try { return JSON.parse(localStorage.getItem(k)) || []; } catch (e) { return []; } };
  var save = function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  var loadObj = function (k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  var saveObj = function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  var M = {}, ING = {}, DIS = {};
  var core = function (s) {
    return String(s || "").toLowerCase().replace(/\(.*?\)/g, "").split(/\+|,| and /).map(function (x) { return x.trim(); }).filter(Boolean);
  };
  var find = function (n) {
    n = String(n || "").trim().toLowerCase();
    if (!n) return null;
    return Object.keys(M).find(function (k) { return k.toLowerCase() === n; }) ||
      Object.keys(M).find(function (k) { return k.toLowerCase().indexOf(n) === 0; }) || null;
  };
  var ingsOf = function (name) {
    var k = find(name);
    return core(k ? M[k].ingredient : name);
  };
  var today = function () { return new Date().toISOString().slice(0, 10); };

  // ---- Common high-risk educational pairs (ingredient keywords) ----
  // This is a small teaching list, not a complete interaction database.
  var PAIRS = [
    { a: ["warfarin", "acenocoumarol"], b: ["ibuprofen", "diclofenac", "naproxen", "aspirin", "nimesulide", "mefenamic"], level: "high",
      msg: "Blood thinners + NSAIDs can raise bleeding risk. Ask a doctor or pharmacist before combining." },
    { a: ["warfarin", "acenocoumarol"], b: ["paracetamol", "acetaminophen"], level: "moderate",
      msg: "High or repeated paracetamol doses can affect warfarin control. Stay within labeled amounts and get INR checked if used often." },
    { a: ["metformin"], b: ["contrast", "iodinated"], level: "high",
      msg: "Metformin is often paused around iodinated contrast scans. Follow the radiology / doctor instructions." },
    { a: ["methotrexate"], b: ["ibuprofen", "diclofenac", "naproxen", "nimesulide"], level: "high",
      msg: "NSAIDs can increase methotrexate levels and toxicity. Do not combine without specialist advice." },
    { a: ["ssri", "sertraline", "fluoxetine", "escitalopram", "paroxetine", "citalopram"], b: ["tramadol", "linezolid", "methylene blue"], level: "high",
      msg: "Risk of serotonin syndrome with some combinations. Seek professional advice before combining." },
    { a: ["ace inhibitor", "enalapril", "ramipril", "lisinopril", "perindopril", "telmisartan", "losartan", "olmesartan", "valsartan"], b: ["potassium", "spironolactone", "eplerenone"], level: "high",
      msg: "ACE inhibitors / ARBs with potassium or potassium-sparing diuretics can raise potassium. Monitoring is often needed." },
    { a: ["simvastatin", "atorvastatin", "rosuvastatin"], b: ["clarithromycin", "erythromycin", "itraconazole", "ketoconazole", "grapefruit"], level: "high",
      msg: "Some antibiotics/antifungals (and grapefruit) can raise statin levels and muscle-toxicity risk." },
    { a: ["sildenafil", "tadalafil", "vardenafil"], b: ["nitrate", "isosorbide", "nitroglycerin", "glyceryl trinitrate"], level: "high",
      msg: "Nitrates + PDE5 inhibitors can cause a dangerous drop in blood pressure. Never combine." },
    { a: ["lithium"], b: ["ibuprofen", "diclofenac", "naproxen", "enalapril", "ramipril", "hydrochlorothiazide"], level: "high",
      msg: "Several common medicines raise lithium levels. Levels and kidney function need monitoring." },
    { a: ["digoxin"], b: ["amiodarone", "verapamil", "clarithromycin"], level: "high",
      msg: "These combinations can raise digoxin levels. Dosing and monitoring usually need adjustment." },
    { a: ["ciprofloxacin", "levofloxacin", "ofloxacin", "moxifloxacin"], b: ["antacid", "calcium", "iron", "zinc", "sucralfate", "dairy"], level: "moderate",
      msg: "Minerals and antacids can block absorption of fluoroquinolones. Separate doses by a few hours." },
    { a: ["levothyroxine", "thyroxine"], b: ["calcium", "iron", "antacid", "sucralfate", "coffee"], level: "moderate",
      msg: "Calcium, iron and some foods reduce levothyroxine absorption. Take on an empty stomach, separate from these." },
    { a: ["alcohol", "ethanol"], b: ["metronidazole", "tinidazole"], level: "high",
      msg: "Alcohol with metronidazole/tinidazole can cause a severe reaction (flushing, vomiting, headache)." },
    { a: ["alcohol", "ethanol"], b: ["paracetamol", "acetaminophen", "methotrexate", "isoniazid"], level: "moderate",
      msg: "Alcohol plus these medicines increases liver strain. Avoid or minimise alcohol." },
    { a: ["maoi", "phenelzine", "tranylcypromine", "isocarboxazid", "selegiline"], b: ["ssri", "sertraline", "fluoxetine", "tramadol", "pseudoephedrine"], level: "high",
      msg: "MAOIs have many serious interactions. Only combine under specialist care." }
  ];

  // Tabs
  document.querySelectorAll(".tabs .chip").forEach(function (b) {
    b.onclick = function () {
      document.querySelectorAll(".tabs .chip").forEach(function (x) { x.classList.toggle("on", x === b); });
      document.querySelectorAll(".tool").forEach(function (t) { t.classList.toggle("on", t.id === b.dataset.t); });
      if (b.dataset.t === "log") drawLog();
      if (b.dataset.t === "cab") drawCab();
    };
  });
  function fromHash() {
    var t = document.querySelector('.tabs [data-t="' + location.hash.slice(1) + '"]');
    if (t) t.click();
  }
  fromHash();
  addEventListener("hashchange", fromHash);

  // 1. Generics
  function alt() {
    var k = find($("altq").value), out = $("altout");
    if (!k) { out.innerHTML = '<p class="lead">Not found in Med Sense. Try the full name, or use “Search all medicines”.</p>'; return; }
    var ings = core(M[k].ingredient);
    var same = Object.keys(M).filter(function (o) { return o !== k && core(M[o].ingredient).join("+") === ings.join("+"); });
    out.innerHTML = '<div class="box"><h3>' + esc(k) + '</h3><p><b>Active ingredient:</b> ' + esc(M[k].ingredient) + "</p>" +
      '<p class="hint">Ask the pharmacist for the generic “' + esc(ings.join(" + ")) + '”. Same ingredient, usually lower price at the same strength.</p></div>' +
      (same.length ? '<div class="box"><h3>Same ingredient in Med Sense</h3><p>' + same.map(esc).join(" · ") + "</p></div>" : "") +
      '<div class="box"><h3>Buy it cheaper in India</h3><p>Jan Aushadhi Kendras sell quality generics at low prices. <a href="https://janaushadhi.gov.in/" target="_blank" rel="noopener">Find products and stores on janaushadhi.gov.in</a>.</p></div>';
  }
  $("altgo").onclick = alt;
  $("altq").onkeydown = function (e) { if (e.key === "Enter") alt(); };

  // 2. Interactions
  function checkIx() {
    var names = [$("ix1").value, $("ix2").value, $("ix3").value, $("ix4").value]
      .map(function (s) { return s.trim(); }).filter(Boolean);
    var out = $("ixout");
    if (names.length < 2) {
      out.innerHTML = '<p class="lead">Enter at least two medicines.</p>';
      return;
    }
    var bags = names.map(function (n) {
      return { name: n, keys: ingsOf(n).concat([n.toLowerCase()]) };
    });
    var hits = [];
    for (var i = 0; i < bags.length; i++) {
      for (var j = i + 1; j < bags.length; j++) {
        PAIRS.forEach(function (p) {
          var left = bags[i].keys.some(function (k) { return p.a.some(function (a) { return k.indexOf(a) >= 0; }); });
          var right = bags[j].keys.some(function (k) { return p.b.some(function (b) { return k.indexOf(b) >= 0; }); });
          var left2 = bags[j].keys.some(function (k) { return p.a.some(function (a) { return k.indexOf(a) >= 0; }); });
          var right2 = bags[i].keys.some(function (k) { return p.b.some(function (b) { return k.indexOf(b) >= 0; }); });
          if ((left && right) || (left2 && right2)) {
            hits.push({ pair: bags[i].name + " + " + bags[j].name, level: p.level, msg: p.msg });
          }
        });
      }
    }
    // same-ingredient double dose
    var seen = {};
    bags.forEach(function (b) {
      ingsOf(b.name).forEach(function (g) {
        (seen[g] = seen[g] || []).push(b.name);
      });
    });
    Object.keys(seen).forEach(function (g) {
      if (seen[g].length > 1) {
        hits.push({
          pair: seen[g].join(" + "),
          level: "moderate",
          msg: "Same active ingredient (“" + g + "”) appears more than once. This can mean an accidental double dose."
        });
      }
    });
    if (!hits.length) {
      out.innerHTML = '<div class="box okbox"><h3>No common high-risk pairs found in our short list</h3>' +
        '<p>That does <b>not</b> mean the combination is safe. Many interactions are dose-, disease- or person-specific. Still check with a pharmacist.</p></div>';
      return;
    }
    // de-dupe by pair+msg
    var uniq = [], keyset = {};
    hits.forEach(function (h) {
      var k = h.pair + "|" + h.msg;
      if (!keyset[k]) { keyset[k] = 1; uniq.push(h); }
    });
    out.innerHTML = uniq.map(function (h) {
      var cls = h.level === "high" ? "danger" : "warn";
      var label = h.level === "high" ? "High caution" : "Moderate caution";
      return '<div class="box ' + cls + '"><h3>' + esc(label) + ' — ' + esc(h.pair) + '</h3><p>' + esc(h.msg) + "</p></div>";
    }).join("") +
      '<p class="hint">Educational list only. Confirm every combination with a professional.</p>';
  }
  $("ixgo").onclick = checkIx;

  // 3. Reminders
  var RK = "medsense-reminders";
  function drawRem() {
    var r = load(RK);
    $("remout").innerHTML = r.map(function (x, i) {
      return '<div class="box item"><span><b>' + esc(x.t) + "</b> — " + esc(x.n) + '</span><button data-i="' + i + '">Remove</button></div>';
    }).join("") || '<p class="hint">No reminders yet.</p>';
    $("remout").querySelectorAll("button").forEach(function (b) {
      b.onclick = function () {
        var r = load(RK); r.splice(+b.dataset.i, 1); save(RK, r); drawRem(); syncRem(); drawLog();
      };
    });
  }
  $("remadd").onclick = function () {
    var n = $("remn").value.trim(), t = $("remt").value;
    if (!n || !t) return;
    var r = load(RK); r.push({ n: n, t: t }); r.sort(function (a, b) { return a.t < b.t ? -1 : 1; });
    save(RK, r); $("remn").value = ""; drawRem(); syncRem(); drawLog();
  };
  function syncRem() { if (window.MSPush) MSPush.syncReminders(load(RK)); }
  var fired = {}, pushOn = false;
  setInterval(function () {
    if (pushOn) return;
    var d = new Date(), now = ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
    load(RK).forEach(function (x) {
      var key = d.toDateString() + x.t + x.n;
      if (x.t !== now || fired[key]) return;
      fired[key] = 1;
      var msg = "Time for " + x.n;
      if (window.MSTing) MSTing.play();
      if ("Notification" in window && Notification.permission === "granted") {
        try {
          new Notification("Med Sense reminder", { body: msg, icon: "img/icon-192.png", silent: false });
        } catch (e) { alert("⏰ " + msg); }
      } else alert("⏰ " + msg);
    });
  }, 20000);

  // 4. Dose log
  var LK = "medsense-doselog"; // { day: "YYYY-MM-DD", taken: { "08:00|Med": true }, streak: n, lastDay: "..." }
  function drawLog() {
    var state = loadObj(LK, { day: today(), taken: {}, streak: 0, lastDay: "" });
    if (state.day !== today()) {
      // new day — update streak if previous day had any taken entries
      var had = Object.keys(state.taken || {}).length > 0;
      if (state.lastDay) {
        var prev = new Date(state.day + "T12:00:00");
        var expected = new Date(prev); expected.setDate(expected.getDate() + 1);
        var expStr = expected.toISOString().slice(0, 10);
        if (today() === expStr && had) state.streak = (state.streak || 0) + 1;
        else if (today() !== state.day) state.streak = had && today() === expStr ? (state.streak || 0) + 1 : 0;
      }
      state.lastDay = state.day;
      state.day = today();
      state.taken = {};
      saveObj(LK, state);
    }
    $("logstreak").textContent = "Streak: " + (state.streak || 0) + " day" + ((state.streak || 0) === 1 ? "" : "s");
    var r = load(RK);
    if (!r.length) {
      $("logout").innerHTML = '<p class="hint">Add dose reminders first (⏰ Reminders tab). They appear here so you can tick them off.</p>';
      return;
    }
    $("logout").innerHTML = r.map(function (x) {
      var key = x.t + "|" + x.n;
      var on = !!(state.taken && state.taken[key]);
      return '<div class="box item ' + (on ? "okbox" : "") + '"><span><b>' + esc(x.t) + "</b> — " + esc(x.n) +
        '</span><button data-k="' + esc(key) + '">' + (on ? "✓ Taken" : "Mark taken") + "</button></div>";
    }).join("");
    $("logout").querySelectorAll("button").forEach(function (b) {
      b.onclick = function () {
        var st = loadObj(LK, { day: today(), taken: {}, streak: 0, lastDay: "" });
        if (st.day !== today()) { st.day = today(); st.taken = {}; }
        st.taken = st.taken || {};
        if (st.taken[b.dataset.k]) delete st.taken[b.dataset.k];
        else st.taken[b.dataset.k] = true;
        saveObj(LK, st);
        drawLog();
      };
    });
  }
  $("logclear").onclick = function () {
    var st = loadObj(LK, { day: today(), taken: {}, streak: 0, lastDay: "" });
    st.day = today(); st.taken = {}; saveObj(LK, st); drawLog();
  };

  // 5. Cabinet (expiry + qty)
  var CK = "medsense-cabinet";
  function drawCab() {
    var c = load(CK), td = today(), soon = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
    var seen = {}, dup = [];
    c.forEach(function (x) {
      ingsOf(x.n).forEach(function (g) { (seen[g] = seen[g] || []).push(x.n); });
    });
    Object.keys(seen).forEach(function (g) {
      if (seen[g].length > 1) dup.push("<b>" + esc(g) + "</b> is in " + seen[g].map(esc).join(" and "));
    });
    var alerts = [];
    c.forEach(function (x) {
      if (x.d < td) alerts.push("❌ <b>" + esc(x.n) + "</b> expired on " + esc(x.d));
      else if (x.d <= soon) alerts.push("⚠️ <b>" + esc(x.n) + "</b> expires on " + esc(x.d));
      if (typeof x.q === "number" && x.q <= 5) alerts.push("📦 <b>" + esc(x.n) + "</b> low stock (" + x.q + " left)");
    });
    $("cabout").innerHTML =
      (alerts.length ? '<div class="box warn"><h3>Alerts</h3><p>' + alerts.join("<br>") + "</p></div>" : "") +
      (dup.length ? '<div class="box warn"><h3>⚠️ Same ingredient twice</h3><p>' + dup.join("<br>") +
        '</p><p class="hint">Taking both together can mean a double dose. Check with a pharmacist.</p></div>' : "") +
      (c.map(function (x, i) {
        var st = x.d < td ? ["expired", "❌ Expired"] : x.d <= soon ? ["soon", "⚠️ Expires soon"] : ["", "✅ OK"];
        if (typeof x.q === "number" && x.q <= 5) st[0] = st[0] || "low";
        var qty = typeof x.q === "number" ? " · qty " + x.q : "";
        return '<div class="box item ' + st[0] + '"><span><b>' + esc(x.n) + "</b> — expires " + esc(x.d) + qty + " · " + st[1] +
          '</span><span><button data-act="dec" data-i="' + i + '" title="Use one">−1</button> ' +
          '<button data-act="rm" data-i="' + i + '">Remove</button></span></div>';
      }).join("") || '<p class="hint">Your cabinet is empty.</p>');
    $("cabout").querySelectorAll("button").forEach(function (b) {
      b.onclick = function () {
        var list = load(CK), i = +b.dataset.i;
        if (b.dataset.act === "rm") list.splice(i, 1);
        else if (b.dataset.act === "dec" && list[i]) {
          list[i].q = Math.max(0, (typeof list[i].q === "number" ? list[i].q : 1) - 1);
        }
        save(CK, list); drawCab();
      };
    });
  }
  $("cabadd").onclick = function () {
    var n = $("cabn").value.trim(), d = $("cabd").value, q = parseInt($("cabq").value, 10);
    if (!n || !d) return;
    var c = load(CK);
    c.push({ n: n, d: d, q: isNaN(q) ? undefined : q });
    c.sort(function (a, b) { return a.d < b.d ? -1 : 1; });
    save(CK, c); $("cabn").value = ""; $("cabq").value = ""; drawCab();
  };

  // 6. Symptom helper
  var SUGGEST = ["fever", "cough", "sore throat", "runny nose", "headache", "stomach pain", "vomiting", "diarrhea", "rash", "joint pain", "chest pain", "breathlessness"];
  $("symchips").innerHTML = SUGGEST.map(function (s) {
    return '<button type="button" class="chip-sm" data-s="' + esc(s) + '">' + esc(s) + "</button>";
  }).join("");
  $("symchips").querySelectorAll("button").forEach(function (b) {
    b.onclick = function () {
      var t = $("symq");
      t.value = (t.value ? t.value.replace(/\s*,\s*$/, "") + ", " : "") + b.dataset.s;
    };
  });
  function scoreDisease(q, name, rec) {
    var blob = (name + " " + (rec.symptoms || "") + " " + (rec.category || "")).toLowerCase();
    var words = q.toLowerCase().split(/[^a-z0-9+]+/).filter(function (w) { return w.length > 2; });
    var score = 0;
    words.forEach(function (w) { if (blob.indexOf(w) >= 0) score += 1; });
    return score;
  }
  function runSym() {
    var q = $("symq").value.trim(), out = $("symout");
    if (q.length < 3) { out.innerHTML = '<p class="lead">Type a few symptoms first.</p>'; return; }
    var ranked = Object.keys(DIS).map(function (name) {
      return { name: name, score: scoreDisease(q, name, DIS[name]), rec: DIS[name] };
    }).filter(function (x) { return x.score > 0; })
      .sort(function (a, b) { return b.score - a.score || a.name.localeCompare(b.name); })
      .slice(0, 6);
    if (!ranked.length) {
      out.innerHTML = '<div class="box"><h3>No close match in Med Sense topics</h3><p>Try different words, or browse Diseases on the dashboard. If symptoms are severe or worrying, seek care now.</p></div>';
      return;
    }
    out.innerHTML = '<div class="box danger"><h3>Not a diagnosis</h3><p>These are educational topics that mention similar words. Many conditions share symptoms. See a qualified professional for personal advice.</p></div>' +
      ranked.map(function (x) {
        return '<div class="box"><h3><a href="index.html#d/' + encodeURIComponent(x.name) + '">' + esc(x.name) + "</a></h3>" +
          (x.rec.category ? "<p><b>Category:</b> " + esc(x.rec.category) + "</p>" : "") +
          (x.rec.symptoms ? "<p><b>Typical symptoms (educational):</b> " + esc(x.rec.symptoms) + "</p>" : "") +
          (x.rec.warningSigns && x.rec.warningSigns.length ? "<p><b>Warning signs:</b> " + esc(x.rec.warningSigns.slice(0, 3).join("; ")) + "</p>" : "") +
          "</div>";
      }).join("");
  }
  $("symgo").onclick = runSym;

  // 7. Share card
  function shareCard() {
    var k = find($("shareq").value), out = $("shareout");
    if (!k) { out.innerHTML = '<p class="lead">Medicine not found in Med Sense data.</p>'; return; }
    var m = M[k];
    var text = "Med Sense — " + k + "\n" +
      "Ingredient: " + (m.ingredient || "—") + "\n" +
      (m.purpose ? "Purpose: " + m.purpose + "\n" : "") +
      (m.uses ? "Uses (educational): " + m.uses + "\n" : "") +
      (m.precautions ? "Precautions: " + m.precautions + "\n" : "") +
      "\nEducational only — confirm with a doctor or pharmacist.\nhttps://medsense.app";
    out.innerHTML = '<div class="share-card" id="sharetext">' + esc(text).replace(/\n/g, "<br>") + "</div>" +
      '<div class="row" style="margin-top:12px"><button id="sharecopy">Copy text</button>' +
      (navigator.share ? '<button id="sharesys" class="opt">Share…</button>' : "") + "</div>";
    $("sharecopy").onclick = function () {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { alert("Copied."); }).catch(function () { prompt("Copy:", text); });
      } else prompt("Copy:", text);
    };
    var sys = $("sharesys");
    if (sys) sys.onclick = function () {
      navigator.share({ title: "Med Sense — " + k, text: text }).catch(function () {});
    };
  }
  $("sharego").onclick = shareCard;
  $("shareq").onkeydown = function (e) { if (e.key === "Enter") shareCard(); };

  // 8. Quiz + flashcards
  var score = 0, asked = 0, mode = "quiz";
  function setMode(m) {
    mode = m;
    $("qmode-quiz").classList.toggle("on", m === "quiz");
    $("qmode-flash").classList.toggle("on", m === "flash");
    if (m === "quiz") quiz(); else flash();
  }
  $("qmode-quiz").onclick = function () { setMode("quiz"); };
  $("qmode-flash").onclick = function () { setMode("flash"); };

  function quiz() {
    var names = Object.keys(ING), classes = Array.from(new Set(names.map(function (n) { return ING[n].class; }).filter(Boolean)));
    if (classes.length < 4) { $("quizbox").innerHTML = "<p>Quiz data unavailable.</p>"; return; }
    var q = names[Math.floor(Math.random() * names.length)], right = ING[q].class;
    var opts = [right];
    while (opts.length < 4) {
      var c = classes[Math.floor(Math.random() * classes.length)];
      if (opts.indexOf(c) < 0) opts.push(c);
    }
    opts.sort(function () { return Math.random() - 0.5; });
    $("quizbox").innerHTML = '<p class="hint">Score: ' + score + " / " + asked + "</p><h3>Which class does <b>" + esc(q) + "</b> belong to?</h3>" +
      '<div class="opts">' + opts.map(function (o) { return '<button class="opt">' + esc(o) + "</button>"; }).join("") + "</div>";
    $("quizbox").querySelectorAll(".opt").forEach(function (b) {
      b.onclick = function () {
        asked++;
        if (b.textContent === right) score++;
        $("quizbox").querySelectorAll(".opt").forEach(function (x) {
          x.disabled = true;
          x.classList.add(x.textContent === right ? "ok" : x === b ? "no" : "z");
        });
        var nx = document.createElement("button");
        nx.className = "opt"; nx.textContent = "Next question →"; nx.onclick = quiz;
        $("quizbox").appendChild(nx);
      };
    });
  }
  function flash() {
    var names = Object.keys(ING);
    if (!names.length) { $("quizbox").innerHTML = "<p>No ingredient data.</p>"; return; }
    var q = names[Math.floor(Math.random() * names.length)];
    var rec = ING[q];
    $("quizbox").innerHTML = '<h3>' + esc(q) + '</h3><p class="hint">Tap reveal for class / notes</p>' +
      '<div class="opts"><button class="opt" id="reveal">Reveal</button><button class="opt" id="nextf">Next card →</button></div>' +
      '<div id="flashans" hidden class="box" style="margin-top:12px"></div>';
    $("reveal").onclick = function () {
      $("flashans").hidden = false;
      $("flashans").innerHTML = "<p><b>Class:</b> " + esc(rec.class || "—") + "</p>" +
        (rec.notes ? "<p>" + esc(rec.notes) + "</p>" : "");
    };
    $("nextf").onclick = flash;
  }

  // Notifications + large text
  function drawNotify() {
    if (!window.MSPush) return;
    // Also probe server config so we can show why enable might fail
    var serverHint = Promise.resolve(null);
    try {
      serverHint = fetch("/api/push/config").then(function (r) { return r.json(); }).catch(function () { return null; });
    } catch (e) {}
    Promise.all([MSPush.status(), serverHint]).then(function (pair) {
      var st = pair[0], cfg = pair[1];
      pushOn = st === "on";
      if (pushOn) syncRem();
      var msg = {
        on: "✅ Notifications are on. Reminders can arrive even when Med Sense is closed.",
        off: "Notifications are off.",
        blocked: "Notifications are blocked. Allow them for this site in browser settings.",
        "ios-install": "On iPhone: Share → Add to Home Screen, open from the icon, then turn notifications on (iOS 16.4+).",
        unsupported: "This browser doesn't support notifications.",
        "server-error": "Notifications are allowed here, but the server could not register this device."
      }[st] || ("Status: " + st);
      if (st === "off" && cfg && cfg.enabled === false) {
        msg += " Server: " + (cfg.reason || "push not configured");
      }
      if (st === "off" && cfg && cfg.enabled === true) {
        msg += " Server is ready — tap Turn on.";
      }
      $("nstatus").textContent = msg;
      $("non").hidden = st !== "off";
      $("noff").hidden = st !== "on";
      var bell = document.querySelector(".bell");
      if (bell) bell.classList.toggle("live", pushOn);
    });
  }
  $("non").onclick = function () {
    if (!window.MSPush) {
      $("nstatus").textContent = "Push helper failed to load. Refresh the page.";
      return;
    }
    $("non").disabled = true;
    $("nstatus").textContent = "Turning on…";
    MSPush.enable()
      .then(function () { return MSPush.syncReminders(load(RK)); })
      .then(function () {
        $("nstatus").textContent = "✅ Notifications are on. Reminders can arrive even when Med Sense is closed.";
      })
      .catch(function (e) {
        var msg = (e && e.message) || String(e);
        $("nstatus").textContent = "Could not turn on: " + msg;
        try { alert(msg); } catch (err) {}
      })
      .then(function () {
        $("non").disabled = false;
        drawNotify();
      });
  };
  $("noff").onclick = function () {
    if (!window.MSPush) return;
    $("noff").disabled = true;
    MSPush.disable()
      .catch(function () {})
      .then(function () { $("noff").disabled = false; drawNotify(); });
  };
  $("ncheck").onclick = function () {
    var box = $("ndiag"); box.hidden = false; box.textContent = "Checking…";
    if (!window.MSPush) { box.textContent = "Push helper failed to load. Refresh the page."; return; }
    MSPush.report().then(function (t) { box.textContent = t; });
  };
  $("ntest").onclick = function () {
    var box = $("ndiag"); box.hidden = false; box.textContent = "Sending a test notification…";
    if (!window.MSPush) { box.textContent = "Push helper failed to load. Refresh the page."; return; }
    $("ntest").disabled = true;
    MSPush.sendTest().then(function (r) {
      box.textContent = (r.ok ? "✅ " : "❌ ") + r.message;
      $("ntest").disabled = false;
    });
  };
  $("bigtext").onclick = function () {
    document.body.classList.toggle("large-text");
    try { localStorage.setItem("medsense-large", document.body.classList.contains("large-text") ? "1" : "0"); } catch (e) {}
  };
  try { if (localStorage.getItem("medsense-large") === "1") document.body.classList.add("large-text"); } catch (e) {}
  drawNotify();

  // Load data
  Promise.all([
    fetch("data/medicines.json").then(function (r) { return r.json(); }),
    fetch("data/ingredients.json").then(function (r) { return r.json(); }),
    fetch("data/diseases.json").then(function (r) { return r.json(); }).catch(function () { return {}; })
  ]).then(function (d) {
    M = d[0]; ING = d[1]; DIS = d[2] || {};
    $("medlist").innerHTML = Object.keys(M).sort().map(function (n) { return '<option value="' + esc(n) + '">'; }).join("");
    drawRem(); drawCab(); drawLog();
  }).catch(function () {
    $("altout").innerHTML = '<p class="lead">Could not load medicine data. Check your connection.</p>';
  });
})();
