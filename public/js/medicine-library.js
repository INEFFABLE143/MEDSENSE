const root = document.querySelector("#medicine-library");

if (!root) {
  throw new Error('Add an element with id="medicine-library" to the page.');
}

const LEVEL_NAMES = { P: "Primary", S: "Secondary", T: "Tertiary" };

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function esc(t) {
  return String(t == null ? "" : t)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}

async function startLibrary() {
  const response = await fetch("/data/medicine-library.json");
  if (!response.ok) {
    throw new Error(`Could not load medicine data (${response.status}).`);
  }

  const data = await response.json();
  const medicines = data.medicines ?? [];

  const notice = el("p", "medicine-library__notice", data.dataset?.disclaimer ?? "For educational use.");

  const search = document.createElement("input");
  search.type = "search";
  search.className = "medicine-library__search";
  search.placeholder = "Search medicines, ingredients, class or NLEM section";
  search.setAttribute("aria-label", "Search medicines");

  // Filters: NLEM section and healthcare level
  const sectionNames = [...new Set(medicines.flatMap((m) => (m.nlem?.listings ?? []).map((l) => l.sectionTitle)))].filter(Boolean);
  const sectionSelect = document.createElement("select");
  sectionSelect.className = "medicine-library__filter";
  sectionSelect.setAttribute("aria-label", "Filter by NLEM section");
  sectionSelect.append(new Option("All NLEM sections", ""));
  for (const name of sectionNames) sectionSelect.append(new Option(name, name));

  const levelSelect = document.createElement("select");
  levelSelect.className = "medicine-library__filter";
  levelSelect.setAttribute("aria-label", "Filter by healthcare level");
  levelSelect.append(new Option("All healthcare levels", ""));
  for (const [k, v] of Object.entries(LEVEL_NAMES)) levelSelect.append(new Option(`${v} care (${k})`, k));

  const filters = el("div", "medicine-library__filters");
  filters.append(search, sectionSelect, levelSelect);

  const status = document.createElement("p");
  status.setAttribute("role", "status");

  const disbPanel = el("div", "medicine-library__disb");
  disbPanel.style.cssText = "display:none;margin:12px 0 20px;padding:16px 18px;border:1.5px solid var(--line,#c5d4d4);border-radius:12px;background:var(--card,#fff)";
  disbPanel.setAttribute("aria-live", "polite");

  const list = el("div", "medicine-library__grid");

  root.replaceChildren(notice, filters, disbPanel, status, list);

  let disbTimer = null;

  async function fetchDisb(term) {
    if (!term || term.length < 2) {
      disbPanel.style.display = "none";
      disbPanel.replaceChildren();
      return;
    }
    try {
      const r = await fetch("/api/disb/search?q=" + encodeURIComponent(term) + "&limit=8");
      if (!r.ok) {
        disbPanel.style.display = "none";
        return;
      }
      const d = await r.json();
      const brands = (d.brands && d.brands.items) || [];
      const generics = (d.generics && d.generics.items) || [];
      const substances = (d.substances && d.substances.items) || [];
      const total =
        ((d.brands && d.brands.total) || 0) +
        ((d.generics && d.generics.total) || 0) +
        ((d.substances && d.substances.total) || 0);
      if (!total) {
        disbPanel.style.display = "none";
        disbPanel.replaceChildren();
        return;
      }

      const title = el("h3", "", "🇮🇳 Also in the Indian Drug Directory (C-DAC DISB)");
      title.style.cssText = "margin:0 0 6px;font-size:16px";
      const lead = el("p", "", total + " match" + (total === 1 ? "" : "es") + " in India's Common Drug Codes. Open one for composition, indications, contraindications and interactions.");
      lead.style.cssText = "margin:0 0 10px;font-size:13px;opacity:.85";

      const chips = el("div", "");
      chips.style.cssText = "display:flex;flex-wrap:wrap;gap:8px";

      function chip(href, label, sub) {
        const a = document.createElement("a");
        a.href = href;
        a.textContent = label;
        a.title = sub || "";
        a.style.cssText = "text-decoration:none;display:inline-block;padding:6px 12px;border:1.5px solid var(--line,#c5d4d4);border-radius:99px;font-size:13px;font-weight:600;color:var(--pine,#0a4d4e);background:#fff";
        return a;
      }

      substances.forEach((s) => chips.append(chip("drug-directory.html#substance/" + encodeURIComponent(s.id), s.name)));
      generics.forEach((g) => chips.append(chip("drug-directory.html#generic/" + encodeURIComponent(g.id), g.name, g.form || "")));
      brands.forEach((b) => chips.append(chip("drug-directory.html#brand/" + encodeURIComponent(b.id), b.brand + " (" + b.manufacturer + ")", b.medicine || "")));

      const more = document.createElement("p");
      more.style.cssText = "margin:12px 0 0;font-size:13px";
      const moreLink = document.createElement("a");
      moreLink.href = "drug-directory.html?q=" + encodeURIComponent(term);
      moreLink.textContent = "See all results in the Indian Drug Directory →";
      more.append(moreLink);

      disbPanel.replaceChildren(title, lead, chips, more);
      disbPanel.style.display = "block";
    } catch (e) {
      disbPanel.style.display = "none";
    }
  }

  function render() {
    const term = search.value.trim().toLowerCase();
    const section = sectionSelect.value;
    const level = levelSelect.value;
    const filtered = medicines.filter((medicine) => {
      const listings = medicine.nlem?.listings ?? [];
      const searchable = [
        medicine.genericName,
        ...(medicine.aliases ?? []),
        ...(medicine.ingredients ?? []),
        medicine.therapeuticClass,
        ...listings.flatMap((l) => [l.sectionTitle, l.category]),
      ].join(" ").toLowerCase();

      if (!searchable.includes(term)) return false;
      if (section && !listings.some((l) => l.sectionTitle === section)) return false;
      if (level && !(medicine.nlem?.levels ?? []).includes(level)) return false;
      return true;
    });

    status.textContent = `${filtered.length} medicine${filtered.length === 1 ? "" : "s"}`;
    list.replaceChildren();

    for (const medicine of filtered) {
      const card = el("article", "medicine-library__card");

      const title = el("h2", "", medicine.genericName);
      const classification = el("p", "", medicine.therapeuticClass ?? "");
      const ingredients = el("p", "", `Ingredients: ${(medicine.ingredients ?? []).join(" + ")}`);

      const details = document.createElement("details");
      details.append(el("summary", "", "How it works"));
      details.append(el("p", "", medicine.mechanismOfAction ?? "No summary added yet."));

      card.append(title, classification, ingredients, details);

      const nlem = medicine.nlem;
      if (nlem) {
        const levels = el("p", "medicine-library__levels");
        for (const l of nlem.levels) {
          const badge = el("span", "medicine-library__badge", `${l} · ${LEVEL_NAMES[l] ?? l}`);
          levels.append(badge);
        }

        const forms = document.createElement("details");
        forms.append(el("summary", "", "NLEM dosage forms and strengths"));
        for (const listing of nlem.listings) {
          const block = el("div", "medicine-library__listing");
          block.append(el("p", "medicine-library__listing-head",
            `Section ${listing.nlemId} · ${listing.category || listing.sectionTitle} (${listing.level})`));
          const ul = document.createElement("ul");
          for (const f of listing.forms) ul.append(el("li", "", f));
          block.append(ul);
          if (listing.formsNeedReview) {
            block.append(el("p", "medicine-library__review",
              `Check this entry against gazette page ${listing.page}: the table is split across pages.`));
          }
          forms.append(block);
        }
        card.append(levels, forms);
      }

      card.append(
        el("p", "", `NLEM 2022 membership: ${medicine.nlem2022Membership ?? "unverified"}`),
        el("p", "", `RxNorm: ${medicine.rxnorm?.status ?? "not reviewed"}`),
      );

      const disbLink = document.createElement("p");
      disbLink.style.cssText = "margin-top:8px;font-size:13px";
      const a = document.createElement("a");
      a.href = "drug-directory.html?q=" + encodeURIComponent(medicine.genericName);
      a.textContent = "🇮🇳 Search in Indian Drug Directory";
      disbLink.append(a);
      card.append(disbLink);

      const src = el("p", "medicine-library__source", "Educational study note · Med Sense library · Last reviewed Nov 2026");
      src.style.cssText = "font-size:12px;color:var(--muted);margin-top:8px;padding-top:6px;border-top:1px dashed var(--line)";
      card.append(src);
      list.append(card);
    }

    // Live DISB matches for the current search term
    clearTimeout(disbTimer);
    const q = search.value.trim();
    disbTimer = setTimeout(() => fetchDisb(q), 220);
  }

  search.addEventListener("input", render);
  sectionSelect.addEventListener("change", render);
  levelSelect.addEventListener("change", render);
  render();
}

startLibrary().catch((error) => {
  root.textContent = `Medicine library could not load: ${error.message}`;
});
