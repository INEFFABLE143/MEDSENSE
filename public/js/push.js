/* Med Sense — push notification helper (used by tools.html). */
window.MSPush = (function () {
  var supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  var isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  var standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

  function b64(s) {
    // Convert base64url VAPID public key to Uint8Array (required by PushManager)
    if (!s || typeof s !== "string") throw new Error("Invalid VAPID public key from server.");
    s = s.trim();
    var p = "=".repeat((4 - (s.length % 4)) % 4);
    try {
      var r = atob((s + p).replace(/-/g, "+").replace(/_/g, "/"));
      return Uint8Array.from(r, function (c) { return c.charCodeAt(0); });
    } catch (e) {
      throw new Error("VAPID public key is not valid base64. Re-paste VAPID_PUBLIC_KEY on the server.");
    }
  }

  // Does an existing browser subscription belong to the server's CURRENT VAPID key?
  // If the keys were ever changed on the server, the old subscription still looks "on" but pushes are rejected.
  function sameKey(sub, keyBytes) {
    try {
      var k = sub && sub.options && sub.options.applicationServerKey;
      if (!k) return true; // cannot tell -> assume fine
      var a = new Uint8Array(k);
      if (a.length !== keyBytes.length) return false;
      for (var i = 0; i < a.length; i++) if (a[i] !== keyBytes[i]) return false;
      return true;
    } catch (e) { return true; }
  }

  function parseJson(r) {
    return r.text().then(function (t) {
      var j = null;
      try { j = t ? JSON.parse(t) : {}; } catch (e) {
        if (!r.ok) throw new Error("Server error (" + r.status + "). Is the site online?");
        throw new Error("Unexpected response from server.");
      }
      if (!r.ok) throw new Error((j && j.error) || ("Request failed (" + r.status + ")"));
      return j;
    });
  }

  function post(url, body) {
    return fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }).then(parseJson);
  }

  // Always use absolute path + root scope so every page (and the PWA) shares one worker.
  function reg() {
    return navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then(function () {
        return navigator.serviceWorker.ready;
      })
      .then(function (r) {
        if (navigator.serviceWorker.controller) return r;
        return new Promise(function (resolve) {
          navigator.serviceWorker.addEventListener("controllerchange", function once() {
            navigator.serviceWorker.removeEventListener("controllerchange", once);
            resolve(r);
          });
          setTimeout(function () { resolve(r); }, 2500);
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
    if (!window.isSecureContext && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") {
      return Promise.reject(new Error("Notifications need HTTPS (or localhost). Open the site over https://"));
    }
    if (!supported) {
      if (isIOS && !standalone) {
        return Promise.reject(new Error("On iPhone: Share → Add to Home Screen, open from the icon, then try again (iOS 16.4+)."));
      }
      return Promise.reject(new Error("This browser does not support web push."));
    }

    // 1) Register SW first, 2) permission, 3) subscribe — order browsers expect
    return reg()
      .then(function (registration) {
        return fetch("/api/push/config").then(parseJson).then(function (cfg) {
          if (!cfg.enabled || !cfg.key) {
            throw new Error(
              (cfg.reason) ||
              "Notifications aren't set up on the server yet. Set VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY, then redeploy/restart."
            );
          }
          return Notification.requestPermission().then(function (p) {
            if (p !== "granted") {
              if (p === "denied") {
                throw new Error("Permission was blocked. Allow notifications for this site in browser settings, then try again.");
              }
              throw new Error("Permission was not given.");
            }
            return registration.pushManager.getSubscription().then(function (existing) {
              var key = b64(cfg.key);
              // FIX: reuse the old subscription only if it was made with the server's current key
              if (existing && sameKey(existing, key)) return existing;
              return (existing ? existing.unsubscribe() : Promise.resolve()).then(function () {
                return registration.pushManager.subscribe({
                  userVisibleOnly: true,
                  applicationServerKey: key
                });
              }).catch(function (e) {
                var msg = (e && (e.message || e.name)) || String(e);
                throw new Error("Could not start push: " + msg);
              });
            });
          });
        });
      })
      .then(function (s) {
        if (!s) throw new Error("No push subscription was created.");
        return post("/api/push/subscribe", { sub: s.toJSON() }).then(function () { return s; });
      })
      .catch(function (e) {
        var msg = (e && e.message) || String(e);
        if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) {
          throw new Error("Could not reach the server. Check your connection and try again.");
        }
        if (/push service error|Registration failed|AbortError|NotAllowedError/i.test(msg)) {
          throw new Error(
            "Push registration failed on this device. " +
            "Try: 1) Clear site data for this site, 2) Allow notifications in browser/phone settings, " +
            "3) Use Chrome (not an in-app browser), 4) On iPhone: Add to Home Screen first (iOS 16.4+)."
          );
        }
        throw e instanceof Error ? e : new Error(msg);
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

  // Self-repair, run when the Tools page opens: if notifications are already allowed, make sure the browser
  // subscription matches the server's key AND that the server still knows about it (servers restart, DBs reset).
  function heal() {
    if (!supported || Notification.permission !== "granted") return Promise.resolve(false);
    return Promise.all([reg(), fetch("/api/push/config").then(parseJson)]).then(function (x) {
      var registration = x[0], cfg = x[1];
      if (!cfg.enabled || !cfg.key) return false;
      return registration.pushManager.getSubscription().then(function (s) {
        if (!s) return false;
        var key = b64(cfg.key);
        var ready = sameKey(s, key) ? Promise.resolve(s) : s.unsubscribe().then(function () {
          return registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
        });
        return ready.then(function (ns) {
          return post("/api/push/subscribe", { sub: ns.toJSON() }).then(function () { return true; });
        });
      });
    }).catch(function () { return false; });
  }

  return { supported: supported, status: status, enable: enable, disable: disable, syncReminders: syncReminders, heal: heal };
})();
