"use strict";
/* Live medicine lookup beyond the built-in database.
   - openFDA drug labels (U.S. FDA, free): https://open.fda.gov/apis/drug/label/
   - DailyMed v2 SPL labels (U.S. NLM, free): https://dailymed.nlm.nih.gov/
   - MedlinePlus Connect patient guides (U.S. NLM, free): https://connect.medlineplus.gov/
   - PubChem compound synonyms (NIH, free): https://pubchem.ncbi.nlm.nih.gov/
   - RxNorm spelling suggestions (U.S. NLM, free) for "did you mean".
   Optional: set OPENFDA_API_KEY to raise the daily limit (1,000 -> 120,000 requests/day). */

const FDA = "https://api.fda.gov/drug/label.json";
const RX = "https://rxnav.nlm.nih.gov/REST";
const DAILYMED = "https://dailymed.nlm.nih.gov/dailymed/services/v2/spls.json";
const MEDLINEPLUS = "https://connect.medlineplus.gov/service";
const PUBCHEM = "https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name";
const KEY = process.env.OPENFDA_API_KEY ? `api_key=${encodeURIComponent(process.env.OPENFDA_API_KEY)}&` : "";
const TTL = 24 * 60 * 60 * 1000;
const MAX_CACHE = 500;
const cache = new Map();

// Indian / international names -> the names U.S. & global databases use.
const ALIASES = {
  paracetamol: "acetaminophen", dolo: "acetaminophen", crocin: "acetaminophen", calpol: "acetaminophen",
  salbutamol: "albuterol", adrenaline: "epinephrine", noradrenaline: "norepinephrine",
  frusemide: "furosemide", lignocaine: "lidocaine", rifampicin: "rifampin", pethidine: "meperidine",
  "glyceryl trinitrate": "nitroglycerin", disprin: "aspirin", ecosprin: "aspirin",
  pantop: "pantoprazole", "pan d": "pantoprazole", combiflam: "ibuprofen",
  volini: "diclofenac", moov: "diclofenac", omnigel: "diclofenac", voveran: "diclofenac",
  allegra: "fexofenadine", avil: "pheniramine", benadryl: "diphenhydramine",
  shelcal: "calcium carbonate", neurobion: "cyanocobalamin",
  "vitamin c": "ascorbic acid", "vitamin d": "cholecalciferol", "vitamin b12": "cyanocobalamin",
};

async function getJson(url) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.t < TTL) return hit.v;
  const r = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { Accept: "application/json" } });
  let v = null;
  if (r.status !== 404) {
    if (!r.ok) throw new Error("Upstream error " + r.status);
    v = await r.json();
  }
  if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
  cache.set(url, { t: Date.now(), v });
  return v;
}

