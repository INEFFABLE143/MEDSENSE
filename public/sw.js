/* Med Sense — lightweight offline cache for shell + core data */
const CACHE = "medsense-v11";
const ASSETS = [
  "./",
  "./index.html",
  "./dashboard.html",
  "./checker.html",
  "./search.html",
  "./scan.html",
  "./scan-photo.html",
  "./medicine-scan.html",
  "./medicine-library.html",
  "./drug-directory.html",
  "./css/brand.css",
  "./css/layout.css",
  "./css/medicine-library.css",
  "./css/effects.css",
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
  "./admin.html",
  "./img/apple-touch-icon.png",
  "./data/diseases.json",
  "./data/medicines.json",
  "./data/ingredients.json",
  "./img/med-sense-icon.svg",
  "./img/med-sense-logo.svg",
  "./img/med-sense-logo-dark.svg",
  "./img/icon-192.png",
  "./img/icon-512.png",
  "./manifest.webmanifest"
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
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
  event.waitUntil(self.registration.showNotification(d.title || "Med Sense", {
    body: d.body || "",
    icon: "img/icon-192.png",
    badge: "img/icon-192.png",
    tag: d.tag || "medsense",
    data: { url: d.url || "/" }
  }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin).href;
  event.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const c of list) if (c.url.startsWith(self.location.origin) && "focus" in c) { c.navigate(url); return c.focus(); }
    return clients.openWindow(url);
  }));
});
