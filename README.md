# Med Sense

Medicine, made clear. An **educational** disease, symptom and medicine information website.
It does not diagnose disease or prescribe medication.

- **Backend:** Node.js + Express (`server.js`, `external.js`, `library.js`)
- **Frontend:** static pages in `public/`
- **Data:** your own JSON data (`public/data/`), the **Medicine Study Library**, **plus live lookups from openFDA, DailyMed, MedlinePlus and PubChem**, so users can search medicines that are not in your own data.

## Project structure

```
med-sense/
├── server.js            # Express app and API routes
├── external.js          # Live openFDA / DailyMed / MedlinePlus / PubChem / RxNorm lookup (with cache and name aliases)
├── library.js           # Merges the Medicine Study Library into the checker's medicine data
├── disb.js              # Indian Drug Directory: loads and searches the C-DAC DISB data (in memory)
├── package.json
├── .env.example         # Optional settings
├── scripts/
│   ├── check-data.mjs          # Checks that the JSON data files agree with each other
│   ├── export-library-csv.mjs  # Rebuilds medicine-library.csv from the JSON
│   ├── build-disb-data.mjs     # Turns the DISB export into public/data/disb/*.json.gz
│   ├── disb-export/Export.java # Dumps a DISB Lucene index to JSON lines (needs the DISB jar)
│   └── suggest-rxnorm.mjs      # Suggests RxNorm IDs (needs internet; review by hand)
└── public/
    ├── index.html            # Dashboard (diseases, medicines, ingredients, compare, saved)
    ├── checker.html          # Medicine checker
    ├── search.html           # Search ALL medicines (own data + live FDA lookup)
    ├── scan.html             # Prescription scanner (typed text and PDF only)
    ├── medicine-library.html # Medicine Study Library (searchable cards + CSV download)
    ├── drug-directory.html   # Indian Drug Directory (93,905 brands, 10,303 generics, 3,283 substances)
    ├── css/                  # brand.css, layout.css (sidebar menu + scrollbar), medicine-library.css
    ├── js/                   # theme.js, sidebar.js, suggest.js, fdacard.js, medicine-library.js
    ├── img/                  # logos and icon
    └── data/                 # diseases.json, medicines.json, ingredients.json,
                              # medicine-library.json, medicine-library.csv
```

## Run locally

Requires **Node.js 18+**.

```bash
npm install
npm start
```

Open http://localhost:3000. For auto-restart while developing: `npm run dev`.

Optional: copy `.env.example` values into your host's environment settings. To raise the FDA lookup limit
from 1,000 to 120,000 requests/day, get a free key at https://open.fda.gov/apis/authentication/ and run:

```bash
OPENFDA_API_KEY=yourkey npm start
```

## npm scripts

| Command | What it does |
|---------|--------------|
| `npm start` | Starts the server. |
| `npm run dev` | Starts the server with auto-restart (nodemon). |
| `npm run build:disb -- <folder>` | Rebuilds `public/data/disb/` from the three exported `.jsonl` files (see below). |
| `npm run check:data` | Checks the data files: every disease and ingredient points to a medicine that exists, every medicine has `actives`, library ids and names are unique, NLEM values are valid and RxCUIs are numbers. Exits with an error if something is wrong. Run it after editing any JSON file. |
| `npm run export:csv` | Rebuilds `public/data/medicine-library.csv` from `medicine-library.json`. |
| `npm run rxnorm:suggest` | Asks RxNav for RxNorm ID *suggestions* and writes `public/data/rxnorm-candidates.json`. Needs internet. Review every suggestion by hand. |

