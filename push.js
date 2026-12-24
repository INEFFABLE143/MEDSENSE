// Med Sense — web push: update broadcasts + medicine reminders.
// Env vars (set in Render > Environment, or in a local .env file):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY  (npx web-push generate-vapid-keys)
//   VAPID_SUBJECT   e.g. mailto:you@example.com
//   DATABASE_URL    Neon Postgres connection string (keeps subscribers across redeploys)
//   MONGODB_URI     or a MongoDB Atlas connection string instead
//   ADMIN_PASSWORD  password for /admin.html broadcasts
//   CRON_SECRET     secret for /api/push/tick (called every minute by cron-job.org)
const crypto = require("crypto");

// Optional local .env support (Render injects env vars itself — no file needed there)
try {
  const fs = require("fs");
  const path = require("path");
  const envPath = path.join(__dirname, ".env");
  if (fs.existsSync(envPath)) {
    fs.readFileSync(envPath, "utf8").split("\n").forEach(function (line) {
      line = line.trim();
      if (!line || line.startsWith("#")) return;
      const i = line.indexOf("=");
      if (i < 1) return;
      const k = line.slice(0, i).trim();
      let v = line.slice(i + 1).trim();
      // Strip surrounding quotes from values
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1);
      }
      if (process.env[k] === undefined) process.env[k] = v;
    });
  }
} catch (e) { /* ignore */ }

let webpush = null;
try { webpush = require("web-push"); } catch (e) { console.warn("web-push not installed — push disabled"); }

