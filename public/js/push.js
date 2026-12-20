/* Med Sense — push notification helper (used by tools.html).
   Every step has a timeout and a readable error, so "Turn on" can never hang silently. */
window.MSPush = (function () {
  var supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  var isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  var standalone = (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
  var noop = function () {};

  function withTimeout(p, ms, msg) {
    return new Promise(function (resolve, reject) {
      var t = setTimeout(function () { reject(new Error(msg)); }, ms);
      Promise.resolve(p).then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
    });
  }

  function b64(s) {
    // base64url VAPID public key -> Uint8Array (required by PushManager)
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

  // Was this browser subscription created with the server's CURRENT public key?
  function sameKey(sub, keyBytes) {
    try {
      var k = sub && sub.options && sub.options.applicationServerKey;
      if (!k) return true; // cannot tell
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
      if (!r.ok) throw new Error((j && (j.error || j.message)) || ("Request failed (" + r.status + ")"));
      return j;
    });
  }

  function post(url, body) {
    return withTimeout(fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }), 20000, "The server did not answer in time (it may be waking up). Try again in a moment.").then(parseJson);
  }

  function getConfig() {
    return withTimeout(fetch("/api/push/config"), 20000, "The server did not answer in time (it may be waking up). Try again in a moment.").then(parseJson);
  }

  // One service worker for the whole site. `ready` only resolves once a worker is ACTIVE, so it is time-limited.
  function reg() {
    return navigator.serviceWorker.register("/sw.js", { scope: "/" })
      .catch(function (e) { throw new Error("Could not register the service worker: " + ((e && e.message) || e)); })
      .then(function () {
        return withTimeout(navigator.serviceWorker.ready, 12000,
          "The service worker did not start. Close every Med Sense tab, reopen the site (Ctrl+Shift+R) and try again.");
      });
  }

  function current() {
    return supported ? reg().then(function (r) { return r.pushManager.getSubscription(); }) : Promise.resolve(null);
  }

  // Make sure an existing subscription matches the server key and is known to the server.
  // Returns the (possibly new) subscription, or null if the browser has none.
  function ensure(registration, cfg) {
    return registration.pushManager.getSubscription().then(function (s) {
      if (!s) return null;
      var key = b64(cfg.key);
      var ready = sameKey(s, key) ? Promise.resolve(s)
        : s.unsubscribe().catch(noop).then(function () {
            return registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
          });
      return ready.then(function (ns) {
        return post("/api/push/subscribe", { sub: ns.toJSON() }).then(function () { return ns; });
      });
    });
  }

  // "on" = this browser has a subscription AND the server has it registered.
  function status() {
    if (!supported) return Promise.resolve(isIOS && !standalone ? "ios-install" : "unsupported");
    if (Notification.permission === "denied") return Promise.resolve("blocked");
    if (Notification.permission !== "granted") return Promise.resolve("off");
    return Promise.all([reg(), getConfig()]).then(function (x) {
      if (!x[1].enabled || !x[1].key) return "off";
      return ensure(x[0], x[1]).then(function (s) { return s ? "on" : "off"; });
    }).catch(function () { return "off"; });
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

    // 1) Ask permission FIRST, straight from the tap. Phones (especially iOS) refuse the prompt if
    //    other async work happened before it, which made "Turn on" silently do nothing.
    var perm = Notification.permission === "granted" ? Promise.resolve("granted") : Promise.resolve(Notification.requestPermission());
    return perm.then(function (p) {
      if (p !== "granted") {
        if (p === "denied") throw new Error("Permission was blocked. Allow notifications for this site in browser settings, then try again.");
        throw new Error("Permission was not given. If no popup appeared, tap the lock / bell icon next to the address bar, set Notifications to Allow, then try again.");
      }
      return Promise.all([reg(), getConfig()]);
    }).then(function (x) {
      var registration = x[0], cfg = x[1];
      if (!cfg.enabled || !cfg.key) {
        throw new Error(cfg.reason || "Notifications aren't set up on the server yet. Check VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY, then redeploy.");
      }
      var key = b64(cfg.key);
      return registration.pushManager.getSubscription().then(function (existing) {
        if (existing && sameKey(existing, key)) return existing;
        return (existing ? existing.unsubscribe().catch(noop) : Promise.resolve()).then(function () {
          return withTimeout(registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }), 25000,
            "The browser's push service did not answer. Check your internet, and that Chrome/Edge is allowed to reach Google services, then try again.");
        }).catch(function (e) {
          throw new Error("Could not start push: " + ((e && (e.message || e.name)) || String(e)));
        });
      });
    }).then(function (s) {
      if (!s) throw new Error("No push subscription was created.");
      return post("/api/push/subscribe", { sub: s.toJSON() }).then(function () { return s; });
    }).catch(function (e) {
      var msg = (e && e.message) || String(e);
      if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) {
        throw new Error("Could not reach the server. Check your connection and try again.");
      }
      if (/push service error|Registration failed|AbortError|NotAllowedError/i.test(msg) && !/^Could not start push/.test(msg)) {
        throw new Error("Push registration failed on this device. Clear site data for this site, allow notifications, use Chrome (not an in-app browser), and on iPhone add the site to the Home Screen first (iOS 16.4+).");
      }
      throw e instanceof Error ? e : new Error(msg);
    });
  }

  function disable() {
    return current().then(function (s) {
      if (!s) return;
      return post("/api/push/unsubscribe", { endpoint: s.endpoint }).catch(noop).then(function () { return s.unsubscribe(); });
    });
  }

  function syncReminders(items) {
    return current().then(function (s) {
      if (!s) return null;
      return post("/api/push/reminders", { sub: s.toJSON(), items: items, tz: new Date().getTimezoneOffset() });
    }).catch(function () { return null; });
  }

  // Compatibility: older tools.js called heal()
  function heal() { return status().then(function (st) { return st === "on"; }); }

  // Human-readable health report for the on-page "Check notifications" button.
  function report() {
    var L = [];
    var host = function (u) { try { return new URL(u).host; } catch (e) { return "?"; } };
    L.push("Secure page (https): " + (window.isSecureContext ? "yes" : "NO"));
    L.push("Push supported here: " + (supported ? "yes" : "NO" + (isIOS && !standalone ? " (iPhone: open from the Home Screen icon)" : "")));
    if (isIOS) L.push("Opened from Home Screen icon: " + (standalone ? "yes" : "NO"));
    if (!supported) return Promise.resolve(L.join("\n"));
    L.push("Permission: " + Notification.permission);
    return reg().then(function (r) {
      var w = r.active;
      L.push("Service worker: " + (w ? w.state : "none") + " (" + (w ? new URL(w.scriptURL).pathname : "-") + ")");
      return Promise.all([r.pushManager.getSubscription(), getConfig().catch(function (e) { L.push("Server config: ERROR " + e.message); return null; })]);
    }).then(function (x) {
      var s = x[0], cfg = x[1];
      if (cfg) L.push("Server: push " + (cfg.enabled ? "enabled" : "OFF (" + cfg.reason + ")") + ", storage " + cfg.storage);
      L.push("This browser has a subscription: " + (s ? "yes (" + host(s.endpoint) + ")" : "NO"));
      if (!s) return;
      if (cfg && cfg.key) L.push("Subscription matches server key: " + (sameKey(s, b64(cfg.key)) ? "yes" : "NO (tap Turn off, then Turn on)"));
      return post("/api/push/check", { endpoint: s.endpoint }).then(function (c) {
        L.push("Server has this device registered: " + (c.known ? "yes" : "NO (tap Turn on)"));
        if (c.known) L.push("Reminders saved on server: " + c.reminders);
      }, function (e) { L.push("Server check failed: " + e.message); });
    }).catch(function (e) { L.push("Problem: " + ((e && e.message) || e)); })
      .then(function () { return L.join("\n"); });
  }

  // Ask the server to push a real test notification to this device; resolves with the push service's real answer.
  function sendTest() {
    return current().then(function (s) {
      if (!s) return { ok: false, message: "This browser has no subscription. Tap Turn on notifications first." };
      return fetch("/api/push/test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: s.endpoint }) })
        .then(function (r) { return r.json(); });
    }).catch(function (e) { return { ok: false, message: (e && e.message) || String(e) }; });
  }

  return { supported: supported, status: status, enable: enable, disable: disable, syncReminders: syncReminders, heal: heal, report: report, sendTest: sendTest };
})();
