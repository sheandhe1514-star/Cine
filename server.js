/* Cinema Bete — የክፍያ ሰርቨር (Node.js 18+).
   ሚስጥራዊ ቁልፎች (Chapa secret, Supabase service key) እዚህ ብቻ — በ .env ውስጥ — ይኖራሉ። */
const express = require("express");
const cors = require("cors");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const env = (k, d = "") => process.env[k] || d;
const SUPABASE_URL = env("SUPABASE_URL").replace(/\/$/, "");
const SERVICE_KEY = env("SUPABASE_SERVICE_KEY");
const CHAPA_KEY = env("CHAPA_SECRET_KEY");
const CHAPA_BASE = env("CHAPA_BASE", "https://api.chapa.co/v1").replace(/\/$/, "");
const WEBHOOK_SECRET = env("CHAPA_WEBHOOK_SECRET");
const PUBLIC_URL = env("PUBLIC_URL").replace(/\/$/, "");
const FALLBACK_DOMAIN = env("FALLBACK_EMAIL_DOMAIN", "users.cinemabete.app");
const ORIGINS = env("ALLOWED_ORIGINS").split(",").map((s) => s.trim()).filter(Boolean);
const PLANS = JSON.parse(fs.readFileSync(path.join(__dirname, "plans.json"), "utf8"));
const plan = (id) => PLANS.find((p) => p.id === id);