// Trim whitespace/newlines that often get pasted into host env panels
function env(name) {
  const v = process.env[name];
  if (v == null) return "";
  return String(v).trim().replace(/^["']|["']$/g, "");
}

const PUB = env("VAPID_PUBLIC_KEY");
const PRIV = env("VAPID_PRIVATE_KEY");
const SUBJECT = env("VAPID_SUBJECT") || "mailto:admin@medsense.app";

let enabled = false;
let disableReason = null;
if (!webpush) {
  disableReason = "web-push package is not installed (run npm install)";
} else if (!PUB && !PRIV) {
  disableReason = "VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are not set";
} else if (!PUB) {
  disableReason = "VAPID_PUBLIC_KEY is missing";
} else if (!PRIV) {
  disableReason = "VAPID_PRIVATE_KEY is missing";
} else {
  try {
    // FIX: detect a public/private key that do NOT belong together (the cause of FCM "403 VAPID credentials
    // ... do not correspond"). The public key is derivable from the private key, so we can compare them.
    const b64u = (s) => Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64");
    const ecdh = crypto.createECDH("prime256v1");
    ecdh.setPrivateKey(b64u(PRIV));
    if (!ecdh.getPublicKey().equals(b64u(PUB))) {
      throw new Error("VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are not a matching pair. Generate ONE pair with `npx web-push generate-vapid-keys` and paste both");
    }
    webpush.setVapidDetails(SUBJECT, PUB, PRIV);
    enabled = true;
    console.log("Push: enabled (VAPID configured)");
  } catch (e) {
    disableReason = "Invalid VAPID keys: " + (e.message || e);
    console.warn("Push notifications off:", disableReason);
  }
}
if (!enabled) console.warn("Push notifications off:", disableReason);

// Storage: Neon / Postgres when DATABASE_URL is set, else MongoDB when MONGODB_URI is set,
// otherwise memory (lost on restart — subscribers are re-added when they next open the site).
let col = null, pool = null, pgInit = null, mongoInit = null; const mem = new Map();
const COLS = ["sub", "updates", "items", "tz", "last"];
const storageName = () => env("DATABASE_URL") ? "postgres" : env("MONGODB_URI") ? "mongodb" : "memory";

function pg() {
  if (!env("DATABASE_URL")) return Promise.resolve(null);
  if (pgInit) return pgInit;
  pgInit = (async () => {
    const { Pool } = require("pg");
    // Neon requires SSL; rejectUnauthorized:false avoids intermittent CA issues on Render
    const p = new Pool({
      connectionString: env("DATABASE_URL"),
      ssl: process.env.PGSSLMODE === "disable" ? false : { rejectUnauthorized: false },
      max: 3,
      idleTimeoutMillis: 20000,
      connectionTimeoutMillis: 15000,
      keepAlive: true
    });
    // FIX: Neon closes idle connections (scale-to-zero). Without an 'error' listener Node treats that
    // as an uncaught exception and the whole server crashes, which silently kills push + reminders.
    p.on("error", (e) => console.warn("Push: idle Postgres connection dropped (will reconnect):", e.message));
    try {
      await p.query(`CREATE TABLE IF NOT EXISTS push_subs (
        endpoint TEXT PRIMARY KEY, sub JSONB, updates BOOLEAN DEFAULT FALSE, items JSONB DEFAULT '[]',
        tz INTEGER DEFAULT 0, last JSONB DEFAULT '[]', created TIMESTAMPTZ DEFAULT NOW())`);
    } catch (e) {
      pgInit = null;            // allow a retry on the next call instead of caching the failure forever
      p.end().catch(() => {});
      throw e;
    }
    console.log("Push: connected to Postgres (Neon)");
    return (pool = p);
  })();
  return pgInit;
}
// One automatic retry: the first query after Neon wakes up can hit a dead pooled connection.
async function pq(sql, params) {
  const p = await pg();
  try { return await p.query(sql, params); }
  catch (e) {
    await new Promise((r) => setTimeout(r, 600));
    return p.query(sql, params);
  }
}
function db() {
  if (!env("MONGODB_URI") || env("DATABASE_URL")) return Promise.resolve(null);
  if (col) return Promise.resolve(col);
  if (mongoInit) return mongoInit;
  mongoInit = (async () => {
    try {
      const { MongoClient } = require("mongodb");
      const client = new MongoClient(env("MONGODB_URI"));
      await client.connect();
      const c = client.db("medsense").collection("push");
      await c.createIndex({ endpoint: 1 }, { unique: true });
      console.log("Push: connected to MongoDB");
      return (col = c);
    } catch (e) { mongoInit = null; throw e; }
  })();
  return mongoInit;
}
async function upsertRaw(endpoint, fields) {
  if (env("DATABASE_URL")) {
    const keys = Object.keys(fields).filter((k) => COLS.includes(k));
    const vals = keys.map((k) => (k === "updates" || k === "tz") ? fields[k] : JSON.stringify(fields[k]));
    return pq(
      `INSERT INTO push_subs (endpoint, ${keys.join(", ")}) VALUES ($1, ${keys.map((_, i) => "$" + (i + 2)).join(", ")})
       ON CONFLICT (endpoint) DO UPDATE SET ${keys.map((k) => k + " = EXCLUDED." + k).join(", ")}`, [endpoint, ...vals]);
  }
  const c = await db();
  if (c) return c.updateOne({ endpoint }, { $set: fields, $setOnInsert: { created: new Date() } }, { upsert: true });
  mem.set(endpoint, Object.assign(mem.get(endpoint) || { endpoint }, fields));
}
async function removeRaw(endpoint) {
  if (env("DATABASE_URL")) return pq("DELETE FROM push_subs WHERE endpoint = $1", [endpoint]);
  const c = await db(); if (c) return c.deleteOne({ endpoint }); mem.delete(endpoint);
}
// Reminder list kept in memory, so the every-minute check does not wake the database (Neon can sleep).
// Assumes one server instance; reloaded every 6 hours as a safety net.
let remCache = null, remAt = 0, remVer = 0;
async function reminderDocs() {
  if (remCache && Date.now() - remAt < 6 * 3600e3) return remCache;
  const ver = remVer;
  const docs = await all({ "items.0": { $exists: true } });
  if (ver === remVer) { remCache = docs; remAt = Date.now(); }
  return docs;
}
function forget() { remCache = null; remVer++; }
async function upsert(endpoint, fields) {
  const r = await upsertRaw(endpoint, fields);
  if (Object.keys(fields).join() === "last") { // sent-marker only: update the copy in place
    const d = remCache && remCache.find((x) => x.endpoint === endpoint);
    if (d) d.last = fields.last;
  } else forget();
  return r;
}
async function remove(endpoint) {
  const r = await removeRaw(endpoint);
  forget();
  return r;
}
// Mistake reports and suggestions
const memReports = [];
let reportsReady = null;
function reportsTable() {
  return (reportsReady = reportsReady || pq("CREATE TABLE IF NOT EXISTS reports (id SERIAL PRIMARY KEY, page TEXT, body TEXT, at TIMESTAMPTZ DEFAULT NOW())").catch((e) => { reportsReady = null; throw e; }));
}
async function addReport(page, body) {
  if (env("DATABASE_URL")) { await reportsTable(); return pq("INSERT INTO reports (page, body) VALUES ($1, $2)", [page, body]); }
  memReports.push({ page, body, at: new Date() }); if (memReports.length > 100) memReports.shift();
}
async function listReports() {
  if (!env("DATABASE_URL")) return memReports.slice(-50).reverse();
  await reportsTable();
  return (await pq("SELECT page, body, at FROM reports ORDER BY id DESC LIMIT 50")).rows;
}
async function all(filter) {
  filter = filter || {};
  if (env("DATABASE_URL")) {
    const where = filter.updates ? "WHERE updates" : filter["items.0"] ? "WHERE jsonb_array_length(items) > 0" : "";
    return (await pq("SELECT endpoint, sub, updates, items, tz, last FROM push_subs " + where)).rows;
  }
  const c = await db(); if (c) return c.find(filter).toArray();
  return [...mem.values()].filter((d) => (!filter.updates || d.updates) && (!filter["items.0"] || (d.items || []).length));
}

const lastErrors = [];
// Audit trail: every subscriber add/remove with the reason (shown in /api/push/debug and the Render log)
const events = [];
function logEvent(type, endpoint, reason) {
  let host = ""; try { host = new URL(endpoint).host; } catch (x) {}
  events.push({ at: new Date().toISOString(), type, host, reason: reason || "" });
  if (events.length > 30) events.shift();
  console.log("Push:", type, host, reason || "");
}
async function one(endpoint) {
  if (env("DATABASE_URL")) { const r = await pq("SELECT endpoint, sub, updates, items, tz, last FROM push_subs WHERE endpoint = $1", [endpoint]); return r.rows[0] || null; }
  const c = await db(); if (c) return c.findOne({ endpoint });
  return mem.get(endpoint) || null;
}
// Returns true (delivered), "gone" (subscription expired and was removed) or false (failed, retry later)
async function send(doc, payload) {
  try {
    await webpush.sendNotification(doc.sub, JSON.stringify(payload), { TTL: 3600, urgency: "high", timeout: 15000 });
    return true;
  } catch (e) {
    const code = e && e.statusCode;
    let host = ""; try { host = new URL(doc.endpoint).host; } catch (x) {}
    lastErrors.push({ at: new Date().toISOString(), code: code || null, host, msg: String((e && (e.body || e.message)) || e).slice(0, 160) });
    if (lastErrors.length > 15) lastErrors.shift();
    console.warn("Push send failed:", code || "", host, String((e && (e.body || e.message)) || e).slice(0, 160));
    if (code === 404 || code === 410) { await remove(doc.endpoint).catch(() => {}); logEvent("removed", doc.endpoint, "push service said expired (" + code + ")"); return "gone"; }
    // Malformed (junk) subscription stored earlier: it can never work, so drop it
    if (!code && /subscription (p256dh|auth|endpoint)|must be a valid|should be \d+ bytes/i.test(String((e && e.message) || ""))) {
      await remove(doc.endpoint).catch(() => {}); logEvent("removed", doc.endpoint, "malformed subscription"); return "gone";
    }
    return false;
  }
}
const same = (a, b) => typeof a === "string" && typeof b === "string" && a.length === b.length &&
  crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

// Shared per-IP sliding-window limiter: stops one visitor from flooding a public write endpoint
// with junk rows (fake subscriptions, reminders, reports), or from brute-forcing ADMIN_PASSWORD.
const hitWindows = new Map();
function tooMany(bucket, ip, limit, windowMs) {
  const k = bucket + ":" + ip, now = Date.now();
  const recent = (hitWindows.get(k) || []).filter((t) => now - t < windowMs);
  recent.push(now);
  hitWindows.set(k, recent);
  if (hitWindows.size > 5000) hitWindows.clear(); // safety valve against unbounded growth
  return recent.length > limit;
}
// Extra-slow lockout just for wrong-password tries, kept separate from normal traffic so a few
// mistyped passwords don't lock you out, but a password-guessing script quickly does. peek()
// only looks (a correct password must not count against the limit); recordWrong() counts a miss.
const BADPW_LIMIT = 8, BADPW_WINDOW = 10 * 60_000;
function peekTooManyWrongPasswords(ip) {
  const k = "badpw:" + ip, now = Date.now();
  return ((hitWindows.get(k) || []).filter((t) => now - t < BADPW_WINDOW)).length > BADPW_LIMIT;
}
function recordWrongPassword(ip) { tooMany("badpw", ip, BADPW_LIMIT, BADPW_WINDOW); }
// Accept http:// for local dev endpoints; production push services always use https
const b64len = (s) => { try { return Buffer.from(String(s).replace(/-/g, "+").replace(/_/g, "/"), "base64").length; } catch (e) { return 0; } };
const validSub = (s) => s && typeof s.endpoint === "string" && /^https?:\/\//.test(s.endpoint) && s.keys &&
  b64len(s.keys.p256dh) === 65 && b64len(s.keys.auth) === 16;
const clean = (s, n) => String(s || "").replace(/[\u0000-\u001f]/g, "").slice(0, n);

// FIX: the old code only fired when the clock minute matched EXACTLY. On a sleeping host (Render free tier)
// or with a slightly late cron/setInterval the matching minute is easily missed and the reminder never fires.
// Now any reminder that became due within the last GRACE minutes and wasn't sent yet is sent.
const GRACE = 10;
let ticking = false;
const lastTick = { at: null, sent: 0, error: null };
async function tick() {
  if (!enabled || ticking) return 0;   // lock: cron + setInterval must not run at the same time (double sends)
  ticking = true;
  try {
    const now = Date.now(); let sent = 0;
    for (const d of await reminderDocs()) {
      if (!Array.isArray(d.items) || !d.items.length) continue;
      const local = new Date(now - (d.tz || 0) * 60000); // tz = browser getTimezoneOffset()
      const nowMin = local.getUTCHours() * 60 + local.getUTCMinutes();
      let last = Array.isArray(d.last) ? d.last : [];
      for (const it of d.items) {
        const m = /^(\d\d):(\d\d)$/.exec(it.t || "");
        if (!m) continue;
        const diff = (nowMin - (+m[1] * 60 + +m[2]) + 1440) % 1440;   // minutes since it was due
        if (diff > GRACE) continue;
        const day = new Date(local.getTime() - diff * 60000).toISOString().slice(0, 10);
        const key = day + " " + it.t + " " + it.n;
        if (it.d && it.d !== day) continue; // one-off "remind me again"
        if (last.includes(key)) continue;
        const r = await send(d, { title: "⏰ Medicine reminder", body: "Time for " + it.n, url: "/tools.html?due=" + encodeURIComponent(it.n) + "&t=" + encodeURIComponent(it.o || it.t) + "#rem", due: it.n, t: it.o || it.t, tag: "rem-" + it.t + "-" + String(it.n).slice(0, 24) });
        if (r === "gone") break;
        if (r === true) {
          sent++;
          last = [...last.slice(-39), key];
          await upsert(d.endpoint, { last });
        }
      }
    }
    lastTick.at = new Date().toISOString(); lastTick.sent = sent; lastTick.error = null;
    return sent;
  } catch (e) {
    lastTick.at = new Date().toISOString(); lastTick.error = e.message;
    throw e;
  } finally { ticking = false; }
}

module.exports = function (app) {
  // Public config — includes a human reason when disabled so the UI can explain
  app.get("/api/push/config", (req, res) => res.json({
    enabled,
    key: enabled ? PUB : null,
    reason: enabled ? null : disableReason,
    storage: storageName()
  }));

  app.post("/api/push/subscribe", async (req, res) => {
    if (tooMany("subscribe", req.ip, 20, 60_000)) return res.status(429).json({ error: "Too many requests, please slow down" });
    const s = req.body && req.body.sub;
    if (!enabled) return res.status(503).json({ error: disableReason || "Push is not configured on the server" });
    if (!validSub(s)) return res.status(400).json({ error: "Invalid subscription" });
    try {
      const existed = await one(s.endpoint).catch(() => null);
      await upsert(s.endpoint, { sub: s, updates: true });
      if (!existed) logEvent("added", s.endpoint, "device turned on notifications");
      res.json({ ok: true });
    } catch (e) {
      console.error("Push subscribe save failed:", e.message);
      res.status(500).json({ error: "Could not save subscription — check DATABASE_URL (" + e.message + ")" });
    }
  });
  app.post("/api/push/unsubscribe", async (req, res) => {
    if (tooMany("unsubscribe", req.ip, 20, 60_000)) return res.status(429).json({ error: "Too many requests, please slow down" });
    try {
      const ep = String((req.body || {}).endpoint || "");
      await remove(ep); logEvent("removed", ep, "user tapped Turn off");
      res.json({ ok: true });
    } catch (e) { res.status(500).json({ error: "Could not remove" }); }
  });
  app.post("/api/push/reminders", async (req, res) => {
    if (tooMany("reminders", req.ip, 20, 60_000)) return res.status(429).json({ error: "Too many requests, please slow down" });
    const b = req.body || {};
    if (!enabled || !validSub(b.sub)) return res.status(400).json({ error: "Enable notifications first" });
    const items = (Array.isArray(b.items) ? b.items : []).slice(0, 30)
      .filter((x) => x && /^\d\d:\d\d$/.test(x.t)).map((x) => ({ n: clean(x.n, 80), t: x.t, d: x.d ? clean(x.d, 10) : undefined, o: x.o ? clean(x.o, 5) : undefined }));
    const tz = Math.max(-840, Math.min(840, parseInt(b.tz, 10) || 0));
    try { await upsert(b.sub.endpoint, { sub: b.sub, items, tz }); res.json({ ok: true, count: items.length }); }
    catch (e) { res.status(500).json({ error: "Could not save" }); }
  });
  // Does the server know this device? (used by the on-page "Check notifications" panel)
  app.post("/api/push/check", async (req, res) => {
    try {
      const ep = String((req.body || {}).endpoint || "");
      const d = ep ? await one(ep) : null;
      res.json({ known: !!d, reminders: d ? (d.items || []).length : 0, enabled, storage: storageName(), reason: disableReason });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });
  // Send a real test push to ONE device and report the push service's real answer.
  const testHits = new Map();
  app.post("/api/push/test", async (req, res) => {
    if (!enabled) return res.status(503).json({ ok: false, message: disableReason || "Push is not configured on the server" });
    const ep = String((req.body || {}).endpoint || "");
    if (!ep) return res.status(400).json({ ok: false, message: "No device given" });
    const now = Date.now();
    if (now - (testHits.get(ep) || 0) < 8000) return res.status(429).json({ ok: false, message: "Wait a few seconds between tests" });
    testHits.set(ep, now); if (testHits.size > 500) testHits.clear();
    try {
      const d = await one(ep);
      if (!d) return res.json({ ok: false, message: "The server does not have this device registered. Tap Turn on notifications first." });
      try {
        await webpush.sendNotification(d.sub, JSON.stringify({ title: "✅ Med Sense test", body: "Push notifications work on this device.", url: "/tools.html#notify", tag: "test-" + now }), { TTL: 120, urgency: "high", timeout: 15000 });
        return res.json({ ok: true, message: "Sent. A notification should appear on this device within a few seconds." });
      } catch (e) {
        const code = e && e.statusCode;
        lastErrors.push({ at: new Date().toISOString(), code: code || null, host: (() => { try { return new URL(ep).host; } catch (x) { return ""; } })(), msg: String((e && (e.body || e.message)) || e).slice(0, 160) });
        if (lastErrors.length > 15) lastErrors.shift();
        let message = "Push service answered " + (code || "an error") + ": " + String((e && (e.body || e.message)) || e).slice(0, 160);
        if (code === 403 || code === 401) message = "The push service rejected the server's signature (" + code + "). This device was subscribed with different keys than the server now uses. Tap Turn off, then Turn on.";
        if (code === 404 || code === 410) { await remove(ep).catch(() => {}); logEvent("removed", ep, "test push said expired (" + code + ")"); message = "This device's subscription expired and was removed. Tap Turn on notifications again."; }
        return res.json({ ok: false, code: code || null, message });
      }
    } catch (e) { return res.status(500).json({ ok: false, message: "Server error: " + e.message }); }
  });
  let lastBroadcast = 0;
  let reportHour = 0, reportCount = 0;
  app.post("/api/report", async (req, res) => {
    if (tooMany("report", req.ip, 10, 60_000)) return res.status(429).json({ error: "Too many reports, try later" });
    const hour = Math.floor(Date.now() / 3600e3);
    if (hour !== reportHour) { reportHour = hour; reportCount = 0; }
    if (++reportCount > 60) return res.status(429).json({ error: "Too many reports, try later" });
    const page = String((req.body || {}).page || "").slice(0, 200), text = String((req.body || {}).text || "").trim().slice(0, 1000);
    if (!text) return res.status(400).json({ error: "Empty report" });
    try { await addReport(page, text); res.json({ ok: true }); } catch (e) { console.warn("Report failed:", e.message); res.status(500).json({ error: "Could not save" }); }
  });
  app.post("/api/reports", async (req, res) => {
    const pw = env("ADMIN_PASSWORD");
    if (peekTooManyWrongPasswords(req.ip)) return res.status(429).json({ error: "Too many wrong attempts. Try again in a few minutes." });
    if (!pw || !same(String((req.body || {}).password || ""), pw)) { recordWrongPassword(req.ip); return res.status(401).json({ error: "Wrong password" }); }
    try { res.json({ reports: await listReports() }); } catch (e) { res.status(500).json({ error: "Could not load" }); }
  });
  app.post("/api/push/broadcast", async (req, res) => {
    const b = req.body || {};
    if (peekTooManyWrongPasswords(req.ip)) return res.status(429).json({ error: "Too many wrong attempts. Try again in a few minutes." });
    if (!env("ADMIN_PASSWORD") || !same(String(b.password || ""), env("ADMIN_PASSWORD"))) { recordWrongPassword(req.ip); return res.status(401).json({ error: "Wrong password" }); }
    if (!enabled) return res.status(503).json({ error: disableReason || "Push is not configured" });
    if (Date.now() - lastBroadcast < 30000) return res.status(429).json({ error: "Wait 30 seconds between broadcasts" });
    const title = clean(b.title, 60), body = clean(b.body, 200);
    if (!title || !body) return res.status(400).json({ error: "Title and message are required" });
    lastBroadcast = Date.now();
    const subs = await all({ updates: true }); let ok = 0;
    for (let i = 0; i < subs.length; i += 25) {
      const res2 = await Promise.all(subs.slice(i, i + 25).map((d) => send(d, { title, body, url: "/#changelog", tag: "update-" + Date.now() })));
      ok += res2.filter((r) => r === true).length;
    }
    res.json({ ok: true, sent: ok, total: subs.length });
  });
  app.get("/api/push/tick", async (req, res) => {
    if (!env("CRON_SECRET") || !same(String(req.query.key || ""), env("CRON_SECRET"))) return res.status(401).json({ error: "Unauthorized" });
    try { res.json({ ok: true, sent: await tick() }); } catch (e) { res.status(500).json({ error: "Tick failed" }); }
  });
  // Diagnostics: /api/push/debug?key=CRON_SECRET  (shows storage, subscriber count, recent send errors)
  app.get("/api/push/debug", async (req, res) => {
    if (!env("CRON_SECRET") || !same(String(req.query.key || ""), env("CRON_SECRET"))) return res.status(401).json({ error: "Unauthorized" });
    try {
      const subs = await all();
      res.json({
        enabled, reason: disableReason, storage: storageName(),
        subscribers: subs.length,
        withReminders: subs.filter((d) => (d.items || []).length).length,
        lastTick, recentSendErrors: lastErrors, events
      });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });
  // While the server is awake it also checks every minute on its own.
  if (enabled) {
    setInterval(() => tick().catch((e) => console.warn("Push tick failed:", e.message)), 60000);
    setTimeout(() => tick().catch(() => {}), 5000);
  }
  console.log("Push: storage =", storageName());
  Promise.resolve().then(pg).then(db).catch((e) => console.warn("Database connection failed:", e.message));
};
