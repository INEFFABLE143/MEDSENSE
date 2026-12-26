// Save the new PMBJP CSV as data/pmbjp.csv, update LIST_DATE, then: node scripts/build-pmbjp-data.mjs
import fs from "node:fs";
const LIST_DATE = "26 December 2026";
const items = fs.readFileSync("data/pmbjp.csv", "utf8").replace(/^\uFEFF/, "").split(/\r?\n/).slice(1).filter(Boolean)
  .map((line) => line.match(/"(?:[^"]|"")*"|[^,]+/g).map((c) => c.replace(/^"|"$/g, "").replace(/""/g, '"').trim()))
  .map(([, code, name, unit, mrp, group]) => [code, name, unit, mrp, group]);
fs.writeFileSync("public/data/pmbjp.json", JSON.stringify({ listDate: LIST_DATE, source: "PMBJP product list, janaushadhi.gov.in", items }));
console.log(`Wrote ${items.length} products`);
