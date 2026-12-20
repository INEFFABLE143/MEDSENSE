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
// otherwise memory (lost on restart).
let col = null, pool = null; const mem = new Map();
const COLS = ["sub", "updates", "items", "tz", "last"];
async function pg() {
  if (pool || !env("DATABASE_URL")) return pool;
  const { Pool } = require("pg");
  // Neon requires SSL; rejectUnauthorized:false avoids intermittent CA issues on Render
  const p = new Pool({
    connectionString: env("DATABASE_URL"),
    ssl: process.env.PGSSLMODE === "disable" ? false : { rejectUnauthorized: false },
    max: 3,
    idleTimeoutMillis: 20000,
    connectionTimeoutMillis: 10000
  });
  await p.query(`CREATE TABLE IF NOT EXISTS push_subs (
    endpoint TEXT PRIMARY KEY, sub JSONB, updates BOOLEAN DEFAULT FALSE, items JSONB DEFAULT '[]',
    tz INTEGER DEFAULT 0, last JSONB DEFAULT '[]', created TIMESTAMPTZ DEFAULT NOW())`);
  console.log("Push: connected to Postgres (Neon)");
  return (pool = p);
}
async function db() {
  if (col || !env("MONGODB_URI") || env("DATABASE_URL")) return col;
  const { MongoClient } = require("mongodb");
  const client = new MongoClient(env("MONGODB_URI"));
  await client.connect();
  col = client.db("medsense").collection("push");
  await col.createIndex({ endpoint: 1 }, { unique: true });
  console.log("Push: connected to MongoDB");
  return col;
}
async function upsert(endpoint, fields) {
  const p = await pg();
  if (p) {
    const keys = Object.keys(fields).filter((k) => COLS.includes(k));
    const vals = keys.map((k) => (k === "updates" || k === "tz") ? fields[k] : JSON.stringify(fields[k]));
    return p.query(
      `INSERT INTO push_subs (endpoint, ${keys.join(", ")}) VALUES ($1, ${keys.map((_, i) => "$" + (i + 2)).join(", ")})
       ON CONFLICT (endpoint) DO UPDATE SET ${keys.map((k) => k + " = EXCLUDED." + k).join(", ")}`, [endpoint, ...vals]);
  }
  const c = await db();
  if (c) return c.updateOne({ endpoint }, { $set: fields, $setOnInsert: { created: new Date() } }, { upsert: true });
  mem.set(endpoint, Object.assign(mem.get(endpoint) || { endpoint }, fields));
}
async function remove(endpoint) {
  const p = await pg(); if (p) return p.query("DELETE FROM push_subs WHERE endpoint = $1", [endpoint]);
  const c = await db(); if (c) return c.deleteOne({ endpoint }); mem.delete(endpoint);
}
async function all(filter) {
  filter = filter || {};
  const p = await pg();
  if (p) {
    const where = filter.updates ? "WHERE updates" : filter["items.0"] ? "WHERE jsonb_array_length(items) > 0" : "";
    return (await p.query("SELECT endpoint, sub, updates, items, tz, last FROM push_subs " + where)).rows;
  }
  const c = await db(); if (c) return c.find(filter).toArray();
  return [...mem.values()].filter((d) => (!filter.updates || d.updates) && (!filter["items.0"] || (d.items || []).length));
}

async function send(doc, payload) {
  try { await webpush.sendNotification(doc.sub, JSON.stringify(payload), { TTL: 3600 }); return true; }
  catch (e) { if (e.statusCode === 404 || e.statusCode === 410) await remove(doc.endpoint); return false; }
}
const same = (a, b) => typeof a === "string" && typeof b === "string" && a.length === b.length &&
  crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
// Accept http:// for local dev endpoints; production push services always use https
const validSub = (s) => s && typeof s.endpoint === "string" && /^https?:\/\//.test(s.endpoint) && s.keys && s.keys.p256dh && s.keys.auth;
const clean = (s, n) => String(s || "").replace(/[\u0000-\u001f]/g, "").slice(0, n);

