/* Med Sense: invite line for shared text, and a scan-to-open footer on printed pages */
(function () {
  var SITE = "https://medsense-3nku.onrender.com";
  window.MS_INVITE = "Made with Med Sense. Try it: " + SITE;
  document.addEventListener("DOMContentLoaded", function () {
    var f = document.createElement("div");
    f.className = "ms-print-invite";
    f.innerHTML = '<img src="img/site-qr.png" alt="QR code for Med Sense"><div><b>Scan to open Med Sense</b><br>' +
      SITE.replace("https://", "") + "<br><small>Educational information only. Not a diagnostic tool.</small></div>";
    document.body.appendChild(f);
  });
})();
