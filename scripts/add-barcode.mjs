// Add real pack barcodes to public/data/barcodes.json
//   node scripts/add-barcode.mjs <barcode> "<Medicine name>" [note]
//   node scripts/add-barcode.mjs --csv file.csv        (columns: barcode,medicine,note)
// Checks the GS1 check digit and that the medicine exists in medicines.json.
import { readFile, writeFile } from "node:fs/promises";

const dir = new URL("../public/data/", import.meta.url);
const medicines = JSON.parse(await readFile(new URL("medicines.json", dir), "utf8"));
const file = JSON.parse(await readFile(new URL("barcodes.json", dir), "utf8"));
file.barcodes ||= {};

const valid = (c) => {
  if (![8, 12, 13, 14].includes(c.length)) return false;
  const d = c.split("").map(Number), chk = d.pop();
  const sum = d.reverse().reduce((t, n, i) => t + n * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === chk;
};
const key = (c) => c.replace(/^0+/, "");
const find = (n) => Object.keys(medicines).find((k) => k.toLowerCase() === n.trim().toLowerCase());

let added = 0, bad = 0;
function add(rawCode, name, note = "") {
  const code = String(rawCode).replace(/\D/g, "");
  const med = find(name || "");
  if (!valid(code)) { console.error(`SKIP ${rawCode}: not a valid EAN/UPC/GTIN (check digit wrong). Re-read the number from the pack.`); bad++; return; }
  if (!med) { console.error(`SKIP ${code}: "${name}" is not in medicines.json (names must match exactly).`); bad++; return; }
  const existing = Object.keys(file.barcodes).find((c) => key(c) === key(code));
  if (existing && file.barcodes[existing].medicine !== med) { console.error(`SKIP ${code}: already linked to "${file.barcodes[existing].medicine}".`); bad++; return; }
  file.barcodes[existing || code] = { medicine: med, ...(note ? { note } : {}) };
  console.log(`OK   ${code} -> ${med}`); added++;
}

const args = process.argv.slice(2);
if (args[0] === "--csv") {
  const rows = (await readFile(args[1], "utf8")).split(/\r?\n/).filter(Boolean);
  for (const [i, line] of rows.entries()) {
    const m = line.match(/^\s*"?([\d\s-]+)"?\s*,\s*"?([^",]+)"?\s*(?:,\s*"?([^"]*)"?)?\s*$/);
    if (!m) { if (i) console.error(`SKIP line ${i + 1}: cannot read it`); continue; } // line 1 = header
    add(m[1], m[2], m[3] || "");
  }
} else if (args.length >= 2) {
  add(args[0], args[1], args[2] || "");
} else {
  console.log('Usage: npm run barcode:add -- <barcode> "<Medicine name>" [note]\n   or: npm run barcode:add -- --csv barcodes.csv');
  process.exit(1);
}
if (added) {
  file.barcodes = Object.fromEntries(Object.entries(file.barcodes).sort());
  await writeFile(new URL("barcodes.json", dir), JSON.stringify(file, null, 2) + "\n");
}
console.log(`${added} added, ${bad} skipped.`);
process.exit(bad && !added ? 1 : 0);
