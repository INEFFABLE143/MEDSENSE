/* Med Sense — lightweight offline cache for shell + core data */
const CACHE = "medsense-v41";
const ASSETS = [
  "./",
  "./index.html",
  "./dashboard.html",
  "./checker.html",
  "./search.html",
  "./scan.html",
  "./scan-photo.html",
  "./medicine-scan.html",
  "./match.html",
  "./janaushadhi.html",
  "./js/jan.js",
  "./js/janaushadhi.js",
  "./data/pmbjp.json",
  "./js/match.js",
  "./js/match-core.js",
  "./medicine-library.html",
  "./drug-directory.html",
  "./css/brand.css",
  "./css/layout.css",
  "./css/medicine-library.css",
  "./css/effects.css",
  "./css/ux.css",
  "./css/motion.css",
  "./css/glass.css",
  "./css/fixes.css",
  "./how-to.html",
  "./js/invite.js",
  "./img/site-qr.png",
  "./video/poster.jpg",
  "./js/overdose.js",
  "./js/motion.js",
  "./js/ux.js",
  "./js/extras.js",
  "./records.html",
  "./js/records.js",
  "./js/redesign.js",
  "./emergency.html",
  "./js/theme.js",
  "./js/install.js",
  "./js/sidebar.js",
  "./js/drug-directory.js",
  "./js/medicine-library.js",
  "./js/suggest.js",
  "./js/fdacard.js",
  "./js/effects.js",
  "./js/features.js",
  "./js/tools.js",
  "./tools.html",
  "./js/push.js",
  "./js/ting.js",
  "./js/study-quiz.js",
  "./admin.html",
  "./img/apple-touch-icon.png",
  "./data/diseases.json",
  "./data/medicines.json",
  "./data/ingredients.json",
  "./img/med-sense-icon.svg",
  "./img/med-sense-logo.svg",
  "./img/med-sense-logo-dark.svg",
  "./img/icon-192.png",
  "./favicon.ico",
  "./favicon-32.png",
  "./img/icon-192-maskable.png",
  "./img/icon-512.png",
  "./manifest.webmanifest"
];

self.addEventListener("install", (event) => {
  // FIX: cache.addAll() rejects if ANY file fails, which made the whole service worker (and push) fail to install.
  // Cache each file separately and ignore failures.
  event.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(ASSETS.map((a) => c.add(a).catch(() => {}))))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  // API calls are never cached
  if (url.pathname.startsWith("/api/")) return;
  // Videos stream straight from the server (seeking needs partial requests)
  if (url.pathname.endsWith(".mp4")) return;
  // Network first: visitors always get the latest pages/CSS/JS after a deploy.
  // The cache is only a fallback when offline.
  event.respondWith(
    fetch(req).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
      }
      return res;
    }).catch(() => caches.match(req).then((cached) => cached || caches.match("./index.html")))
  );
});

// Push notifications: update announcements and medicine reminders
self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch (e) { d = { body: event.data && event.data.text() }; }
  event.waitUntil((async () => {
    // Tell any open Med Sense tabs to play the in-app ting
    try {
      const list = await clients.matchAll({ type: "window", includeUncontrolled: true });
      list.forEach((c) => { try { c.postMessage({ type: "ms-ting", due: d.due, t: d.t }); } catch (e) {} });
    } catch (e) {}
    // System notification (OS picks the sound on most phones)
    await self.registration.showNotification(d.title || "Med Sense", {
      body: d.body || "",
      icon: "/img/icon-192.png",
      badge: "/img/icon-192.png",
      tag: d.tag || "medsense",
      renotify: true,   // FIX: without this, a new notification with the same tag replaces the old one silently (no sound/vibration)
      data: { url: d.url || "/" },
      requireInteraction: false,
      silent: false,
      vibrate: [80, 40, 80]
    });
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin).href;
  event.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const c of list) if (c.url.startsWith(self.location.origin) && "focus" in c) { c.navigate(url); return c.focus(); }
    return clients.openWindow(url);
  }));
});

// When the browser rotates the push endpoint (rare, but happens on some Android builds),
// re-subscribe and tell the server so reminders keep working.
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil((async () => {
    try {
      const cfg = await fetch("/api/push/config").then((r) => r.json());
      if (!cfg.enabled || !cfg.key) return;
      const key = (() => {
        const s = cfg.key, p = "=".repeat((4 - (s.length % 4)) % 4);
        const r = atob((s + p).replace(/-/g, "+").replace(/_/g, "/"));
        return Uint8Array.from(r, (c) => c.charCodeAt(0));
      })();
      const sub = await self.registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: key
      });
      await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sub: sub.toJSON() })
      });
    } catch (e) {
      // Silent — next visit can re-enable
    }
  })());
});
