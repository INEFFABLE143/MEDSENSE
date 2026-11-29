/* Med Sense: Indian Drug Directory (DISB by C-DAC). Talks to /api/disb/*.
   Search page at drug-directory.html?q=...&t=all|brand|generic|substance
   Detail pages by hash: #brand/ID  #generic/ID  #substance/ID  #mfr/ID                         */
(function () {
  var out = document.getElementById("out"), qi = document.getElementById("q"), tabs = document.getElementById("tabs");
  var type = "all", PAGE = 10;

  function esc(t) { return String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;"); }
  function api(u) {
    return fetch(u).then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || "Request failed"); return d; }); });
  }
  function kv(rows) {
    rows = rows.filter(function (r) { return r[1] != null && r[1] !== ""; });
    return rows.length ? '<dl class="kv">' + rows.map(function (r) { return "<dt>" + esc(r[0]) + "</dt><dd>" + (r[2] ? r[1] : esc(r[1])) + "</dd>"; }).join("") + "</dl>" : "";
  }
  function box(title, inner, cls) { return inner ? '<div class="box ' + (cls || "") + '"><h3>' + esc(title) + "</h3>" + inner + "</div>" : ""; }
  function lnk(kind, id, text) { return '<a class="lnk" href="#' + kind + "/" + encodeURIComponent(id) + '">' + esc(text) + "</a>"; }
  function loading() { out.innerHTML = '<p class="lead">Loading...</p>'; }
  function fail(e) { out.innerHTML = '<div class="box warn"><h3>Could not load</h3><p>' + esc(e.message) + ' Make sure the server is running (<b>npm start</b>).</p></div>'; }
  function para(t) { return t ? "<p>" + esc(t) + "</p>" : ""; }

  /* ---------- result rows ---------- */
  function brandRow(b) {
    return '<a class="item" href="#brand/' + esc(b.id) + '"><b>' + esc(b.brand) + "</b> <span class=\"badge\">" + esc(b.manufacturer) + "</span><small>" + esc(b.medicine) + "</small></a>";
  }
  function genericRow(g) {
    return '<a class="item" href="#generic/' + esc(g.id) + '"><b>' + esc(g.name) + "</b><small>" + esc(g.form) + " &middot; " + g.brandCount + " brand" + (g.brandCount === 1 ? "" : "s") + "</small></a>";
  }
  function substanceRow(s) {
    var extra = [s.synonyms && s.synonyms.length ? "Also: " + s.synonyms.slice(0, 3).join(", ") : "", s.genericCount + " generic form" + (s.genericCount === 1 ? "" : "s")].filter(Boolean).join(" · ");
    return '<a class="item" href="#substance/' + esc(s.id) + '"><b>' + esc(s.name) + "</b><small>" + esc(extra) + "</small></a>";
  }
  var ROW = { brands: brandRow, generics: genericRow, substances: substanceRow };
  var LABEL = { brands: "Brands", generics: "Generic medicines", substances: "Active substances" };
  var TYPE = { brands: "brand", generics: "generic", substances: "substance" };

  function section(key, res, term) {
    if (!res) return "";
    var h = "<h2>" + LABEL[key] + ' <span class="badge">' + res.total + "</span></h2>";
    if (!res.total) return h + '<p class="hint">No match.</p>';
    h += '<div class="list" id="L-' + key + '">' + res.items.map(ROW[key]).join("") + "</div>";
    if (res.total > res.items.length) h += '<button type="button" class="more" data-more="' + key + '" data-off="' + res.items.length + '" data-term="' + esc(term) + '">Show more (' + (res.total - res.items.length) + " left)</button>";
    return h;
  }

  function search(term, push) {
    term = term.trim(); if (term.length < 2) return;
    qi.value = term;
    if (push !== false) history.pushState(null, "", "?q=" + encodeURIComponent(term) + "&t=" + type);
    loading();
    api("/api/disb/search?q=" + encodeURIComponent(term) + "&type=" + type + "&limit=" + PAGE).then(function (d) {
      var any = ["brands", "generics", "substances"].some(function (k) { return d[k] && d[k].total; });
      var h = ["brands", "generics", "substances"].map(function (k) { return section(k, d[k], term); }).join("");
      if (!any) h = '<div class="box warn"><h3>No match found for "' + esc(term) + '"</h3><p>Try the generic (ingredient) name or check the spelling.</p></div>';
      out.innerHTML = h;
    }).catch(fail);
  }

  /* ---------- detail pages ---------- */
  function genericBody(g) {
    var ing = g.ingredients && g.ingredients.length ?
      '<table class="t"><thead><tr><th>Ingredient</th><th>Strength</th></tr></thead><tbody>' + g.ingredients.map(function (i) {
        var amt = i.amount ? i.amount.split("/") : []; // "500/1" per "milligram/Tablet"
        var u = (i.unit || "").split("/");
        var s = amt[0] ? amt[0] + " " + u[0] + (u[1] ? " per " + (amt[1] && amt[1] !== "1" ? amt[1] + " " : "") + u[1] : "") : "";
        return "<tr><td>" + (i.substance ? lnk("substance", i.id, i.name) : esc(i.name)) + "</td><td>" + esc(s) + "</td></tr>";
      }).join("") + "</tbody></table>" : "";
    var tags = (g.source || []).concat(g.schedule ? [g.schedule] : []).map(function (x) { return '<span class="badge">' + esc(x) + "</span> "; }).join("");
    return box("Composition", ing) +
      box("Details", kv([["Dose form", g.form], ["Route", (g.routes || []).join(", ")], ["Drug type", (g.drugTypes || []).join(", ")], ["Listed in", tags, true], ["SNOMED CT code", g.id], ["Last updated", g.updated]])) +
      box("Indications", para(g.indications)) + box("Contraindications", para(g.contraindications), "warn") +
      box("Interactions with other drugs", para(g.interactions));
  }
  function strip(h) { return h.replace(/<p><\/p>/g, "") ; }

  function showBrand(id) {
    loading();
    api("/api/disb/brand/" + encodeURIComponent(id)).then(function (b) {
      var g = b.generic, lic = b.licenseStatus && b.licenseStatus !== "UNKNOWN" ? b.licenseStatus : (b.licenseStatus ? "Not recorded in DISB" : "");
      var h = '<a class="lnk crumb" href="drug-directory.html">&larr; Directory</a><span class="badge">Brand</span><h2 style="margin-top:6px">' + esc(b.brand) + '</h2><p class="lead">' + esc(b.medicine) + "</p>" +
        box("Product", kv([
          ["Manufacturer", lnk("mfr", b.manufacturer.id, b.manufacturer.name) + (b.manufacturer.country ? " (" + esc(b.manufacturer.country) + ")" : ""), true],
          ["Licence status", lic], ["Licence number", b.licenseNumber], ["Excipients", b.excipient],
          ["Generic", g ? lnk("generic", g.id, g.name) : b.genericName, !!g],
          ["Product SNOMED CT code", b.id], ["Brand SNOMED CT code", b.brandId], ["Last updated", b.updated]]));
      if (g) {
        h += "<h2>About the generic: " + esc(g.name) + "</h2>" + strip(genericBody(g));
        var others = g.brands.filter(function (x) { return x.id !== b.id; });
        if (others.length) {
          h += "<h2>Other brands of the same generic <span class=\"badge\">" + (g.brandTotal - 1) + "</span></h2><div class=\"list\">" + others.slice(0, 25).map(brandRow).join("") + "</div>" +
            (g.brandTotal > 41 ? '<p class="hint">Showing a few. ' + lnk("generic", g.id, "See all " + g.brandTotal + " brands") + "</p>" : "");
        }
      }
      out.innerHTML = h;
      document.title = "Med Sense - " + b.brand;
    }).catch(fail);
  }

  function brandPager(g, id) {
    return g.brandTotal > g.brands.length + g.brandOffset ?
      '<button type="button" class="more" data-gmore="' + esc(id) + '" data-off="' + (g.brandOffset + g.brands.length) + '">Show more (' + (g.brandTotal - g.brandOffset - g.brands.length) + " left)</button>" : "";
  }
  function showGeneric(id) {
    loading();
    api("/api/disb/generic/" + encodeURIComponent(id) + "?limit=30").then(function (g) {
      var h = '<a class="lnk crumb" href="drug-directory.html">&larr; Directory</a><span class="badge">Generic medicine</span><h2 style="margin-top:6px">' + esc(g.name) + "</h2>" +
        (g.synonyms && g.synonyms.length ? '<p class="lead">Also: ' + esc(g.synonyms.join("; ")) + "</p>" : "") +
        (g.fsn ? '<p class="hint">' + esc(g.fsn) + "</p>" : "") + strip(genericBody(g)) +
        "<h2>Brands <span class=\"badge\">" + g.brandTotal + '</span></h2><div class="list" id="L-gb">' + g.brands.map(brandRow).join("") + "</div>" + brandPager(g, id);
      if (!g.brandTotal) h = h.replace("<h2>Brands", '<h2 title="No brand in this DISB release">Brands');
      out.innerHTML = h; document.title = "Med Sense - " + g.name;
    }).catch(fail);
  }

  function showSubstance(id) {
    loading();
    api("/api/disb/substance/" + encodeURIComponent(id)).then(function (s) {
      var c = s.chem || {};
      var cut = function (t) { return t && t.length >= 250 ? esc(t) + " &hellip; <span class=\"hint\">(the source text is cut off at this length)</span>" : esc(t || ""); };
      var h = '<a class="lnk crumb" href="drug-directory.html">&larr; Directory</a><span class="badge">Active substance</span><h2 style="margin-top:6px">' + esc(s.name) + "</h2>" +
        (s.synonyms && s.synonyms.length ? '<p class="lead">Also: ' + esc(s.synonyms.join("; ")) + "</p>" : "") +
        box("Identifiers", kv([["SNOMED CT", s.id], ["CAS number", s.cas], ["UNII", s.unii], ["Molecular weight", s.molecularWeight], ["Formula", c.HILL_NOTATION], ["IUPAC name", c.IUPAC], ["Last updated", s.updated]])) +
        (s.info ? box("About this substance", "<p>" + cut(s.info) + "</p>") : "") +
        (s.toxicity ? box("Toxicity", "<p>" + cut(s.toxicity) + "</p>", "warn") : "") +
        (c.SMILES || c.INCHI ? box("Chemical notation", kv([["SMILES", c.SMILES ? '<span class="mono">' + esc(c.SMILES) + "</span>" : "", true], ["InChI", c.INCHI ? '<span class="mono">' + esc(c.INCHI) + "</span>" : "", true]])) : "") +
        "<h2>Medicines containing it <span class=\"badge\">" + s.genericTotal + '</span></h2><div class="list">' + s.generics.map(genericRow).join("") + "</div>" +
        (s.genericTotal > s.generics.length ? '<p class="hint">Showing the first ' + s.generics.length + ". Search the name above to see more.</p>" : "");
      out.innerHTML = h; document.title = "Med Sense - " + s.name;
    }).catch(fail);
  }

  function showMfr(id, off) {
    off = off || 0;
    if (!off) loading();
    api("/api/disb/search?mfr=" + encodeURIComponent(id) + "&limit=30&offset=" + off).then(function (d) {
      var b = d.brands, first = b.items[0];
      if (off) {
        document.getElementById("L-mfr").insertAdjacentHTML("beforeend", b.items.map(brandRow).join(""));
      } else {
        out.innerHTML = '<a class="lnk crumb" href="drug-directory.html">&larr; Directory</a><span class="badge">Manufacturer</span><h2 style="margin-top:6px">' + esc(first ? first.manufacturer : "Manufacturer") + "</h2>" +
          (first && first.country ? '<p class="lead">' + esc(first.country) + "</p>" : "") +
          "<h2>Medicines <span class=\"badge\">" + b.total + '</span></h2><div class="list" id="L-mfr">' + b.items.map(brandRow).join("") + '</div><div id="mfr-more"></div>';
      }
      var shown = off + b.items.length, m = document.getElementById("mfr-more");
      m.innerHTML = shown < b.total ? '<button type="button" class="more" data-mfrmore="' + esc(id) + '" data-off="' + shown + '">Show more (' + (b.total - shown) + " left)</button>" : "";
    }).catch(fail);
  }

  /* ---------- routing ---------- */
  function route() {
    var h = decodeURIComponent(location.hash.slice(1)).split("/");
    if (h[0] === "brand" && h[1]) return showBrand(h[1]);
    if (h[0] === "generic" && h[1]) return showGeneric(h[1]);
    if (h[0] === "substance" && h[1]) return showSubstance(h[1]);
    if (h[0] === "mfr" && h[1]) return showMfr(h[1]);
    document.title = "Med Sense - Indian Drug Directory";
    var p = new URLSearchParams(location.search);
    setType(p.get("t") || "all");
    var q = p.get("q");
    if (q) { qi.value = q; search(q, false); }
    else {
      out.innerHTML = '<p class="lead" id="intro">Loading...</p>';
      api("/api/disb/stats").then(function (s) {
        if (!s.ready) throw new Error("The directory data is not installed on this server.");
        var c = s.counts;
        document.getElementById("intro").innerHTML = "Search <b>" + c.brands.toLocaleString() + "</b> branded medicines from <b>" + c.manufacturers.toLocaleString() + "</b> manufacturers, <b>" + c.generics.toLocaleString() + "</b> generic medicines and <b>" + c.substances.toLocaleString() + "</b> active substances. Try <a class=\"lnk\" href=\"?q=paracetamol\">paracetamol</a>, <a class=\"lnk\" href=\"?q=dolo\">dolo</a> or <a class=\"lnk\" href=\"?q=torasemide\">torasemide</a>.";
      }).catch(function (e) { document.getElementById("intro").textContent = e.message; });
    }
  }
  function setType(t) {
    type = ["all", "brand", "generic", "substance"].indexOf(t) >= 0 ? t : "all";
    Array.prototype.forEach.call(tabs.querySelectorAll(".tab"), function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-t") === type ? "true" : "false"); });
  }

  document.getElementById("f").addEventListener("submit", function (e) { e.preventDefault(); location.hash = ""; search(qi.value); });
  tabs.addEventListener("click", function (e) {
    var b = e.target.closest(".tab"); if (!b) return;
    setType(b.getAttribute("data-t"));
    if (qi.value.trim().length >= 2) { if (location.hash) history.replaceState(null, "", location.pathname); search(qi.value); }
  });
  var timer;
  qi.addEventListener("input", function () {
    clearTimeout(timer);
    var v = qi.value.trim(); if (v.length < 2) return;
    timer = setTimeout(function () {
      fetch("/api/disb/suggest?q=" + encodeURIComponent(v)).then(function (r) { return r.ok ? r.json() : []; }).then(function (l) {
        document.getElementById("sg").innerHTML = l.map(function (x) { return '<option value="' + esc(x.name) + '">'; }).join("");
      }).catch(function () {});
    }, 180);
  });
  out.addEventListener("click", function (e) {
    var b = e.target.closest("button.more"); if (!b) return;
    b.disabled = true;
    if (b.dataset.more) {
      var key = b.dataset.more;
      api("/api/disb/search?q=" + encodeURIComponent(b.dataset.term) + "&type=" + TYPE[key] + "&limit=" + PAGE + "&offset=" + b.dataset.off).then(function (d) {
        var r = d[key], list = document.getElementById("L-" + key);
        list.insertAdjacentHTML("beforeend", r.items.map(ROW[key]).join(""));
        var shown = Number(b.dataset.off) + r.items.length;
        if (shown >= r.total) b.remove(); else { b.dataset.off = shown; b.textContent = "Show more (" + (r.total - shown) + " left)"; b.disabled = false; }
      }).catch(function () { b.disabled = false; });
    } else if (b.dataset.gmore) {
      api("/api/disb/generic/" + encodeURIComponent(b.dataset.gmore) + "?limit=50&offset=" + b.dataset.off).then(function (g) {
        document.getElementById("L-gb").insertAdjacentHTML("beforeend", g.brands.map(brandRow).join(""));
        var shown = g.brandOffset + g.brands.length;
        if (shown >= g.brandTotal) b.remove(); else { b.dataset.off = shown; b.textContent = "Show more (" + (g.brandTotal - shown) + " left)"; b.disabled = false; }
      }).catch(function () { b.disabled = false; });
    } else if (b.dataset.mfrmore) {
      showMfr(b.dataset.mfrmore, Number(b.dataset.off));
    }
  });
  window.addEventListener("hashchange", route);
  window.addEventListener("popstate", route);
  route();
})();
