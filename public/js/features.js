/* Med Sense — Read aloud: speaks the main content of the current page. */
(function () {
  if (!("speechSynthesis" in window)) return;
  function main() { return document.getElementById("app") || document.querySelector(".main") || document.querySelector("main") || document.body; }
  document.addEventListener("DOMContentLoaded", function () {
    var b = document.createElement("button");
    b.type = "button"; b.className = "ms-read no-print"; b.textContent = "🔊 Read aloud";
    b.style.cssText = "position:fixed;right:140px;bottom:18px;z-index:60;border:0;border-radius:99px;padding:10px 16px;font:700 14px var(--font-body,Arial);background:var(--teal,#0f8a82);color:#fff;box-shadow:0 8px 20px -8px rgba(0,0,0,.45);cursor:pointer";
    var speaking = false;
    var float = document.createElement("button");
    float.type = "button"; float.className = "ms-stop no-print"; float.textContent = "⏹ Stop reading"; float.hidden = true;
    float.onclick = function () { stop(); };
    document.body.appendChild(float);
    function stop() { float.hidden = true; speechSynthesis.cancel(); speaking = false; b.textContent = "🔊 Read aloud"; }
    b.onclick = function () {
      if (speaking) return stop();
      var el = main().cloneNode(true);
      el.querySelectorAll("script,style,input,select,textarea,button,svg").forEach(function (n) { n.remove(); });
      var text = (el.innerText || el.textContent).replace(/\s+/g, " ").trim().slice(0, 6000);
      if (!text) return;
      var u = new SpeechSynthesisUtterance(text);
      u.lang = "en-IN"; u.rate = 0.95; u.onend = u.onerror = stop;
      speechSynthesis.speak(u); speaking = true; float.hidden = false; b.textContent = "⏹ Stop reading";
    };
    addEventListener("hashchange", stop);
    document.body.appendChild(b);
  });
})();

/* Load ting sound helper so open tabs can play on push */
(function () {
  if (document.querySelector('script[data-ms-ting]')) return;
  var s = document.createElement("script");
  s.src = "js/ting.js";
  s.async = true;
  s.setAttribute("data-ms-ting", "1");
  document.head.appendChild(s);
})();