async function tick() {
  if (!enabled) return 0;
  const now = Date.now(); let sent = 0;
  for (const d of await all({ "items.0": { $exists: true } })) {
    if (!d.items || !d.items.length) continue;
    const local = new Date(now - (d.tz || 0) * 60000); // tz = browser getTimezoneOffset()
    const hm = local.toISOString().slice(11, 16), day = local.toISOString().slice(0, 10);
    for (const it of d.items) {
      const key = day + " " + it.t + " " + it.n;
      if (it.t !== hm || (d.last || []).includes(key)) continue;
      if (await send(d, { title: "⏰ Medicine reminder", body: "Time for " + it.n, url: "/tools.html#rem", tag: "rem-" + it.t })) sent++;
      await upsert(d.endpoint, { last: [...(d.last || []).slice(-20), key] });
      d.last = [...(d.last || []), key];
    }
  }
  return sent;
}

module.exports = function (app) {
  // Public config — includes a human reason when disabled so the UI can explain
  app.get("/api/push/config", (req, res) => res.json({
    enabled,
    key: enabled ? PUB : null,
    reason: enabled ? null : disableReason
  }));

  app.post("/api/push/subscribe", async (req, res) => {
    const s = req.body && req.body.sub;
    if (!enabled) return res.status(503).json({ error: disableReason || "Push is not configured on the server" });
    if (!validSub(s)) return res.status(400).json({ error: "Invalid subscription" });
    try {
      await upsert(s.endpoint, { sub: s, updates: true });
      res.json({ ok: true });
    } catch (e) {
      console.error("Push subscribe save failed:", e.message);
      res.status(500).json({ error: "Could not save subscription — check DATABASE_URL (" + e.message + ")" });
    }
  });
  app.post("/api/push/unsubscribe", async (req, res) => {
    try { await remove(String((req.body || {}).endpoint || "")); res.json({ ok: true }); } catch (e) { res.status(500).json({ error: "Could not remove" }); }
  });
  app.post("/api/push/reminders", async (req, res) => {
    const b = req.body || {};
    if (!enabled || !validSub(b.sub)) return res.status(400).json({ error: "Enable notifications first" });
    const items = (Array.isArray(b.items) ? b.items : []).slice(0, 30)
      .filter((x) => x && /^\d\d:\d\d$/.test(x.t)).map((x) => ({ n: clean(x.n, 80), t: x.t }));
    const tz = Math.max(-840, Math.min(840, parseInt(b.tz, 10) || 0));
    try { await upsert(b.sub.endpoint, { sub: b.sub, items, tz }); res.json({ ok: true, count: items.length }); }
    catch (e) { res.status(500).json({ error: "Could not save" }); }
  });
  let lastBroadcast = 0;
  app.post("/api/push/broadcast", async (req, res) => {
    const b = req.body || {};
    if (!env("ADMIN_PASSWORD") || !same(String(b.password || ""), env("ADMIN_PASSWORD"))) return res.status(401).json({ error: "Wrong password" });
    if (!enabled) return res.status(503).json({ error: disableReason || "Push is not configured" });
    if (Date.now() - lastBroadcast < 30000) return res.status(429).json({ error: "Wait 30 seconds between broadcasts" });
    const title = clean(b.title, 60), body = clean(b.body, 200);
    if (!title || !body) return res.status(400).json({ error: "Title and message are required" });
    lastBroadcast = Date.now();
    const subs = await all({ updates: true }); let ok = 0;
    for (const d of subs) if (await send(d, { title, body, url: "/#changelog", tag: "update" })) ok++;
    res.json({ ok: true, sent: ok, total: subs.length });
  });
  app.get("/api/push/tick", async (req, res) => {
    if (!env("CRON_SECRET") || !same(String(req.query.key || ""), env("CRON_SECRET"))) return res.status(401).json({ error: "Unauthorized" });
    try { res.json({ ok: true, sent: await tick() }); } catch (e) { res.status(500).json({ error: "Tick failed" }); }
  });
  // While the server is awake it also checks every minute on its own.
  if (enabled) setInterval(() => tick().catch(() => {}), 60000);
  pg().then(db).catch((e) => console.warn("Database connection failed:", e.message));
};
