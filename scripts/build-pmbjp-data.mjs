// scripts/build-pmbjp-data.mjs
// Download the official PMBJP (Jan Aushadhi) CSV from janaushadhi.gov.in or data.gov.in,
// save it as data/pmbjp.csv, then run: node scripts/build-pmbjp-data.mjs
import fs from "node:fs";
import zlib from "node:zlib";

const INPUT_CSV = "data/pmbjp.csv";
const OUTPUT_GZ = "public/data/pmbjp.json.gz";

function parseCsvLine(line) {
  const result = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"' && line[i + 1] === '"') {
      current += '"';
      i++;
    } else if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

const raw = fs.readFileSync(INPUT_CSV, "utf8").split(/\r?\n/).filter(Boolean);
const headers = parseCsvLine(raw[0]).map((h) => h.toLowerCase());

const records = raw.slice(1).map((line) => {
  const cols = parseCsvLine(line);
  const row = {};
  headers.forEach((h, idx) => (row[h] = cols[idx] || ""));
  return {
    drug_code: row["drug code"] || row["drug_code"] || "",
    generic_name: row["generic name"] || row["generic_name"] || "",
    unit_size: row["unit size"] || row["unit_size"] || "",
    mrp: row["mrp"] || "",
    group_name: row["group name"] || row["group_name"] || "",
    source: "PMBJP (Jan Aushadhi)",
  };
}).filter((r) => r.generic_name);

const gz = zlib.gzipSync(JSON.stringify(records));
fs.writeFileSync(OUTPUT_GZ, gz);
console.log(`Built ${OUTPUT_GZ} with ${records.length} PMBJP medicines.`);
