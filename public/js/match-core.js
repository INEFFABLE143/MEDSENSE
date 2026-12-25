/* Compares two brand records from /api/disb/brand/:id. Cautious by design: green only when the
   directory lists the same ingredients, strengths, form and release type. */
(function (root) {
  var MASS = { gram: 1000, milligram: 1, microgram: 0.001, nanogram: 0.000001 };
  var REL = /(prolonged|modified|delayed|extended|sustained|controlled)[- ]release|gastro-?resistant/gi;
  function strength(c) {
    var u = String(c.unit || "").split("/"), a = String(c.amount || "").split("/");
    var v = Number(a[0]) / Number(a[1] || 1);
    if (!isFinite(v) || !u[0]) return null;
    return (MASS[u[0]] ? +(v * MASS[u[0]]).toPrecision(8) + " mg" : v + " " + u[0]) + (u[1] ? " per " + u[1] : "");
  }
  function facts(b) {
    var g = b && b.generic;
    if (!g || !g.ingredients || !g.ingredients.length) return null;
    var list = g.ingredients.map(function (c) { return { name: c.name, strength: strength(c) }; })
      .sort(function (x, y) { return x.name.localeCompare(y.name); });
    var rel = ((g.name + " " + (g.fsn || "")).match(REL) || []).map(function (s) { return s.toLowerCase().replace(/[- ]/g, " "); });
    return {
      list: list,
      names: list.map(function (i) { return i.name.toLowerCase(); }).join(" + "),
      strengths: list.map(function (i) { return i.strength; }).join(" + "),
      complete: list.every(function (i) { return i.strength; }),
      form: String(g.form || "").toLowerCase(),
      release: Array.from(new Set(rel)).sort().join(", ") || "not marked (usually regular)"
    };
  }
  function compare(a, b) {
    var x = facts(a), y = facts(b);
    if (!x || !y || !x.complete || !y.complete || !x.form || !y.form)
      return { level: "unknown", diffs: [], a: x, b: y };
    if (x.names !== y.names) return { level: "different", diffs: ["Ingredients"], a: x, b: y };
    var d = [];
    if (x.strengths !== y.strengths) d.push("Strength");
    if (x.form !== y.form) d.push("Form");
    if (x.release !== y.release) d.push("Release type");
    if (!d.length && a.generic.id !== b.generic.id) d.push("Directory record");
    return { level: d.length ? "check" : "same", diffs: d, a: x, b: y };
  }
  if (typeof module !== "undefined") module.exports = { compare: compare };
  else root.MSMatch = { compare: compare };
})(this);
