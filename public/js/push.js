/* Med Sense — push notification helper (used by tools.html). */
window.MSPush = (function () {
  var supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  var isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  var standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

  function b64(s) {
    // Convert base64url VAPID public key to Uint8Array (required by PushManager)
    var p = "=".repeat((4 - (s.length % 4)) % 4);
    var r = atob((s + p).replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(r, function (c) { return c.charCodeAt(0); });
  }

  function post(url, body) {
    return fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok) throw new Error(j.error || "Request failed");
        return j;
      });
    });
  }

  // Always use absolute path + root scope so every page (and the PWA) shares one worker.
  function reg() {
    return navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then(function () {
        return navigator.serviceWorker.ready;
      })
      .then(function (r) {
        // On some mobile browsers the SW must be controlling the page before subscribe succeeds.
        if (navigator.serviceWorker.controller) return r;
        return new Promise(function (resolve) {
          navigator.serviceWorker.addEventListener("controllerchange", function once() {
            navigator.serviceWorker.removeEventListener("controllerchange", once);
            resolve(r);
          });
          // Fallback if controllerchange never fires (already controlling or same SW).
          setTimeout(function () { resolve(r); }, 1500);
        });
      });
  }

  function current() {
    return supported
      ? reg().then(function (r) { return r.pushManager.getSubscription(); })
      : Promise.resolve(null);
  }

  function status() {
    if (!supported) return Promise.resolve(isIOS && !standalone ? "ios-install" : "unsupported");
    if (Notification.permission === "denied") return Promise.resolve("blocked");
    return current().then(function (s) { return s ? "on" : "off"; });
  }

  function enable() {
    return fetch("/api/push/config")
      .then(function (r) { return r.json(); })
      .then(function (cfg) {
        if (!cfg.enabled || !cfg.key) {
          throw new Error("Notifications aren't set up on the server yet. Check VAPID keys on Render.");
        }
        return Notification.requestPermission().then(function (p) {
          if (p !== "granted") throw new Error("Permission was not given.");
          return reg().then(function (r) {
            return r.pushManager.getSubscription().then(function (s) {
              if (s) return s;
              try {
                return r.pushManager.subscribe({
                  userVisibleOnly: true,
                  applicationServerKey: b64(cfg.key)
                });
              } catch (e) {
                // Synchronous failures (bad key format, etc.)
                throw new Error("Could not start push: " + (e.message || e.name || "unknown error"));
              }
            });
          });
        });
      })
      .then(function (s) {
        return post("/api/push/subscribe", { sub: s.toJSON() }).then(function () { return s; });
      })
      .catch(function (e) {
        // Map the common Chrome mobile error to a clearer message.
        var msg = (e && e.message) || String(e);
        if (/push service error|Registration failed|AbortError/i.test(msg)) {
          throw new Error(
            "Push registration failed on this device. " +
            "Try: 1) Clear site data for this site, 2) Make sure Chrome notifications are allowed in phone settings, " +
            "3) Open the site in Chrome (not an in-app browser), 4) If on iPhone, add to Home Screen first."
          );
        }
        throw e;
      });
  }

  function disable() {
    return current().then(function (s) {
      if (!s) return;
      return post("/api/push/unsubscribe", { endpoint: s.endpoint })
        .catch(function () {})
        .then(function () { return s.unsubscribe(); });
    });
  }

  function syncReminders(items) {
    return current()
      .then(function (s) {
        if (!s) return null;
        return post("/api/push/reminders", {
          sub: s.toJSON(),
          items: items,
          tz: new Date().getTimezoneOffset()
        });
      })
      .catch(function () { return null; });
  }

  return { supported: supported, status: status, enable: enable, disable: disable, syncReminders: syncReminders };
})();