function cleanName(input) {
  return String(input || "")
    .toLowerCase()
    .replace(/\b\d+(\.\d+)?\s*(mg|mcg|µg|g|ml|iu|%)?/g, " ") // strip strengths like "650" or "500 mg"
    .replace(/\b(spray|gel|cream|ointment|tablet|tablets|capsule|capsules|syrup|drops)\b/g, " ")
    .replace(/[^a-z\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function pick(v, max = 1200) {
  if (!v) return null;
  const t = (Array.isArray(v) ? v.join(" ") : String(v)).replace(/\s+/g, " ").trim();
  if (!t) return null;
  return t.length > max ? t.slice(0, max).replace(/\s+\S*$/, "") + "…" : t;
}

function shape(l) {
  const o = l.openfda || {};
  const t = String(l.effective_time || "");
  return {
    brandNames: (o.brand_name || []).slice(0, 5),
    genericNames: (o.generic_name || []).slice(0, 3),
    substances: (o.substance_name || []).slice(0, 6),
    manufacturer: (o.manufacturer_name || [])[0] || null,
    route: (o.route || []).slice(0, 3),
    labelDate: t.length === 8 ? `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6)}` : null,
    activeIngredient: pick(l.active_ingredient, 300),
    uses: pick(l.indications_and_usage || l.purpose, 1200),
    boxedWarning: pick(l.boxed_warning, 900),
    warnings: pick(l.warnings || l.warnings_and_cautions, 1500),
    doNotUse: pick(l.do_not_use, 600),
    stopUse: pick(l.stop_use, 600),
    contraindications: pick(l.contraindications, 900),
    adverseReactions: pick(l.adverse_reactions, 1200),
    interactions: pick(l.drug_interactions, 1200),
    pregnancy: pick(l.pregnancy || l.pregnancy_or_breast_feeding, 700),
    pediatric: pick(l.pediatric_use, 700),
  };
}

async function fetchLabel(term) {
  const fields = ["brand_name", "generic_name", "substance_name"];
  const q = fields.map((f) => `openfda.${f}:"${encodeURIComponent(term)}"`).join("+OR+");
  const j = await getJson(`${FDA}?${KEY}search=${q}&limit=5`);
  const results = (j && j.results) || [];
  if (!results.length) return null;
  return shape(results.find((r) => r.indications_and_usage || r.purpose) || results[0]);
}

async function fetchDailyMed(term) {
  try {
    const j = await getJson(`${DAILYMED}?drug_name=${encodeURIComponent(term)}&pagesize=3`);
    const items = (j && j.data) || [];
    return items.map((it) => ({
      title: it.title,
      setid: it.setid,
      publishedDate: it.published_date || null,
      url: `https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=${encodeURIComponent(it.setid)}`,
    }));
  } catch {
    return [];
  }
}

async function fetchMedlinePlus(term) {
  try {
    const url =
      `${MEDLINEPLUS}?mainSearchCriteria.v.cs=2.16.840.1.113883.6.69` +
      `&mainSearchCriteria.v.dn=${encodeURIComponent(term)}` +
      `&informationRecipient.languageCode.c=en&knowledgeResponseType=application/json`;
    const j = await getJson(url);
    const entries = (j && j.feed && j.feed.entry) || [];
    return entries.slice(0, 3).map((e) => ({
      title: (e.title && e.title._value) || "",
      url: (e.link && e.link[0] && e.link[0].href) || "",
      summary: pick((e.summary && e.summary._value) || "", 400),
    })).filter((e) => e.title && e.url);
  } catch {
    return [];
  }
}

async function fetchPubChem(term) {
  try {
    const j = await getJson(`${PUBCHEM}/${encodeURIComponent(term)}/synonyms/JSON`);
    const info = j && j.InformationList && j.InformationList.Information && j.InformationList.Information[0];
    if (!info) return null;
    return {
      cid: info.CID || null,
      synonyms: (info.Synonym || []).filter((s) => s.length <= 40).slice(0, 6),
    };
  } catch {
    return null;
  }
}

async function spell(term) {
  try {
    const j = await getJson(`${RX}/spellingsuggestions.json?name=${encodeURIComponent(term)}`);
    const s = j && j.suggestionGroup && j.suggestionGroup.suggestionList && j.suggestionGroup.suggestionList.suggestion;
    return Array.isArray(s) ? s.slice(0, 5) : [];
  } catch {
    return [];
  }
}

/* Never throws. Returns { found, query, searchedAs?, label?, dailymed?, medlineplus?, pubchem?, suggestions?, unavailable? } */
async function lookup(name, extraTerms = []) {
  const base = cleanName(name);
  if (base.length < 3) return { found: false, query: name, suggestions: [] };
  const terms = [ALIASES[base], base, ...extraTerms.map((t) => { const c = cleanName(t); return ALIASES[c] || c; })]
    .filter((t, i, a) => t && t.length >= 3 && a.indexOf(t) === i);
  try {
    let label = null;
    let matchedTerm = terms[0];
    for (const term of terms) {
      label = await fetchLabel(term);
      if (label) {
        matchedTerm = term;
        break;
      }
    }
    const [dailymed, medlineplus, pubchem] = await Promise.all([
      fetchDailyMed(matchedTerm),
      fetchMedlinePlus(matchedTerm),
      fetchPubChem(matchedTerm),
    ]);

    if (label || dailymed.length || medlineplus.length) {
      return {
        found: !!label,
        query: name,
        searchedAs: matchedTerm,
        label,
        dailymed,
        medlineplus,
        pubchem,
      };
    }
    return { found: false, query: name, dailymed: [], medlineplus: [], pubchem, suggestions: await spell(base) };
  } catch {
    return { found: false, query: name, unavailable: true, suggestions: [] };
  }
}

module.exports = { lookup, cleanName, fetchDailyMed, fetchMedlinePlus, fetchPubChem };
