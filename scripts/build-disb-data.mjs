/* Med Sense: turns the three DISB search indexes (substance, generic, medicine) into compact
   data files the website loads.  Nothing is invented: every value comes from the DISB export.

   Step 1 (once per DISB release): export each Lucene index to JSON lines with
           scripts/disb-export/Export.java  (see README, "Updating the DISB data").
   Step 2: node scripts/build-disb-data.mjs <folder-with-the-3-.jsonl-files>
   Output: public/data/disb/{substances,generics,brands}.json.gz + meta.json                       */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.resolve(process.argv[2] || ".");
const out = path.join(here, "..", "public", "data", "disb");
fs.mkdirSync(out, { recursive: true });

const load = (name) =>
  fs.readFileSync(path.join(src, name + ".jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const one = (r, k) => ((r[k] || [])[0] || "").trim();
const all = (r, k) => (r[k] || []).map((x) => x.trim()).filter(Boolean);
const day = (s) => (s || "").slice(0, 10);
const uniq = (a) => [...new Set(a)];
const PREFERRED = "900000000000548007"; // SNOMED "preferred" acceptability

// "Term;languageRefset;acceptability" -> {term, preferred}
function terms(r) {
  return all(r, "descriptions").map((d) => {
    const [term, , acc] = d.split(";");
    return { term: (term || "").trim(), preferred: acc === PREFERRED };
  }).filter((t) => t.term);
}

/* ---------------- substances ---------------- */
const substances = load("substance").map((r) => {
  const t = terms(r);
  const all_ = uniq(t.map((x) => x.term));
  const fsn = all_.find((x) => /\(substance\)$/.test(x)) || null;
  const plain = all_.filter((x) => x !== fsn && x.replace(/ \(substance\)$/, "") !== undefined && !/\(substance\)$/.test(x));
  const name = (t.find((x) => x.preferred && !/\(substance\)$/.test(x.term)) || { term: plain[0] || (fsn || "").replace(/ \(substance\)$/, "") }).term;
  const ids = {};
  for (const x of all(r, "substanceIdentifiers")) {
    const i = x.lastIndexOf(";");
    ids[x.slice(i + 1)] = x.slice(0, i);
  }
  const chem = {};
  for (const x of all(r, "chemicalRepresentation")) {
    const i = x.lastIndexOf(";");
    chem[x.slice(i + 1)] = x.slice(0, i);
  }
  const rec = { id: one(r, "substanceIdentifier"), name };
  const syn = plain.filter((x) => x !== name);
  if (syn.length) rec.synonyms = syn;
  if (fsn) rec.fsn = fsn;
  if (ids.CAS_ID) rec.cas = ids.CAS_ID;
  if (ids.UNII_ID) rec.unii = ids.UNII_ID;
  if (one(r, "molecularWeight")) rec.molecularWeight = one(r, "molecularWeight");
  if (one(r, "substanceInfo")) rec.info = one(r, "substanceInfo");
  if (one(r, "toxicity") && one(r, "toxicity") !== "Not Available") rec.toxicity = one(r, "toxicity");
  if (Object.keys(chem).length) rec.chem = chem;
  rec.updated = day(one(r, "lastUpdatedOn"));
  return rec;
});

/* ---------------- generics (clinical drugs) ---------------- */
const generics = load("generic").map((r) => {
  const t = terms(r);
  const names = uniq(t.map((x) => x.term));
  const fsn = names.find((x) => /\(clinical drug\)$/.test(x)) || null;
  const plain = names.filter((x) => x !== fsn);
  const name = (t.find((x) => x.preferred && x.term !== fsn) || { term: plain[0] || fsn }).term;
  const split = (s) => s.split(/\s*[+;]\s*/).map((x) => x.trim()).filter(Boolean);
  const rec = { id: one(r, "genericSctid"), name };
  const syn = plain.filter((x) => x !== name);
  if (syn.length) rec.synonyms = syn;
  if (fsn) rec.fsn = fsn;
  rec.form = one(r, "doseForm");
  rec.routes = split(one(r, "routeOfAdministration"));
  rec.comp = all(r, "composition").map((c) => {
    const [sid, nm, unit, amt] = c.split(";");
    return [sid, nm, unit, amt];
  });
  if (one(r, "indications")) rec.indications = one(r, "indications");
  if (one(r, "contraIndications")) rec.contraindications = one(r, "contraIndications");
  const cls = one(r, "classification_of_drug");
  if (/^Schedule\b/i.test(cls)) rec.schedule = cls;
  let inter = one(r, "interaction_with_drugs");
  if (cls && !/^Schedule\b/i.test(cls)) inter = inter ? (inter.includes(cls) ? inter : inter + " " + cls) : cls; // text misplaced in the source's classification field
  if (inter) rec.interactions = inter;
  const src_ = split(one(r, "source"));
  if (src_.length) rec.source = src_;
  const types = all(r, "drugType").map((x) => x.split(";").slice(1).join(";").trim()).filter(Boolean);
  if (types.length) rec.drugTypes = types;
  rec.updated = day(one(r, "lastUpdatedOn"));
  return rec;
});

/* ---------------- brands (medicines) ---------------- */
const mfrIndex = new Map();
const mfrs = [];
const genericIds = new Set(generics.map((g) => g.id));
const rows = load("medicine").map((r) => {
  const mid = one(r, "manufacturer.sctid") || one(r, "manufacturer.manufacturerName");
  let mi = mfrIndex.get(mid);
  if (mi === undefined) {
    const country = one(r, "manufacturer.country");
    mi = mfrs.push([one(r, "manufacturer.manufacturerName"), country === "Not Available" ? "" : country, one(r, "manufacturer.sctid")]) - 1;
    mfrIndex.set(mid, mi);
  }
  const gid = one(r, "generic.sctid");
  const extra = {};
  if (one(r, "licenseNumber")) extra.licenseNumber = one(r, "licenseNumber");
  if (one(r, "excipient")) extra.excipient = one(r, "excipient");
  if (!genericIds.has(gid)) extra.genericName = one(r, "generic.genericName");
  // [medicineSctid, brandName, medicineName, manufacturerIdx, genericSctid, licenseStatus, updated, brandSctid, extra?]
  const row = [one(r, "medicineSctid"), one(r, "brand.brandName"), one(r, "medicineName"), mi, gid,
    one(r, "licenseStatus"), day(one(r, "lastUpdatedon")), one(r, "brand.brandSctid")];
  if (Object.keys(extra).length) row.push(extra);
  return row;
});

const write = (name, data) => {
  const buf = zlib.gzipSync(Buffer.from(JSON.stringify(data)), { level: 9 });
  fs.writeFileSync(path.join(out, name), buf);
  console.log(name.padEnd(22), (buf.length / 1048576).toFixed(2) + " MB");
};
write("substances.json.gz", substances);
write("generics.json.gz", generics);
write("brands.json.gz", { mfrs, rows });
fs.writeFileSync(path.join(out, "meta.json"), JSON.stringify({
  name: "Drug Information Service Bundle (DISB) v1.25 - Common Drug Codes for India",
  publisher: "National Resource Centre for EHR Standards (NRCeS), C-DAC Pune",
  counts: { substances: substances.length, generics: generics.length, brands: rows.length, manufacturers: mfrs.length },
  builtOn: new Date().toISOString().slice(0, 10),
}, null, 2));
console.log("counts", substances.length, generics.length, rows.length, mfrs.length);