## API

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/lookup?q=name` | Search any medicine: returns your record (if any), its `library` info (if any) and the live FDA label (if any). |
| GET | `/api/external/medicines/:name` | Live FDA lookup only. |
| POST | `/api/scan-text` | Body `{ lines: [...] }` (text lines from a prescription). Returns the medicines found and same-ingredient alternatives. |
| GET | `/api/alternatives/:name` | Match one medicine name and list same-ingredient alternatives (used when a scanned name is corrected). |
| POST | `/api/check` | Body `{ disease, medicine, symptoms, age }`. The result includes `library` info for the selected medicine. If the medicine is not in your data, the response (404) includes the FDA label in `external`. |
| GET | `/api/diseases`, `/api/medicines` | Name lists for autocomplete. |
| GET | `/api/diseases/:name`, `/api/medicines/:name` | One record (fuzzy matched). |
| GET | `/api/diseases-all`, `/api/medicines-all`, `/api/ingredients-all` | Full data used by the dashboard. `/api/medicines-all` adds a `library` field to medicines that are in the study library. |

## Medicine Study Library

`public/medicine-library.html` shows study cards (therapeutic class, how the medicine works, NLEM 2022 status, RxNorm status)
with a search box and a CSV download. The data is in `public/data/medicine-library.json`.

**How it connects to the rest of the site**

- On startup, `library.js` merges the library into the checker's medicine data.
- Library medicines that already exist in `medicines.json` keep their full records. The library info is attached to them
  (names, aliases and identical active ingredients are matched, so "Acetaminophen" finds Paracetamol).
- Library medicines that are **not** in `medicines.json` are added with only what the library really has (ingredient, class and a
  warning that details are not added yet). Fields without data are left out and the pages hide them, so no medical text is invented.
  These medicines are not linked to any disease yet.
- The checker, the search page and the dashboard medicine page all show a "Medicine Study Library" box.

**Data status (important)**

- The library is **starter study material**. Every entry is currently `"unverified"` for NLEM 2022 and has no RxCUI.
- The site shows "Not verified yet" and "Not reviewed yet" until you update the data.
- Do not describe the library as a verified NLEM list until it has been checked against the official publication of the
  Ministry of Health and Family Welfare, India.

**How to add verified data**

1. Edit `public/data/medicine-library.json`. Set `nlem2022Membership` to `"listed"` or `"not_listed"`, and set
   `rxnorm` to `{ "rxcui": "1234", "status": "verified" }` (the RxCUI must be digits only).
2. Set `dataset.officialListVerified` to `true` only when the whole list has been checked.
3. Run `npm run check:data`, then `npm run export:csv` to refresh the CSV.

## Prescription scanner

`scan.html` reads **typed or printed prescriptions only**: a PDF with selectable text (read in the browser with pdf.js),
a `.txt` file, or pasted text. Photos and handwriting are not supported, and scanned PDFs without a text layer are
rejected with a clear message. Only the extracted text lines are sent to `/api/scan-text`; nothing is stored and no API
key is needed. Alternatives always share the same active ingredient.

## Sidebar menu and scrolling

`js/sidebar.js` + `css/layout.css` add the sidebar menu (Diseases, Medicines, Ingredients, Compare, Saved, plus Scan,
Checker, Search and the Medicine Study Library) and the scroll helpers (wide scrollbar, progress bar, jump-to-top/bottom buttons) to every page.
New page? Add `<link rel="stylesheet" href="css/layout.css">` in `<head>` and `<script src="js/sidebar.js"></script>` as the first line inside `<body>`.

## Live lookup notes

- Uses Node's built-in `fetch`; no extra packages. Results are cached in memory for 24 hours.
- Common Indian/international names are mapped to U.S. names in `external.js` (`ALIASES`), for example paracetamol to acetaminophen. Add your own there.
- It covers U.S. labels. Brands, strengths, approved uses and availability can differ in India, and Indian-only brands may not be found. Add those to `public/data/medicines.json`.
- Dosing text from FDA labels is deliberately not shown.

## Data sources

- `diseases.json`, `medicines.json`, `ingredients.json`: written for this project as educational summaries. They have not been reviewed
  by a doctor or pharmacist. Check them against the product label and a trusted reference before relying on them.
- `medicine-library.json`: starter study notes (see "Data status" above).
- Live FDA label text: openFDA (public domain, CC0). RxNorm spelling suggestions: U.S. National Library of Medicine.

## Extending your own data

Add entries to `public/data/diseases.json` and `public/data/medicines.json`. No code changes needed.
Every medicine needs an `actives` list (the scanner uses it to find same-ingredient alternatives).
Run `npm run check:data` afterwards to catch typos in names.

## Deployment

The app needs the Node server (the checker and live lookup use `/api/...`), so deploy to a Node host such as Render or Railway:
build command `npm install`, start command `npm start`. Static-only hosting (GitHub Pages) will not work for the checker or search.

## Known limitations

- NLEM 2022 membership and RxNorm IDs are not verified yet (see above).
- Library-only medicines have limited information and are not linked to diseases.
- FDA labels are U.S. labels; Indian-only brands may not be found.
- The scanner cannot read photos or handwriting.
- No user accounts; saved items live in the browser only.

## Disclaimer

Educational information only. It does not diagnose disease or prescribe medication. Medicine information varies by
product, strength, country, age, weight, allergies, pregnancy, other conditions and other medicines. Always check the
package label and consult a doctor or pharmacist.

## License

MIT (see `LICENSE`). Data from openFDA is public domain (CC0).

## NLEM 2022 data

- `public/data/nlem-2022.json` is the full official list (Sections 1-27), read from the Gazette notification S.O. 5249(E) of 11 Nov 2022: 384 medicines, each with its section, category, healthcare level (P / S / T), dosage forms and strengths, and the gazette page.
- All 384 are in `medicine-library.json` (the Study Library) and are added to the checker when the server starts, so they are searchable there.
- The NLEM document has no mechanisms of action. Those stay blank for the new entries until they are written and checked. The 41 starter entries keep their existing notes.
- Entries flagged `formsNeedReview` were rebuilt from table cells that the gazette splits across pages. Check them against the printed page.

## Jan Aushadhi (PMBJP)

2,453 items from the PMBI Product List (downloaded 24 Dec 2026). To update, save the new CSV as `data/pmbjp.csv`, run `node scripts/build-pmbjp-data.mjs`, and update the count and date in `public/js/janaushadhi.js` and `public/index.html`.

## Indian Drug Directory (DISB)

`drug-directory.html` and the `/api/disb/*` routes serve the **Drug Information Service Bundle v1.25** from C-DAC / NRCeS
(Common Drug Codes for India): **3,283 substances, 10,303 generic medicines and 93,905 brands from 8,182 manufacturers**.
Only values present in the DISB data are shown; empty fields are hidden.

- Search page: brands, generics and substances, with detail pages (composition, indications, contraindications, interactions,
  schedule, SNOMED CT / CAS / UNII ids, manufacturer, other brands of the same generic).
- `search.html` and the medicine checker also show DISB matches when a medicine is not in your own data.
- The data loads once at start-up (about 0.4 s and roughly 200 MB of memory).

| Route | Returns |
|-------|---------|
| `GET /api/disb/stats` | Counts and source name |
| `GET /api/disb/search?q=&type=all\|brand\|generic\|substance&limit=&offset=` | Matches, with totals for paging |
| `GET /api/disb/search?mfr=<manufacturer id>` | Every brand of one manufacturer |
| `GET /api/disb/suggest?q=` | Autocomplete names |
| `GET /api/disb/brand/:id`, `/generic/:id`, `/substance/:id` | Full records (ids are SNOMED CT codes) |

### Updating the DISB data

1. Unzip the new DISB release; it contains the `substance`, `generic` and `medicine` index folders and the jar.
2. Pull the Lucene jar out of the DISB jar (`BOOT-INF/lib/lucene-core-*.jar`), then for each index (Java 17+):
   `java -cp lucene-core-9.12.1.jar scripts/disb-export/Export.java <index folder> <name>.jsonl`
3. `npm run build:disb -- <folder holding the three .jsonl files>`

### Licence and attribution

DISB content (other than SNOMED CT) is CC BY 4.0, copyright C-DAC Pune; the DISB software is MIT-style "as is".
It contains SNOMED CT International Release terms, governed by the SNOMED CT Affiliate License **extended to users within India**.
Keep the attribution on the directory page and About page, and keep `public/data/disb/DISB-LICENSE.txt` with the data.
C-DAC does not warrant the data to be complete or current.

## Adding barcodes

The "Scan a medicine" page matches pack barcodes against `public/data/barcodes.json`.
Only add numbers you have read from a real pack: a wrong link would show the wrong medicine.

1. Scan the pack, or read the number printed under the barcode.
2. Run: `npm run barcode:add -- 8901234567890 "Dolo 650" "Strip of 15"` (the name must match `medicines.json` exactly).
3. For many at once, make a CSV with the header `barcode,medicine,note` and run `npm run barcode:add -- --csv barcodes.csv`.
4. Commit `public/data/barcodes.json` and redeploy.

The script checks the barcode check digit and that the medicine exists. UPC-A, EAN-13 and GTIN-14 forms of the same product are treated as one code. A scanned number with a wrong check digit is reported as a probable misread.

## Push notification troubleshooting

- Open `/api/push/debug?key=YOUR_CRON_SECRET` to see the storage mode, subscriber count, last tick and recent send errors.
- Use `DATABASE_URL` (Neon) so subscribers survive restarts. With no database, subscribers live in memory and are re-registered when they next open the Tools page.
- Do not change `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` after people subscribe. If you must, visitors re-sync automatically when they open the Tools page.
- Point cron-job.org at `/api/push/tick?key=YOUR_CRON_SECRET` every minute so reminders also fire while Render is asleep.

- On the **Tools page → Notifications** there are two buttons: **Check notifications** (shows exactly what is wrong on this device) and **Send test notification** (sends a real push and shows the push service's real answer).
- `/api/push/debug` now lists `events`: every time a subscriber was added or removed, and why.

---

## UI / Animation polish (December 2026)

The following improvements were applied while keeping the site 100 % vanilla JS (no React):

- **Enhanced `effects.js` + `effects.css`**
  - Smoother Aurora WebGL hero
  - Better split-text and blur-in animations
  - Improved card spotlight + gentle 3D tilt
  - Staggered fade-in on scroll
  - Count-up for statistics
  - Click sparks + button ripple feedback
  - Soft page-enter animation
  - Keyboard focus-ring polish
  - Full `prefers-reduced-motion` respect

- **Sidebar & layout polish**
  - Smoother open/close transitions
  - Better active-link highlight
  - Progress bar adjusts when sidebar is open on wide screens

- **Records page**
  - Fully restyled to match the rest of Med Sense (hero, cards, dark mode, sidebar)

All medical content and data remain completely untouched.
