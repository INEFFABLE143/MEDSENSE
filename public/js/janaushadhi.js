/* Med Sense: Jan Aushadhi (PMBJP) product list panel. Uses /api/pmbjp/search. */
(function () {
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
  function mount(box) {
    if (!box || box.dataset.ready) return;
    box.dataset.ready = "1";
    box.style.cssText = "margin:16px 0;padding:16px 18px;border:1.5px solid var(--line,#c5d4d4);border-radius:12px";
    box.innerHTML = '<h3 style="margin:0 0 6px;font-size:16px">Jan Aushadhi generics (PMBJP)</h3>' +
      '<p style="margin:0 0 10px;font-size:13px">2,453 listed items, including surgical items and supplements. Search by generic (ingredient) name.</p>' +
      '<input type="search" aria-label="Search Jan Aushadhi products" placeholder="e.g. paracetamol, metformin" style="width:100%;box-sizing:border-box;padding:10px;border-radius:8px;border:1.5px solid var(--line,#c5d4d4)">' +
      '<div aria-live="polite"></div>' +
      '<p style="margin:10px 0 0;font-size:12px;opacity:.8">Source: PMBI Product List, janaushadhi.gov.in, downloaded 24 Dec 2026. Prices and availability can change. Educational only.</p>';
    var input = box.querySelector("input"), out = input.nextElementSibling, timer, latest = 0;
    function run(q) {
      var id = ++latest;
      if (q.length < 2) { out.innerHTML = ""; return; }
      fetch("/api/pmbjp/search?limit=20&q=" + encodeURIComponent(q)).then(function (r) {
        if (!r.ok) throw new Error();
        return r.json();
      }).then(function (d) {
        if (id !== latest) return;
        out.innerHTML = d.items.length ? d.items.map(function (x) {
          var price = Number(x.mrp) > 0 ? "MRP ₹" + esc(x.mrp) : "Price not listed";
          return '<p style="margin:10px 0 0;font-size:14px"><b>' + esc(x.generic_name) + "</b><br>" + price + " · " + esc(x.unit_size) + " · " + esc(x.group_name) + " · Code " + esc(x.drug_code) + "</p>";
        }).join("") + (d.matches > d.items.length ? '<p style="font-size:13px">Showing ' + d.items.length + " of " + d.matches + " matches. Type more to narrow.</p>" : "")
          : '<p style="font-size:14px">No Jan Aushadhi match.</p>';
      }).catch(function () { if (id === latest) out.innerHTML = "<p>Could not load the list. Try again.</p>"; });
    }
    function queue(v) { clearTimeout(timer); timer = setTimeout(function () { run(v.trim()); }, 250); }
    input.addEventListener("input", function () { queue(input.value); });
    /* follow the page's own search box */
    document.addEventListener("input", function (e) {
      var t = e.target;
      if (t !== input && box.isConnected && t.type === "search") { input.value = t.value; queue(t.value); }
    });
    var q = new URLSearchParams(location.search).get("q");
    if (q) { input.value = q; run(q); }
  }
  window.JanAushadhi = { mount: mount };
  document.querySelectorAll("[data-pmbjp]").forEach(mount);
})();
