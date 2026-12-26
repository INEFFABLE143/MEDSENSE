/* PMBJP (Jan Aushadhi) list: search, and a strict "same formula" matcher for Match My Medicine. */
(function (root) {
  var data;
  function load() {
    return data || (data = fetch("data/pmbjp.json").then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .catch(function (e) { data = null; throw e; }));
  }
  function search(items, q) {
    var t = q.toLowerCase().split(/\s+/).filter(Boolean);
    return !t.length ? items.slice() : items.filter(function (i) { var h = (i[0] + " " + i[1] + " " + i[4]).toLowerCase(); return t.every(function (w) { return h.indexOf(w) >= 0; }); });
  }
  var PROLONGED = /\b(prolonged|sustained|extended|controlled|modified)[- ]release\b|\b(sr|xr|er|cr|mr)\b/g;
  var ENTERIC = /\bgastro[- ]?resistant\b|\benteric[- ]coated\b|\bdelayed[- ]release\b/g;
  var OPTIONAL = /^(hydrochloride|hcl|besilate|besylate|maleate|calcium|trihydrate|dihydrate|monohydrate|hydrate|anhydrous)$/;
  var MG = { gram: 1000, g: 1000, milligram: 1, mg: 1, microgram: 0.001, mcg: 0.001 };
  function rel(s) { return (s.match(PROLONGED) ? "p" : "") + (s.match(ENTERIC) ? "g" : ""); }
  /* g: the generic record from /api/disb/brand/:id. Only tablets and capsules. Any unexplained word rejects. */
  function same(g, productName) {
    if (!g || !g.ingredients || !g.ingredients.length) return false;
    var form = String(g.form || "").toLowerCase(), name = productName.toLowerCase();
    var kind = /tablet/.test(form) ? "tablet" : /capsule/.test(form) ? "capsule" : null;
    if (!kind || !new RegExp("\\b" + kind + "s?\\b").test(name)) return false;
    if (rel((g.name + " " + form).toLowerCase()) !== rel(name)) return false;
    var rest = name.replace(PROLONGED, " ").replace(ENTERIC, " "), ok = true;
    var strengths = (name.match(/\d+(\.\d+)?\s*(mg|mcg|g)\b/g) || []);
    if (strengths.length !== g.ingredients.length) return false;
    g.ingredients.forEach(function (c) {
      var words = c.name.toLowerCase().replace(/\(as [^)]*\)/g, " ").replace(/[()]/g, " ").split(/\s+/).filter(Boolean);
      var need = words.filter(function (w, n) { return n === 0 || !(OPTIONAL.test(w) || String(g.name).toLowerCase().indexOf(words[0] + " (as ") >= 0); });
      var a = String(c.amount || "").split("/"), u = String(c.unit || "").split("/")[0];
      var want = Number(a[0]) / Number(a[1] || 1) * MG[u];
      var after = name.slice(name.indexOf(need[0])).match(/(\d+(?:\.\d+)?)\s*(mg|mcg|g)\b/);
      if (g.ingredients.length === 1) after = strengths[0].match(/(\d+(?:\.\d+)?)\s*(mg|mcg|g)/);
      if (!need.every(function (w) { return rest.indexOf(w) >= 0; }) || !after || !(Math.abs(after[1] * MG[after[2]] - want) < 1e-6)) ok = false;
      words.forEach(function (w) { rest = rest.replace(w, " "); });
    });
    rest = rest.replace(/\d+(\.\d+)?\s*(mg|mcg|g)\b/g, " ").replace(/\b(tablets?|capsules?|ip|bp|usp|and|film|coated|oral|hard)\b/g, " ").replace(/[^a-z0-9]+/g, "");
    return ok && !rest;
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function card(i) {
    return '<div class="box jan"><span class="badge">Code ' + esc(i[0]) + '</span><h3>' + esc(i[1]) + "</h3><p><b>" + (Number(i[3]) > 0 ? "MRP ₹" + esc(i[3]) : "Price not listed") + "</b> for " + esc(i[2]) + "<br>" + esc(i[4]) + "</p></div>";
  }
  var api = { load: load, search: search, same: same, card: card, esc: esc };
  if (typeof module !== "undefined") module.exports = api; else root.MSJan = api;
})(this);