/* ---------- Supabase (service role) ---------- */
async function sb(pathq, { method = "GET", body, headers = {} } = {}) {
  const r = await fetch(SUPABASE_URL + pathq, {
    method,
    headers: { apikey: SERVICE_KEY, Authorization: "Bearer " + SERVICE_KEY, "Content-Type": "application/json", ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const t = await r.text();
  let j = null;
  try { j = t ? JSON.parse(t) : null; } catch (_) {}
  if (!r.ok) { const e = new Error((j && (j.message || j.msg)) || "supabase " + r.status); e.status = r.status; throw e; }
  return j;
}
async function userFromToken(req) {
  const h = req.headers.authorization || "";
  if (!h.startsWith("Bearer ")) return null;
  const r = await fetch(SUPABASE_URL + "/auth/v1/user", { headers: { apikey: SERVICE_KEY, Authorization: h } });
  if (!r.ok) return null;
  const u = await r.json();
  return u && u.id ? u : null;
}

/* ---------- Chapa ---------- */
async function chapa(pathq, opts = {}) {
  const r = await fetch(CHAPA_BASE + pathq, {
    method: opts.method || "GET",
    headers: { Authorization: "Bearer " + CHAPA_KEY, "Content-Type": "application/json" },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, body: j };
}

/* ---------- ክፍያ ማረጋገጥ (ሁል ጊዜ ከChapa በቀጥታ — ከደንበኛው የመጣ ነገር አይታመንም) ---------- */
async function verifyTx(txRef, onlyUserId) {
  const rows = await sb(`/rest/v1/subscriptions?tx_ref=eq.${encodeURIComponent(txRef)}&select=*`);
  const row = rows && rows[0];
  if (!row) return { code: 404, body: { error: "not_found" } };
  if (onlyUserId && row.user_id !== onlyUserId) return { code: 403, body: { error: "forbidden" } };
  if (row.status === "active") return { code: 200, body: { status: "active", expires_at: row.expires_at } };
  if (row.status === "failed") return { code: 200, body: { status: "failed" } };

  const p = plan(row.plan);
  if (!p) return { code: 500, body: { error: "bad_plan" } };
  const v = await chapa("/transaction/verify/" + encodeURIComponent(txRef));
  const d = v.body && v.body.data;
  if (v.ok && v.body.status === "success" && d && d.status === "success") {
    if (Number(d.amount) + 1e-9 < Number(row.amount) || String(d.currency).toUpperCase() !== String(row.currency).toUpperCase()) {
      await sb(`/rest/v1/subscriptions?tx_ref=eq.${encodeURIComponent(txRef)}&status=eq.pending`, { method: "PATCH", body: { status: "failed" } });
      return { code: 200, body: { status: "failed", reason: "amount_mismatch" } };
    }
    // አባልነቱ ካለ ከማብቂያው ቀጥሎ ይጨምራል
    const cur = await sb(`/rest/v1/subscriptions?user_id=eq.${row.user_id}&status=eq.active&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&order=expires_at.desc&limit=1&select=expires_at`);
    const start = cur && cur[0] ? new Date(Math.max(Date.now(), new Date(cur[0].expires_at).getTime())) : new Date();
    const exp = new Date(start.getTime() + p.days * 86400000);
    // `status=eq.pending` — ተመሳሳይ ክፍያ ሁለት ጊዜ እንዳይቆጠር (idempotent)
    const upd = await sb(`/rest/v1/subscriptions?tx_ref=eq.${encodeURIComponent(txRef)}&status=eq.pending`, {
      method: "PATCH", headers: { Prefer: "return=representation" },
      body: { status: "active", starts_at: start.toISOString(), expires_at: exp.toISOString() },
    });
    if (!upd || !upd.length) {
      const again = await sb(`/rest/v1/subscriptions?tx_ref=eq.${encodeURIComponent(txRef)}&select=status,expires_at`);
      return { code: 200, body: { status: (again[0] && again[0].status) || "pending", expires_at: again[0] && again[0].expires_at } };
    }
    return { code: 200, body: { status: "active", expires_at: exp.toISOString() } };
  }
  if (d && /fail|cancel/i.test(String(d.status))) {
    await sb(`/rest/v1/subscriptions?tx_ref=eq.${encodeURIComponent(txRef)}&status=eq.pending`, { method: "PATCH", body: { status: "failed" } });
    return { code: 200, body: { status: "failed" } };
  }
  return { code: 200, body: { status: "pending" } };
}

/* ---------- ቀላል ገደብ (rate limit) ---------- */
const hits = new Map();
function limit(max, windowMs) {
  return (req, res, next) => {
    const k = req.ip + req.path, now = Date.now();
    const a = (hits.get(k) || []).filter((t) => now - t < windowMs);
    if (a.length >= max) return res.status(429).json({ error: "too_many_requests" });
    a.push(now); hits.set(k, a); next();
  };
}
setInterval(() => { const now = Date.now(); for (const [k, a] of hits) { const f = a.filter((t) => now - t < 600000); f.length ? hits.set(k, f) : hits.delete(k); } }, 600000).unref();

/* ---------- App ---------- */
const app = express();
app.set("trust proxy", 1);
app.use(cors({
  origin: (o, cb) => cb(null, !o || ORIGINS.includes(o)),
  allowedHeaders: ["Authorization", "Content-Type"], methods: ["GET", "POST", "OPTIONS"],
}));
app.use(express.json({ limit: "20kb", verify: (req, _res, buf) => { req.raw = buf; } }));

app.get("/health", (_q, r) => r.json({ ok: true }));
app.get("/api/plans", (_q, r) => r.json(PLANS.map(({ id, name, price, currency, days }) => ({ id, name, price, currency, days }))));

app.post("/api/pay/init", limit(20, 600000), async (req, res) => {
  try {
    const user = await userFromToken(req);
    if (!user) return res.status(401).json({ error: "unauthorized" });
    const p = plan(req.body && req.body.plan);
    if (!p) return res.status(400).json({ error: "bad_plan" });
    const txRef = "cb-" + crypto.randomUUID();
    const meta = user.user_metadata || {};
    const email = user.email || `${String(user.id).replace(/-/g, "").slice(0, 16)}@${FALLBACK_DOMAIN}`;
    const name = String(meta.name || "Cinema Bete").trim().split(/\s+/);
    const ret = String((req.body && req.body.return_url) || "");
    const returnUrl = ORIGINS.some((o) => ret.startsWith(o)) ? ret : (ORIGINS[0] || PUBLIC_URL);
    await sb("/rest/v1/subscriptions", { method: "POST", body: { user_id: user.id, plan: p.id, status: "pending", amount: p.price, currency: p.currency, tx_ref: txRef } });
    const c = await chapa("/transaction/initialize", { method: "POST", body: {
      amount: String(p.price), currency: p.currency, email, first_name: name[0].slice(0, 40), last_name: (name.slice(1).join(" ") || "-").slice(0, 40),
      tx_ref: txRef, callback_url: PUBLIC_URL + "/api/chapa/webhook", return_url: returnUrl,
      customization: { title: "Cinema Bete", description: "Subscription " + p.id },
    } });
    const url = c.body && c.body.data && c.body.data.checkout_url;
    if (!c.ok || !url) {
      await sb(`/rest/v1/subscriptions?tx_ref=eq.${txRef}`, { method: "PATCH", body: { status: "failed" } }).catch(() => {});
      return res.status(502).json({ error: "payment_provider_error" });
    }
    res.json({ checkout_url: url, tx_ref: txRef });
  } catch (e) { console.error("init", e.message); res.status(500).json({ error: "server_error" }); }
});

app.post("/api/pay/verify", limit(60, 600000), async (req, res) => {
  try {
    const user = await userFromToken(req);
    if (!user) return res.status(401).json({ error: "unauthorized" });
    const tx = String((req.body && req.body.tx_ref) || "");
    if (!/^cb-[0-9a-f-]{36}$/.test(tx)) return res.status(400).json({ error: "bad_tx_ref" });
    const r = await verifyTx(tx, user.id);
    res.status(r.code).json(r.body);
  } catch (e) { console.error("verify", e.message); res.status(500).json({ error: "server_error" }); }
});

/* Chapa webhook — ፊርማ (ካለ) ይፈተሻል፤ ነገር ግን ሁሌም ክፍያው ከChapa በቀጥታ ይረጋገጣል፣ ስለዚህ የተጭበረበረ webhook ምንም አያነቃም። */
app.post("/api/chapa/webhook", limit(120, 600000), async (req, res) => {
  try {
    if (WEBHOOK_SECRET) {
      const sig = String(req.headers["x-chapa-signature"] || req.headers["chapa-signature"] || "");
      const want = crypto.createHmac("sha256", WEBHOOK_SECRET).update(req.raw || Buffer.alloc(0)).digest("hex");
      const a = Buffer.from(sig), b = Buffer.from(want);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.status(401).json({ error: "bad_signature" });
    }
    const tx = String((req.body && (req.body.tx_ref || req.body.trx_ref)) || "");
    if (/^cb-[0-9a-f-]{36}$/.test(tx)) await verifyTx(tx);
    res.json({ ok: true });
  } catch (e) { console.error("webhook", e.message); res.status(500).json({ error: "server_error" }); }
});

module.exports = app;
if (require.main === module) {
  for (const k of ["SUPABASE_URL", "SUPABASE_SERVICE_KEY", "CHAPA_SECRET_KEY", "PUBLIC_URL"]) if (!env(k)) { console.error("ጎድሎ: " + k + " (.env ይሙሉ)"); process.exit(1); }
  app.listen(env("PORT", "8080"), () => console.log("Cinema Bete API on :" + env("PORT", "8080")));
}
