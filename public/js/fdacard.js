/* Renders openFDA, DailyMed (NLM), MedlinePlus Connect, and PubChem results as a card. */
(function () {
  var css =
    ".fda-card{border:1.5px solid var(--line);border-radius:18px;background:var(--paper);overflow:hidden;margin:12px 0}" +
    ".fda-head{padding:16px 20px;border-bottom:1px solid var(--line)}" +
    ".fda-head h3{margin:6px 0 2px;color:var(--pine)}.fda-head p{color:var(--muted);font-size:14px;margin:0}" +
    ".fda-badge{display:inline-block;background:var(--pine);color:#fff;font-size:12px;font-weight:700;padding:2px 10px;border-radius:99px}" +
    ".fda-card details{padding:12px 20px;border-bottom:1px solid var(--line)}" +
    ".fda-card summary{cursor:pointer;font-weight:700;color:var(--pine)}" +
    ".fda-card details p{margin:8px 0 0;font-size:14px;line-height:1.6}" +
    ".fda-list{margin:8px 0 0 18px;font-size:14px;line-height:1.6}" +
    ".fda-box{margin:0;padding:12px 20px;background:#3a1a1a1a;border-bottom:1px solid #e05555;color:inherit;font-size:14px}" +
    ".fda-src{padding:12px 20px;font-size:13px;color:var(--muted);margin:0}";
  var st = document.createElement("style");
  st.textContent = css;
  document.head.appendChild(st);

  function esc(t) {
    return String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
  }

  var SECTIONS = [
    ["Uses", "uses", true], ["Warnings", "warnings", true], ["Do not use if", "doNotUse", false],
    ["Stop use and ask a doctor if", "stopUse", false], ["Contraindications", "contraindications", false],
    ["Side effects (adverse reactions)", "adverseReactions", false], ["Interactions", "interactions", false],
    ["Pregnancy / breastfeeding", "pregnancy", false], ["Use in children", "pediatric", false],
  ];

  window.renderFdaCard = function (ext) {
    if (!ext) return "";
    var hasFda = !!(ext.found && ext.label);
    var dm = Array.isArray(ext.dailymed) ? ext.dailymed : [];
    var mp = Array.isArray(ext.medlineplus) ? ext.medlineplus : [];
    var pc = ext.pubchem && Array.isArray(ext.pubchem.synonyms) && ext.pubchem.synonyms.length ? ext.pubchem : null;
    if (!hasFda && !dm.length && !mp.length) return "";

    var l = ext.label || {};
    var title = hasFda
      ? (l.brandNames[0] || l.genericNames[0] || ext.searchedAs || ext.query)
      : (ext.searchedAs || ext.query);
    var sub = hasFda
      ? [l.genericNames[0], l.activeIngredient && !l.genericNames[0] ? l.activeIngredient : null, l.manufacturer, (l.route || []).join(", ")].filter(Boolean).join(" · ")
      : "Open clinical drug reference";

    var h = '<div class="fda-card"><div class="fda-head"><span class="fda-badge">' +
      (hasFda ? "U.S. FDA / NLM drug label" : "NLM clinical reference") +
      "</span><h3>" + esc(title) + "</h3><p>" + esc(sub) + "</p></div>";

    if (hasFda && l.boxedWarning) {
      h += '<p class="fda-box"><b>🚨 Boxed warning:</b> ' + esc(l.boxedWarning) + "</p>";
    }
    if (hasFda) {
      SECTIONS.forEach(function (s) {
        if (l[s[1]]) h += "<details" + (s[2] ? " open" : "") + "><summary>" + esc(s[0]) + "</summary><p>" + esc(l[s[1]]) + "</p></details>";
      });
    }
    if (mp.length) {
      h += "<details open><summary>Patient guide (MedlinePlus / NLM)</summary><ul class=\"fda-list\">" +
        mp.map(function (item) {
          return '<li><a href="' + esc(item.url) + '" target="_blank" rel="noopener noreferrer">' + esc(item.title) + "</a>" +
            (item.summary ? " — " + esc(item.summary) : "") + "</li>";
        }).join("") + "</ul></details>";
    }
    if (dm.length) {
      h += "<details><summary>Official DailyMed Labels (NLM)</summary><ul class=\"fda-list\">" +
        dm.map(function (item) {
          return '<li><a href="' + esc(item.url) + '" target="_blank" rel="noopener noreferrer">' + esc(item.title) + "</a>" +
            (item.publishedDate ? " <small>(" + esc(item.publishedDate) + ")</small>" : "") + "</li>";
        }).join("") + "</ul></details>";
    }
    if (pc) {
      h += "<details><summary>Other chemical / salt names (PubChem)</summary><p>" + esc(pc.synonyms.join(", ")) + "</p></details>";
    }

    h += '<p class="fda-src">Sources: openFDA, DailyMed, MedlinePlus Connect &amp; PubChem (U.S. FDA / NIH / NLM)' +
      (hasFda && l.labelDate ? ", label dated " + esc(l.labelDate) : "") +
      (ext.searchedAs && ext.searchedAs !== String(ext.query).toLowerCase() ? '. Searched as "' + esc(ext.searchedAs) + '"' : "") +
      ". Brand names, strengths, approved uses and availability can differ in India. Educational only. Check your own pack and ask a doctor or pharmacist.</p></div>";
    return h;
  };
})();
