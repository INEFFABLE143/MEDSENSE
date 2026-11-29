"use strict";
/* Med Sense: Indian drug directory from C-DAC's Drug Information Service Bundle (DISB).
   Loads public/data/disb/*.json.gz once at start-up and answers searches from memory.
   - substances  : active ingredients (SNOMED CT / CAS / UNII ids, chemistry, notes)
   - generics    : clinical drugs (ingredient + strength + form, indications, contraindications, interactions)
   - brands      : branded medicines with manufacturer, linked to their generic
   If the data files are missing the module switches itself off and the rest of the site keeps working. */

const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const DIR = path.join(__dirname, "public", "data", "disb");
const read = (n) => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(DIR, n + ".json.gz"))));
const lc = (s) => String(s == null ? "" : s).toLowerCase().trim();

let ready = false;
let meta = null;
let S = [], G = [], B = [], MF = [];
let sById, gById, bById;
let brandsByGeneric, genericsBySubstance, brandsByMfr;
let sHay, gHay, bName, bHay;

function load() {
  try {
    const subs = read("substances");
    const gens = read("generics");
    const br = read("brands");
    meta = JSON.parse(fs.readFileSync(path.join(DIR, "meta.json"), "utf8"));
    S = subs; G = gens; MF = br.mfrs; B = br.rows;
  } catch (e) {
    console.warn("DISB data not loaded (" + e.message + "). Run: node scripts/build-disb-data.mjs <folder>");
    return false;
  }
  sById = new Map(S.map((x, i) => [x.id, i]));
  gById = new Map(G.map((x, i) => [x.id, i]));
  bById = new Map(B.map((x, i) => [x[0], i]));

  brandsByGeneric = new Map();
  brandsByMfr = new Map();
  B.forEach((r, i) => {
    (brandsByGeneric.get(r[4]) || brandsByGeneric.set(r[4], []).get(r[4])).push(i);
    (brandsByMfr.get(r[3]) || brandsByMfr.set(r[3], []).get(r[3])).push(i);
  });
  genericsBySubstance = new Map();
  G.forEach((g, i) => g.comp.forEach((c) => {
    const l = genericsBySubstance.get(c[0]) || genericsBySubstance.set(c[0], []).get(c[0]);
    if (l[l.length - 1] !== i) l.push(i);
  }));

  sHay = S.map((x) => lc([x.name, ...(x.synonyms || []), x.cas, x.unii, x.id].filter(Boolean).join(" | ")));
  gHay = G.map((x) => lc([x.name, ...(x.synonyms || []), x.id].join(" | ")));
  bName = B.map((r) => lc(r[1]));
  bHay = B.map((r) => lc(r[2] + " | " + r[0]));
  ready = true;
  return true;
}
load();

/* ---------- shapes sent to the browser ---------- */
const brandCard = (i) => {
  const r = B[i], m = MF[r[3]], g = G[gById.get(r[4])];
  const x = r[8] || {};
  return {
    id: r[0], brand: r[1], medicine: r[2],
    manufacturer: m[0], manufacturerId: m[2], country: m[1] || null,
    genericId: g ? g.id : r[4], generic: g ? g.name : x.genericName || null,
  };
};
const genericCard = (i) => {
  const g = G[i];
  return {
    id: g.id, name: g.name, form: g.form, routes: g.routes,
    ingredients: g.comp.map((c) => c[1]),
    brandCount: (brandsByGeneric.get(g.id) || []).length,
  };
};
const substanceCard = (i) => {
  const s = S[i];
  return {
    id: s.id, name: s.name, synonyms: s.synonyms || [], cas: s.cas || null, unii: s.unii || null,
    genericCount: (genericsBySubstance.get(s.id) || []).length,
  };
};

/* ---------- matching ---------- */
const tokens = (q) => lc(q).split(/[^a-z0-9.+\-]+/).filter(Boolean);
const hasAll = (hay, t) => t.every((x) => hay.includes(x));

function scoreName(name, q, t) {
  if (name === q) return 100;
  if (name.startsWith(q)) return 80;
  if (new RegExp("(^|[^a-z0-9])" + q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).test(name)) return 60;
  return hasAll(name, t) ? 40 : 0;
}

function page(list, offset, limit) { return list.slice(offset, offset + limit); }

function searchBrands(q, opts = {}) {
  const t = tokens(q);
  if (!t.length && opts.mfr === undefined) return { total: 0, items: [] };
  const query = lc(q);
  const hits = [];
  const pool = opts.mfr !== undefined ? brandsByMfr.get(opts.mfr) || [] : null;
  const scan = (i) => {
    if (!hasAll(bHay[i], t)) return;
    let s = scoreName(bName[i], query, t);
    if (!s) s = 20;
    hits.push([s, i]);
  };
  if (pool) pool.forEach(scan); else for (let i = 0; i < B.length; i++) scan(i);
  hits.sort((a, b) => b[0] - a[0] || (bName[a[1]] < bName[b[1]] ? -1 : bName[a[1]] > bName[b[1]] ? 1 : 0) || a[1] - b[1]);
  return { total: hits.length, items: page(hits, opts.offset || 0, opts.limit || 20).map((h) => brandCard(h[1])) };
}

