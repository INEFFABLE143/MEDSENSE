/* Jan Aushadhi search box for pages marked with data-pmbjp. */
document.querySelectorAll("[data-pmbjp]").forEach(function (box) {
  box.innerHTML = '<div class="box" style="margin:16px 0;padding:16px;border:1px solid var(--line);border-radius:14px"><h3>Jan Aushadhi generics (PMBJP)</h3><p>Search the government list by ingredient name.</p><input type="search" aria-label="Search Jan Aushadhi products" placeholder="e.g. paracetamol, metformin" style="width:100%;box-sizing:border-box;padding:10px"><div aria-live="polite"></div><p><a href="janaushadhi.html">Browse the full list</a></p></div>';
  var input = box.querySelector("input"), out = input.nextElementSibling;
  input.addEventListener("input", function () {
    var q = input.value.trim();
    if (q.length < 2) { out.innerHTML = ""; return; }
    MSJan.load().then(function (d) {
      if (input.value.trim() !== q) return;
      var r = MSJan.search(d.items, q);
      out.innerHTML = r.length ? "<p>" + r.length + " match(es)</p>" + r.slice(0, 5).map(MSJan.card).join("") : "<p>No match in the list.</p>";
    }).catch(function () { out.textContent = "The list could not be loaded."; });
  });
});
