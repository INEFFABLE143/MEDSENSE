/* Med Sense — push notification helper (used by tools.html). */
window.MSPush = (function () {
  var supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  var isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  var standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  function b64(s) {
    var p = "=".repeat((4 - s.length % 4) % 4), r = atob((s + p).replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(r, function (c) { return c.charCodeAt(0); });
  }
  function post(url, body) {
    return fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "Request failed"); return j; }); });
  }
  function reg() { return navigator.serviceWorker.register("sw.js").then(function () { return navigator.serviceWorker.ready; }); }
  function current() { return supported ? reg().then(function (r) { return r.pushManager.getSubscription(); }) : Promise.resolve(null); }
  function status() {
    if (!supported) return Promise.resolve(isIOS && !standalone ? "ios-install" : "unsupported");
    if (Notification.permission === "denied") return Promise.resolve("blocked");
    return current().then(function (s) { return s ? "on" : "off"; });
  }
  function enable() {
    return fetch("/api/push/config").then(function (r) { return r.json(); }).then(function (cfg) {
      if (!cfg.enabled) throw new Error("Notifications aren't set up on the server yet.");
      return Notification.requestPermission().then(function (p) {
        if (p !== "granted") throw new Error("Permission was not given.");
        return reg().then(function (r) {
          return r.pushManager.getSubscription().then(function (s) {
            return s || r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(cfg.key) });
          });
        });
      });
    }).then(function (s) { return post("/api/push/subscribe", { sub: s.toJSON() }).then(function () { return s; }); });
  }
  function disable() {
    return current().then(function (s) {
      if (!s) return;
      return post("/api/push/unsubscribe", { endpoint: s.endpoint }).catch(function () {}).then(function () { return s.unsubscribe(); });
    });
  }
  function syncReminders(items) {
    return current().then(function (s) {
      if (!s) return null;
      return post("/api/push/reminders", { sub: s.toJSON(), items: items, tz: new Date().getTimezoneOffset() });
    }).catch(function () { return null; });
  }
  return { supported: supported, status: status, enable: enable, disable: disable, syncReminders: syncReminders };
})();
