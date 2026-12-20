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
              if (existing) return existing;
              return registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: b64(cfg.key)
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

  return { supported: supported, status: status, enable: enable, disable: disable, syncReminders: syncReminders };
})();