function searchGenerics(q, opts = {}) {
  const t = tokens(q); if (!t.length) return { total: 0, items: [] };
  const query = lc(q), hits = [];
  for (let i = 0; i < G.length; i++) {
    if (!hasAll(gHay[i], t)) continue;
    hits.push([scoreName(lc(G[i].name), query, t) || 20, i]);
  }
  hits.sort((a, b) => b[0] - a[0] || G[a[1]].name.length - G[b[1]].name.length);
  return { total: hits.length, items: page(hits, opts.offset || 0, opts.limit || 20).map((h) => genericCard(h[1])) };
}

function searchSubstances(q, opts = {}) {
  const t = tokens(q); if (!t.length) return { total: 0, items: [] };
  const query = lc(q), hits = [];
  for (let i = 0; i < S.length; i++) {
    if (!hasAll(sHay[i], t)) continue;
    hits.push([scoreName(lc(S[i].name), query, t) || 20, i]);
  }
  hits.sort((a, b) => b[0] - a[0] || S[a[1]].name.length - S[b[1]].name.length);
  return { total: hits.length, items: page(hits, opts.offset || 0, opts.limit || 20).map((h) => substanceCard(h[1])) };
}

function search(q, { type = "all", limit = 20, offset = 0, mfr } = {}) {
  limit = Math.max(1, Math.min(100, Number(limit) || 20));
  offset = Math.max(0, Number(offset) || 0);
  const o = { limit, offset, mfr };
  const out = { query: q };
  if (type === "all" || type === "brand") out.brands = searchBrands(q, o);
  if ((type === "all" || type === "generic") && mfr === undefined) out.generics = searchGenerics(q, o);
  if ((type === "all" || type === "substance") && mfr === undefined) out.substances = searchSubstances(q, o);
  return out;
}

/* short list for autocomplete: brand names (unique) and ingredient names */
function suggest(q, limit = 8) {
  const query = lc(q); if (query.length < 2) return [];
  const seen = new Set(), out = [];
  const add = (n, kind) => { const k = lc(n); if (!seen.has(k)) { seen.add(k); out.push({ name: n, kind }); } };
  for (let i = 0; i < S.length && out.length < limit; i++) if (lc(S[i].name).startsWith(query)) add(S[i].name, "ingredient");
  for (let i = 0; i < B.length && out.length < limit * 2; i++) if (bName[i].startsWith(query)) add(B[i][1], "brand");
  return out.slice(0, limit);
}

/* ---------- full records ---------- */
function substanceFull(id) {
  const i = sById.get(String(id)); if (i === undefined) return null;
  const s = S[i], gl = genericsBySubstance.get(s.id) || [];
  return { ...s, genericTotal: gl.length, generics: gl.slice(0, 60).map(genericCard) };
}

function genericFull(id, opts = {}) {
  const i = gById.get(String(id)); if (i === undefined) return null;
  const g = G[i], bl = brandsByGeneric.get(g.id) || [];
  const off = Math.max(0, Number(opts.offset) || 0), lim = Math.max(1, Math.min(200, Number(opts.limit) || 50));
  return {
    ...g,
    ingredients: g.comp.map((c) => {
      const si = sById.get(c[0]);
      return { id: c[0], name: c[1], unit: c[2], amount: c[3], substance: si === undefined ? null : substanceCard(si) };
    }),
    brandTotal: bl.length, brandOffset: off,
    brands: page(bl, off, lim).map(brandCard),
  };
}

function brandFull(id) {
  const i = bById.get(String(id)); if (i === undefined) return null;
  const r = B[i], m = MF[r[3]], x = r[8] || {};
  const g = genericFull(r[4], { limit: 40 });
  return {
    id: r[0], brand: r[1], medicine: r[2], brandId: r[7],
    manufacturer: { id: m[2], name: m[0], country: m[1] || null },
    licenseStatus: r[5] || null, licenseNumber: x.licenseNumber || null, excipient: x.excipient || null,
    updated: r[6] || null,
    genericName: g ? g.name : x.genericName || null,
    generic: g,
    manufacturerBrandTotal: (brandsByMfr.get(r[3]) || []).length,
    manufacturerIndex: r[3],
  };
}

function stats() {
  return ready ? { ...meta, ready: true } : { ready: false };
}

/* quick lookup used by /api/lookup and the checker: a few of each kind */
function lookup(q) {
  if (!ready) return null;
  const r = search(q, { limit: 6 });
  const n = (r.brands.total + r.generics.total + r.substances.total);
  return n ? r : null;
}

module.exports = {
  isReady: () => ready, stats, search, suggest, lookup,
  substance: substanceFull, generic: genericFull, brand: brandFull,
  manufacturerIndexOf: (sctid) => MF.findIndex((m) => m[2] === String(sctid)),
};
