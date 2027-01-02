/* FeedGuard API: one Netlify Function serving everything under /api/*. Built from FeedGuard's server.
   Who talks to it: the farmer and dairy apps (emailed 6-digit code, `Authorization: Bearer <session>`), the probes
   (`X-Device-Id` + `Authorization: Bearer <device token>`) and the admin portal (separate 12-hour sessions).
   Storage: Netlify Blobs, store "feedguard", strong consistency.
   Environment (set in Netlify, never in code): BREVO_API_KEY, BREVO_SENDER_EMAIL,
   FEEDGUARD_SUPPORT_EMAIL (support inbox and admin portal owner), FEEDGUARD_ADMIN_EMAILS (optional: more admins, with commas), EXPO_ACCESS_TOKEN (optional).
   None of these values is ever returned to a caller. */
import { getStore } from "@netlify/blobs";
import { riskNew, riskStep, baselineAt, RISK_DEFAULT, F } from "./risk.mjs";
import { LANGS, words } from "./strings.mjs";
import { makePdf } from "./pdf.mjs";

const VERSION = "1.1.0", SITE = "https://feedguard-khetlabs.netlify.app";
const CODE_TTL = 10 * 60 * 1000;           // sign-in codes last 10 minutes
const SESSION_TTL = 60 * 24 * 3600 * 1000; // app sessions last 60 days
const ADMIN_TTL = 12 * 3600 * 1000;        // admin sessions last 12 hours
const PAIR_SLOTS_DEFAULT = 2;              // probes per kit
const MAX_ROWS = 2000;                     // rows accepted per Wi-Fi sync
/* Settings of a probe. Alarm limits are starting guesses (see docs/DECISIONS.md). */
const DEFAULT_CONFIG = { read_interval_s: 900, sync_interval_s: 14400, ...RISK_DEFAULT, buzz_repeat_h: 6, bat_low_pct: 15, led: true, buzzer: true };
const CONFIG_RANGE = { read_interval_s: [60, 3600], sync_interval_s: [900, 86400], learn_h: [1, 96], amber_rise_ppm: [50, 5000], red_rise_ppm: [100, 20000], amber_rate_pph: [5, 2000],
  amber_abs_ppm: [500, 20000], red_abs_ppm: [800, 40000], damp_rh: [40, 99], damp_temp_c: [0, 50], damp_h: [0, 48], red_sustain_h: [2, 240], clear_h: [0, 48], confirm: [1, 8], buzz_repeat_h: [1, 48], bat_low_pct: [5, 50] };

/* ---------------- tiny helpers ---------------- */

const env = k => (globalThis.Netlify ? Netlify.env.get(k) : process.env[k]) || "";
const db = () => getStore({ name: "feedguard", consistency: "strong" });
const json = (status, body, extra = {}) =>
  new Response(JSON.stringify(body), {
    status, headers: { "content-type": "application/json; charset=utf-8",
                       "cache-control": "no-store", ...extra } });
const now = () => Date.now();
const isEmail = e => /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 254;
const clean = (s, n = 200) => String(s ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function rand(bytes = 24) {
  const a = new Uint8Array(bytes); crypto.getRandomValues(a);
  return Array.from(a, b => b.toString(16).padStart(2, "0")).join("");
}
async function sha256(s) {
  const d = typeof s === "string" ? new TextEncoder().encode(s) : s;
  const h = await crypto.subtle.digest("SHA-256", d);
  return Array.from(new Uint8Array(h), b => b.toString(16).padStart(2, "0")).join("");
}
function cmpVer(a, b) {
  const pa = String(a || "0").split(".").map(n => parseInt(n) || 0);
  const pb = String(b || "0").split(".").map(n => parseInt(n) || 0);
  for (let i = 0; i < 3; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0); }
  return 0;
}
const get = (k) => db().get(k, { type: "json" });
const set = (k, v) => db().setJSON(k, v);
const del = (k) => db().delete(k);
async function list(prefix) {
  const { blobs } = await db().list({ prefix });
  return blobs.map(b => b.key);
}
async function pepper() {
  let p = await get("sys/pepper");
  if (!p) { p = { v: rand(32) }; await set("sys/pepper", p); }
  return p.v;
}
async function audit(who, action, detail = "") {
  const t = now();
  await set(`audit/${t}-${rand(3)}`, { t, who, action, detail: clean(detail, 300) });
}
const dayKey = t => new Date(t * 1000).toISOString().slice(0, 10).replace(/-/g, "");

/* ---------------- email (Brevo) ----------------

   The earlier version reported "code sent" even when Brevo refused the
   message, so a person waited for an email that was never going to come.
   Here a refusal is returned to the caller with Brevo's own reason, and the
   admin portal has a mail check that names the usual causes (sender not
   verified, account not activated for transactional email, or Brevo's
   "Authorised IPs" setting blocking Netlify's servers). */

class MailError extends Error { constructor(msg, code) { super(msg); this.code = code; } }

/* FeedGuard email layout v1.0 — the green and white FeedGuard look, the same colours as site/assets/fg-theme.css.
   White card on a lightly tinted page, a FeedGuard colour band on top, logo header, company footer.
   Inline styles only, tables for layout, so Gmail, Outlook and phone mail apps show it the same. */
const MAIL_BRAND = { name: "FeedGuard", accent: "#166534", site: "https://feedguard-khetlabs.netlify.app", tagline: "Early mould warning for stored cattle feed" };
const MAIL = { page: "#f4f9f5", card: "#ffffff", line: "#e2ece5", ink: "#122019", text: "#38473f", muted: "#56675d", soft: "#f6faf7" };
/** A call-to-action button for email bodies. kind "secondary" is an outline button. */
function mailButton(href, label, kind = "primary") {
  const p = kind === "primary";
  return `<a href="${esc(href)}" style="display:inline-block;background:${p ? MAIL_BRAND.accent : "#ffffff"};color:${p ? "#ffffff" : MAIL.ink};border:1px solid ${p ? MAIL_BRAND.accent : MAIL.line};padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;font-size:14px">${esc(label)}</a>`;
}
/** A quoted block (a customer's message, a note). */
const mailQuote = html => `<div style="white-space:pre-wrap;background:${MAIL.soft};border:1px solid ${MAIL.line};border-left:3px solid ${MAIL_BRAND.accent};padding:12px 14px;border-radius:6px;margin:12px 0;color:${MAIL.text}">${html}</div>`;

function mailShell(title, bodyHtml) {
  const B = MAIL_BRAND, F = "Inter,Segoe UI,Helvetica,Arial,sans-serif";
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><style>a{color:${B.accent}}</style></head>
<body style="margin:0;padding:0;background:${MAIL.page};font-family:${F};-webkit-text-size-adjust:100%">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${MAIL.page}"><tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;background:${MAIL.card};border:1px solid ${MAIL.line};border-radius:10px;border-top:4px solid ${B.accent}">
<tr><td style="padding:22px 28px 18px;border-bottom:1px solid ${MAIL.line}"><a href="${B.site}" style="text-decoration:none"><img src="${B.site}/assets/email-logo.png" width="150" alt="${B.name}" style="display:block;border:0;outline:none;width:150px;height:auto;max-width:150px;font-family:${F};font-size:18px;font-weight:700;color:${B.accent}"></a></td></tr>
<tr><td style="padding:26px 28px 28px;color:${MAIL.text};font-size:15px;line-height:1.6">
<h1 style="font-size:19px;line-height:1.3;font-weight:600;color:${MAIL.ink};margin:0 0 14px">${esc(title)}</h1>${bodyHtml}</td></tr>
</table>
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px"><tr><td style="padding:18px 28px;color:${MAIL.muted};font-size:12px;line-height:1.6">
<b style="color:${MAIL.text}">${B.name}</b> · ${B.tagline}<br>
KhetLabs · Anand Niketan Satellite, Ahmedabad, India · <a href="${B.site}" style="color:${MAIL.muted}">${B.site.replace("https://", "")}</a><br>
You received this because this address was used with ${B.name}.</td></tr></table>
</td></tr></table></body></html>`;
}

async function sendMail({ to, subject, html, text, replyTo }) {
  const key = env("BREVO_API_KEY"), from = env("BREVO_SENDER_EMAIL");
  if (!key || !from) throw new MailError("Email is not configured on the server (BREVO_API_KEY / BREVO_SENDER_EMAIL).", "NO_MAILER");
  const body = {
    sender: { name: "FeedGuard", email: from },
    to: (Array.isArray(to) ? to : [to]).map(e => ({ email: e })),
    subject, htmlContent: html, textContent: text || subject
  };
  if (replyTo) body.replyTo = { email: replyTo };
  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": key, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(body)
  });
  const out = await r.json().catch(() => ({}));
  if (!r.ok) {
    let why = out.message || ("HTTP " + r.status);
    if (/ip/i.test(why) && /unrecogni|author/i.test(why))
      why += " — in Brevo, open Security → Authorised IPs and turn the restriction off (Netlify's servers have no fixed IP).";
    if (/sender/i.test(why)) why += " — verify the sender address in Brevo → Senders.";
    throw new MailError(why, "BREVO_" + r.status);
  }
  await set(`mail/${now()}-${rand(3)}`, { t: now(), to: body.to.map(x => x.email), subject: subject.replace(/\b\d{6}\b/g, "······"), id: out.messageId || null });
  return out.messageId || true;
}

/* ---------------- sessions ---------------- */

function bearer(req) {
  const h = req.headers.get("authorization") || "";
  return h.startsWith("Bearer ") ? h.slice(7).trim() : "";
}
async function sessionFor(req, kind = "user") {
  const tok = bearer(req);
  if (!tok || tok.length < 20) return null;
  const s = await get("sess/" + await sha256(tok));
  if (!s || s.kind !== kind || s.expires < now()) return null;
  const acct = await get("acct/" + s.email);
  if (!acct || acct.revoked) return null;
  return { ...s, acct, tokHash: await sha256(tok) };
}
/* Admins named in Netlify itself: changed there, not in the portal. */
const fixedAdmins = () => env("FEEDGUARD_ADMIN_EMAILS").toLowerCase().split(/[,;\s]+/).filter(isEmail);
async function isAdmin(email) {
  const owner = env("FEEDGUARD_SUPPORT_EMAIL").toLowerCase();
  if (owner && email === owner) return "owner";
  if (fixedAdmins().includes(email)) return "admin";
  const admins = (await get("sys/admins")) || [];
  const a = admins.find(x => x.email === email);
  return a ? a.role || "admin" : null;
}

/* ---------------- sign-in with an emailed code ---------------- */

async function authRequest(body, req, forAdmin) {
  const email = clean(body.email, 254).toLowerCase();
  if (!isEmail(email)) return json(400, { error: "Enter a valid email address." });
  if (forAdmin && !(await isAdmin(email)))
    return json(403, { error: "This address is not an administrator." });
  const acct = await get("acct/" + email);
  if (acct && acct.revoked) return json(403, { error: "This account has been suspended. Contact support." });

  const rlKey = "rl/" + email, t = now();
  const hits = ((await get(rlKey)) || []).filter(x => t - x < 10 * 60 * 1000);
  if (hits.length >= 4) return json(429, { error: "Too many codes requested. Wait a few minutes and try again." });
  await set(rlKey, [...hits, t]);

  const code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
  await set("code/" + (forAdmin ? "admin/" : "") + email,
            { hash: await sha256(code + ":" + email + ":" + await pepper()), expires: t + CODE_TTL, tries: 0 });

  const first = (acct && acct.name ? acct.name.split(" ")[0] : "") || "";
  const html = mailShell(forAdmin ? "Your admin sign-in code" : "Your FeedGuard sign-in code", `
<p>${first ? "Hi " + esc(first) + "," : "Hello,"}</p>
<p>Use this code to sign in${forAdmin ? " to the FeedGuard admin portal" : ""}:</p>
<p style="font:600 30px/1.2 ui-monospace,Menlo,Consolas,monospace;letter-spacing:8px;color:${MAIL_BRAND.accent};background:#f6faf7;border:1px solid #e2ece5;border-radius:8px;padding:14px 0;text-align:center;margin:18px 0">${code}</p>
<p>It works once and expires in 10 minutes. If you did not ask for it, you can ignore this email.</p>`);
  try {
    await sendMail({ to: email, subject: `${code} is your FeedGuard ${forAdmin ? "admin " : ""}code`, html,
                     text: `Your FeedGuard code is ${code}. It expires in 10 minutes.` });
  } catch (e) {
    await del("code/" + (forAdmin ? "admin/" : "") + email);
    return json(e.code === "NO_MAILER" ? 503 : 502, { error: "We could not send the email: " + e.message });
  }
  return json(200, { ok: true, isNew: !acct, sentTo: email });
}

async function authVerify(body, req, forAdmin) {
  const email = clean(body.email, 254).toLowerCase();
  const code = clean(body.code, 10).replace(/\D/g, "");
  const key = "code/" + (forAdmin ? "admin/" : "") + email;
  const rec = await get(key);
  if (!rec || rec.expires < now()) return json(400, { error: "This code has expired. Ask for a new one." });
  if (rec.tries >= 5) { await del(key); return json(429, { error: "Too many wrong tries. Ask for a new code." }); }
  if (rec.hash !== await sha256(code + ":" + email + ":" + await pepper())) {
    await set(key, { ...rec, tries: rec.tries + 1 });
    return json(400, { error: "That code is not right. Check the latest email." });
  }
  await del(key);
  const t = now();
  let acct = await get("acct/" + email);
  const isNew = !acct;
  if (!acct) acct = { email, name: "", org: "", role: body.role === "dairy" ? "dairy" : "farmer", phone: "", village: "", created: t, sign_ins: 0, kits: [], push: [], map_opt_in: false,
                      settings: { alert_email: true, push: true, lang: LANGS.includes(body.lang) ? body.lang : "en", quiet: { on: false, from: "22:00", to: "06:00" } } };
  if (acct.revoked) return json(403, { error: "This account has been suspended." });
  const profile = body.profile || {};
  for (const f of ["name", "org", "role", "phone"]) if (profile[f]) acct[f] = clean(profile[f], 120);
  acct.sign_ins = (acct.sign_ins || 0) + 1; acct.last_seen = t;
  acct.last_client = clean(body.client || req.headers.get("x-fg-client") || "web", 40);
  await set("acct/" + email, acct);

  const token = rand(32);
  const kind = forAdmin ? "admin" : "user";
  await set("sess/" + await sha256(token),
            { email, kind, issued: t, expires: t + (forAdmin ? ADMIN_TTL : SESSION_TTL),
              client: acct.last_client, ua: clean(req.headers.get("user-agent"), 160) });
  if (forAdmin) await audit(email, "admin sign-in");
  if (isNew && !forAdmin) {
    try {
      await sendMail({ to: email, subject: "Welcome to FeedGuard",
        html: mailShell("Welcome to FeedGuard", `<p>Your account is ready.</p>
<p><b>Next steps</b></p><ol>
<li>Use the FeedGuard app (<a href="https://feedguard-khetlabs.netlify.app/download/">download</a>) and enter the activation code printed inside your kit box (Settings → Enter kit code).</li>
<li>Hold the button on each probe for 2 seconds and pair it from the app.</li>
<li>Push the probe into a feed sack, and add that sack in the app. It learns the sack for 24 hours, then the light turns green.</li></ol>
<p>Questions? Reply to this email or use <a href="https://feedguard-khetlabs.netlify.app/support/">Support</a>.</p>`),
        replyTo: env("FEEDGUARD_SUPPORT_EMAIL") || undefined });
    } catch { /* a welcome email failing must not block sign-in */ }
  }
  return json(200, { ok: true, session: token, isNew, account: publicAcct(acct),
                     admin: forAdmin ? await isAdmin(email) : undefined });
}

function publicAcct(a) {
  return { email: a.email, name: a.name || "", org: a.org || "", role: a.role || "farmer",
           phone: a.phone || "", created: a.created, kits: a.kits || [],
           settings: a.settings || {}, sign_ins: a.sign_ins || 0, village: a.village || "", geo: a.geo || null, map_opt_in: !!a.map_opt_in, phones: (a.push || []).length };
}
/* ---------------- kits, probes and sacks ----------------
   Keys: dev/<id>, devidx/<owner hash>/<id>, sack/<owner hash>/<sack id>, act/<sack id> (timeline),
   rd/<device>/<yyyymmdd> (rows). A sack remembers which probe was in it and when (sack.probes),
   so the readings of a probe that moves between sacks always belong to the right one. */
const FEEDS = ["pellets", "cottonseed_cake", "maize", "groundnut_cake", "mixed", "chaff", "other"];
const ACTIONS = { used: "used", discarded: "discarded", dried: null, moved: null, note: null };
const VIRTUAL = id => id.startsWith("f00d");     // simulator probes: no kit needed, never on the map
const MAX_VIRTUAL = 4;
const own = async email => (await sha256("own:" + email)).slice(0, 24);
const cfgOf = d => ({ ...DEFAULT_CONFIG, ...((d && d.config) || {}) });
async function all(prefix) { return (await Promise.all((await list(prefix)).map(get))).filter(Boolean); }

async function kitSlots(acct) {
  let slots = 0;
  for (const k of acct.kits || []) { const kit = await get("kit/" + k); if (kit && !kit.revoked) slots += kit.slots || PAIR_SLOTS_DEFAULT; }
  return slots;
}
async function devicesOf(email) {
  const ids = (await list(`devidx/${await own(email)}/`)).map(k => k.split("/").pop());
  return (await Promise.all(ids.map(i => get("dev/" + i)))).filter(d => d && d.owner === email);
}
const offlineAfter = d => (2 * cfgOf(d).sync_interval_s + 3600) * 1000;
function publicDev(d) {
  const online = !!d.last_seen && now() - d.last_seen < offlineAfter(d);
  return { id: d.id, name: d.name, fw: d.fw || "", hw: d.hw || "", battery: d.battery ?? null, virtual: VIRTUAL(d.id),
    last_seen: d.last_seen || null, online, offline_since: d.last_seen && !online ? d.last_seen : null, rssi: d.rssi ?? null, paired_at: d.paired_at,
    config: cfgOf(d), cfg_ver: d.cfg_ver || 1, rows: d.rows || 0, last: d.last || null, fw_pending: d.fw_pending || null, last_via: d.last_via || null,
    channel: d.channel || "stable", sack: d.sack || null, newsack_pending: !!d.newsack, low_battery: d.battery != null && d.battery <= cfgOf(d).bat_low_pct };
}
async function pairDevice(me, { id, token_hash, name, fw, hw }) {
  const email = me.email, mine = await devicesOf(email);
  let dev = await get("dev/" + id);
  if (dev && dev.owner && dev.owner !== email) return json(409, { error: "This probe belongs to another account. Ask its owner to remove it first." });
  if (!dev || !dev.owner) {
    if (VIRTUAL(id)) { if (mine.filter(d => VIRTUAL(d.id)).length >= MAX_VIRTUAL) return json(403, { error: `Up to ${MAX_VIRTUAL} simulated probes. Remove one first.` }); }
    else {
      const slots = await kitSlots(me);
      if (!slots) return json(403, { error: "Activate your kit first (Settings → Activate kit).", needs_activation: true });
      if (mine.filter(d => !VIRTUAL(d.id)).length >= slots) return json(403, { error: `Your kit allows ${slots} probes. Remove one first.` });
    }
  }
  dev = { ...(dev || {}), id, owner: email, name: clean(name, 40) || dev?.name || ("Probe " + id.slice(-4).toUpperCase()), token_hash, paired_at: now(),
    fw: clean(fw, 20) || dev?.fw || "", hw: clean(hw, 20) || "fg-c3", config: dev?.config || {}, cfg_ver: dev?.cfg_ver || 1 };
  await set("dev/" + id, dev); await set(`devidx/${await own(email)}/${id}`, { t: now() });
  await audit(email, "probe paired", id);
  return json(200, { ok: true, device: publicDev(dev) });
}
async function dropDevice(dev) {
  if (dev.sack) await unassign(dev);
  if (dev.owner) await del(`devidx/${await own(dev.owner)}/${dev.id}`);
  dev.owner = null; dev.token_hash = null; dev.newsack = null; await set("dev/" + dev.id, dev);
}

/* --- rows: [t, co2, rh, temp, battery|null, state, flags] (docs/CONTRACT.md) --- */
function cleanRow(r) {
  if (!Array.isArray(r) || r.length < 4) return null;
  const num = (v, lo, hi, d) => v == null || v === "" || !isFinite(+v) || +v < lo || +v > hi ? null : +(+v).toFixed(d);
  const t = Math.round(+r[0]);
  if (!(t > 1.6e9 && t < now() / 1000 + 3600)) return null;      // reject unsynced clocks
  return [t, num(r[1], 1, 40000, 0), num(r[2], 0, 100, 1), num(r[3], -40, 85, 1), num(r[4], 0, 100, 0), Math.min(3, Math.max(0, r[5] | 0)), (r[6] | 0) & 127];
}
async function storeRows(dev, rows) {
  const byDay = {}, fresh = [];
  for (const raw of rows) { const r = cleanRow(raw); if (r) (byDay[dayKey(r[0])] ||= []).push(r); }
  for (const [day, l] of Object.entries(byDay)) {
    const key = `rd/${dev.id}/${day}`, cur = (await get(key)) || [], seen = new Set(cur.map(r => r[0]));
    const add = l.filter(r => !seen.has(r[0]) && seen.add(r[0]));
    if (!add.length) continue;
    fresh.push(...add); await set(key, cur.concat(add).sort((a, b) => a[0] - b[0]));
  }
  return fresh.sort((a, b) => a[0] - b[0]);
}
async function readRows(id, from, to) {
  const days = []; for (let d = Math.floor(from / 86400) * 86400; d <= to && days.length < 400; d += 86400) days.push(dayKey(d));
  const got = []; for (let i = 0; i < days.length; i += 20) got.push(...await Promise.all(days.slice(i, i + 20).map(d => get(`rd/${id}/${d}`))));
  return got.flatMap(x => x || []).filter(r => r[0] >= from && r[0] <= to);
}
async function sackRows(s, from = 0, to = 4e9) {
  const out = [];
  for (const p of s.probes || []) { const a = Math.max(from, p.from), b = Math.min(to, p.to || Math.floor(now() / 1000) + 3600); if (b > a) out.push(...await readRows(p.dev, a, b)); }
  return out.sort((a, b) => a[0] - b[0]);
}

/* --- sacks --- */
const sackKey = async (email, id) => `sack/${await own(email)}/${id}`;
const getSack = async (email, id) => /^[0-9a-z]{6,24}$/.test(id || "") ? get(await sackKey(email, id)) : null;
const putSack = async s => set(await sackKey(s.owner, s.id), s);
const sacksOf = async email => all(`sack/${await own(email)}/`);
async function logAct(sackId, entry) { const k = "act/" + sackId, a = (await get(k)) || []; a.push({ t: Math.floor(now() / 1000), ...entry }); await set(k, a.slice(-1000)); }
function sackFields(b, s = {}) {
  const date = v => /^\d{4}-\d{2}-\d{2}$/.test(v || "") ? v : "";
  const o = { ...s };
  if (b.name != null) o.name = clean(b.name, 40);
  if (b.feed != null) o.feed = FEEDS.includes(b.feed) ? b.feed : "other";
  for (const [f, n] of [["supplier", 60], ["batch", 40], ["place", 40], ["farm", 60], ["village", 60]]) if (b[f] != null) o[f] = clean(b[f], n);
  for (const f of ["bought", "opened"]) if (b[f] != null) o[f] = date(b[f]);
  if (b.kg != null) o.kg = Math.min(2000, Math.max(0, Math.round(+b.kg || 0)));
  return o;
}
async function newSack(me, b) {
  const n = (await sacksOf(me.email)).length + 1;
  const s = { id: now().toString(36) + rand(3), owner: me.email, status: "open", created: now(), probes: [], state: 0, state_since: Math.floor(now() / 1000), notified: 0,
    ...sackFields({ name: "", feed: "other", supplier: "", batch: "", place: "", bought: "", opened: "", kg: 50, farm: me.org || "", village: me.village || "", ...b }) };
  if (!s.name) s.name = "Sack " + n;
  await putSack(s); await logAct(s.id, { kind: "created", by: me.email });
  return s;
}
function publicSack(s, dev) {
  const c = cfgOf(dev), live = s.status === "open";
  return { id: s.id, name: s.name, feed: s.feed, supplier: s.supplier, batch: s.batch, bought: s.bought, opened: s.opened, place: s.place, kg: s.kg, farm: s.farm, village: s.village,
    status: s.status, closed: s.closed || null, reason: s.reason || "", created: s.created, state: dev || s.probed ? s.state : null, state_since: s.state_since, why: s.risk?.why || 0,
    rise: Math.round(s.risk?.rise || 0), rate: +(s.risk?.rate || 0).toFixed(1), last: s.last || null, learn_until: s.state === 0 && s.risk?.start_t ? s.risk.start_t + c.learn_h * 3600 : null,
    device: dev && live ? { id: dev.id, name: dev.name, battery: dev.battery ?? null, online: publicDev(dev).online, last_seen: dev.last_seen || null, offline_since: publicDev(dev).offline_since } : null };
}
/* Use first: worst state, then fastest CO2 rise, then oldest feed. Red sacks head the list because they need action, not feeding. */
function queueSort(a, b) {
  const st = s => s.state == null ? -1 : s.state, age = s => Date.parse(s.opened || s.bought || "") || s.created;
  return st(b) - st(a) || b.rate - a.rate || age(a) - age(b);
}
async function unassign(dev, at = Math.floor(now() / 1000)) {
  const s = dev.sack && await getSack(dev.owner, dev.sack);
  if (s) { const p = (s.probes || []).find(x => x.dev === dev.id && !x.to); if (p) p.to = at; await putSack(s); }
  if (dev.sack) dev.free_since = at;
  dev.sack = null;
}
/* Put a probe into a sack. fromProbe: the farmer used the button, so learning has already restarted there. */
async function assign(dev, s, { at = Math.floor(now() / 1000), fromProbe = false, by = "" } = {}) {
  if (dev.sack === s.id && !fromProbe) return;
  await unassign(dev, at - 1);
  for (const p of s.probes || []) if (!p.to) { p.to = at - 1; const d = await get("dev/" + p.dev); if (d && d.sack === s.id) { d.sack = null; await set("dev/" + d.id, d); } }
  s.probes = [...(s.probes || []), { dev: dev.id, from: at, to: null }].slice(-50);
  s.risk = riskNew(at); s.state = 0; s.state_since = at; s.notified = 0; s.probed = true;
  dev.sack = s.id; if (!fromProbe) dev.newsack = at;
  await putSack(s); await set("dev/" + dev.id, dev);
  await logAct(s.id, { kind: "probe", dev: dev.id, name: dev.name, by });
}

/* New rows from a probe, whichever way they came: store, work out the risk, log changes, alert. */
async function takeRows(dev, body, via, max) {
  const me = await get("acct/" + dev.owner);
  const fresh = await storeRows(dev, Array.isArray(body.rows) ? body.rows.slice(0, max) : []);
  dev.last_seen = now(); dev.last_via = via; dev.rows = (dev.rows || 0) + fresh.length;
  if (body.fw) dev.fw = clean(body.fw, 20);
  if (body.hw) dev.hw = clean(body.hw, 20);
  const lastRow = fresh.at(-1); if (lastRow && (!dev.last || lastRow[0] > dev.last[0])) dev.last = lastRow;
  const bat = body.bat != null && isFinite(+body.bat) ? Math.min(100, Math.max(0, Math.round(+body.bat))) : null;
  if (bat != null) dev.battery = bat; else if (dev.last?.[4] != null) dev.battery = dev.last[4];
  if (dev.fw_pending && dev.fw === dev.fw_pending.version) { dev.fw_pending = null; dev.fw_updated = now(); }

  let alerts = 0;
  for (const nr of fresh.filter(r => r[6] & F.NEWSACK)) {
    if (dev.newsack && nr[0] >= dev.newsack - 300) { dev.newsack = null; continue; }         // the answer to our own request
    const cur = dev.sack && await getSack(dev.owner, dev.sack), p = cur?.probes?.find(x => x.dev === dev.id && !x.to);
    if (p && !cur.last && nr[0] < p.from && nr[0] > (dev.free_since || 0)) {
      // the probe was already in this sack, offline, before the farmer added it in the app
      p.from = nr[0]; cur.risk = riskNew(nr[0]); cur.state_since = nr[0]; dev.newsack = null; await putSack(cur); continue;
    }
    if (p && nr[0] < p.from + 1800) continue;
    const s = await newSack(me, { name: "" }); await assign(dev, s, { at: nr[0], fromProbe: true, by: "probe button" });   // long press in the field
  }
  const s = dev.sack && await getSack(dev.owner, dev.sack);
  if (s && fresh.length) alerts = await recompute(me, dev, s, fresh);
  await set("dev/" + dev.id, dev);
  return { accepted: fresh.length, alerts, sack: s };
}
async function recompute(me, dev, s, fresh) {
  const p = s.probes.find(x => x.dev === dev.id && !x.to); if (!p) return 0;
  const c = cfgOf(dev); let rows = fresh.filter(r => r[0] >= p.from - 60);
  if (!rows.length) return 0;
  const late = s.risk?.last_t && rows[0][0] <= s.risk.last_t;
  let risk = s.risk?.med ? s.risk : riskNew(p.from);
  if (late) { rows = await readRows(dev.id, p.from, 4e9); risk = riskNew(p.from); }           // rows arrived out of order: replay the sack
  const changes = []; let prev = risk.state;
  for (const r of rows) { const st = riskStep(risk, c, r); if (st !== prev) { changes.push({ t: r[0], kind: "state", from: prev, state: st, why: risk.why, co2: r[1] }); prev = st; } }
  s.risk = risk; const before = s.state; s.state = risk.state;
  if (late) { const k = "act/" + s.id, keep = ((await get(k)) || []).filter(a => a.kind !== "state" || a.t < p.from); await set(k, keep.concat(changes).sort((a, b) => a.t - b.t)); }
  else for (const ch of changes) await logAct(s.id, ch);
  if (changes.length) s.state_since = changes.at(-1).t; else if (before !== s.state) s.state_since = rows.at(-1)[0];
  const l = rows.filter(r => r[1] != null).at(-1); if (l && (!s.last || l[0] >= s.last[0])) s.last = l;
  if (s.state < 2) s.notified = 0;
  let n = 0;
  if (s.state >= 2 && s.state > (s.notified || 0)) { n = 1; await raiseAlert(me, s, dev); }
  await putSack(s);
  if (before !== s.state) await del("sys/map");
  return n;
}

/* --- alerts: Alerts page always; push + email unless the person turned them off or it is a quiet hour (red ignores quiet hours) --- */
const istMinutes = (t = now()) => Math.floor((t / 60000 + 330) % 1440);
function quietNow(st) {
  const q = st?.quiet; if (!q?.on) return false;
  const m = v => { const [h, mi] = String(v).split(":").map(Number); return h * 60 + (mi || 0); }, a = m(q.from), b = m(q.to), n = istMinutes();
  return a === b ? false : a < b ? n >= a && n < b : n >= a || n < b;
}
function shareText(s, lang) {
  const w = words(lang), st = Math.max(2, s.state), when = new Date((s.last?.[0] || now() / 1000) * 1000).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  return `${st === 3 ? "🔴" : "🟠"} FeedGuard: ${w.title[st]}\n${w.sack}: ${s.name}${s.place ? " (" + s.place + ")" : ""}\n${w.advice[st]}\n${w.time}: ${when}`;
}
async function raiseAlert(me, s, dev) {
  const level = s.state === 3 ? "red" : "amber", st = me.settings || {}, lang = st.lang || "en", w = words(lang);
  const quiet = level === "amber" && quietNow(st);
  if (s.alerted !== s.state || !s.alert_logged) {
    const k = "alert/" + me.email, cur = (await get(k)) || [];
    cur.push({ id: rand(5), t: Math.floor(now() / 1000), at: s.state_since, kind: "state", level, sack: s.id, name: s.name, device: dev.id, why: s.risk.why, read: false });
    await set(k, cur.slice(-500)); await logAct(s.id, { kind: "alert", level, quiet });
    s.alerted = s.state; s.alert_logged = true;
  }
  if (quiet) return;                         // s.notified stays lower, so it is sent at the first sync after the quiet hours
  s.notified = s.state;
  if (st.push !== false) await sendPush(me, { title: w.title[s.state], body: `${s.name}: ${w.advice[s.state]}`, data: { sack: s.id, state: s.state } });
  if (st.alert_email !== false) {
    try {
      await sendMail({ to: me.email, subject: `FeedGuard: ${s.name}: ${w.title[s.state]}`, text: shareText(s, lang),
        html: mailShell(w.title[s.state], `<p style="font-size:16px;margin:0 0 10px"><b style="color:#122019">${esc(s.name)}</b>${s.place ? " · " + esc(s.place) : ""}</p><p style="font-size:15px;padding:12px 14px;border-radius:6px;background:#f6faf7;border:1px solid #e2ece5;border-left:3px solid ${level === "red" ? "#b91c1c" : "#d97706"};color:#122019">${esc(w.advice[s.state])}</p>
<p style="color:#6b5b3e">CO₂ ${s.last?.[1] ?? "–"} ppm · ${s.last?.[2] ?? "–"}% RH · ${s.last?.[3] ?? "–"} °C</p><p><a href="${SITE}/app/#/sack/${s.id}">FeedGuard →</a></p>`) });
    } catch (e) { console.log("alert mail:", e.message); }   // the alert is stored either way
  }
}
async function sendPush(me, msg) {
  const toks = me.push || []; if (!toks.length) return;
  try {
    const tok = env("EXPO_ACCESS_TOKEN");
    const r = await fetch("https://exp.host/--/api/v2/push/send", { method: "POST", headers: { "content-type": "application/json", accept: "application/json", ...(tok ? { authorization: "Bearer " + tok } : {}) },
      body: JSON.stringify(toks.map(x => ({ to: x.token, sound: "default", priority: "high", channelId: "alerts", ...msg }))) });
    const j = await r.json().catch(() => ({}));
    const gone = (j.data || []).map((d, i) => d?.details?.error === "DeviceNotRegistered" ? toks[i].token : null).filter(Boolean);
    if (gone.length) { const a = await get("acct/" + me.email); a.push = (a.push || []).filter(x => !gone.includes(x.token)); await set("acct/" + me.email, a); }
  } catch (e) { console.log("push:", e.message); }
}

/* ---------------- feed-safety log ---------------- */
async function buildLog(email, { sack = null, devices = null, days = 90 } = {}) {
  const me = await get("acct/" + email) || {}, from = Math.floor(now() / 1000) - days * 86400, devs = Object.fromEntries((await devicesOf(email)).map(d => [d.id, d]));
  const sacks = (await sacksOf(email)).filter(s => (!sack || s.id === sack) && (!devices || (s.probes || []).some(p => devices.includes(p.dev))) && (!s.closed || s.closed / 1000 > from));
  const out = [];
  for (const s of sacks) {
    const rows = await sackRows(s, from), by = {};
    for (const r of rows) if (r[1] != null) { const d = new Date((r[0] + 19800) * 1000).toISOString().slice(0, 10), x = by[d] ||= { day: d, n: 0, co2: 0, co2_max: 0, rh_max: 0, t_max: -99, state: 0 };
      x.n++; x.co2 += r[1]; x.co2_max = Math.max(x.co2_max, r[1]); x.rh_max = Math.max(x.rh_max, r[2] ?? 0); x.t_max = Math.max(x.t_max, r[3] ?? -99); }
    const acts = ((await get("act/" + s.id)) || []).filter(a => a.t >= from);
    let st = 0; const ch = acts.filter(a => a.kind === "state");
    for (const x of Object.values(by)) { x.co2 = Math.round(x.co2 / x.n); const end = Date.parse(x.day) / 1000 - 19800 + 86400; for (const a of ch) if (a.t < end) st = a.state; x.state = Math.max(st, ...ch.filter(a => a.t < end && a.t >= end - 86400).map(a => a.state), 0); }
    const { device, ...pub } = publicSack(s, devs[s.probes?.at(-1)?.dev]);
    out.push({ ...pub, device: device && { name: device.name, online: device.online, last_seen: device.last_seen, battery: device.battery }, readings: rows.length, days: Object.values(by), timeline: acts.map(({ by, dev, ...a }) => a) });
  }
  out.sort(queueSort);
  return { farm: me.org || me.name || "", village: me.village || "", generated: now(), days, sacks: out,
    note: "FeedGuard is an early warning from CO₂, humidity and temperature. It does not measure aflatoxin; only a lab test does." };
}
const STN = ["Learning", "Green", "Amber", "Red"];
const ist = t => new Date(t * 1000).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
function actText(a) {
  return a.kind === "state" ? `${STN[a.from]} -> ${STN[a.state]}${a.co2 ? ` (CO2 ${a.co2} ppm)` : ""}` : a.kind === "alert" ? `Alert sent: ${a.level}${a.quiet ? " (held for quiet hours)" : ""}` :
    a.kind === "probe" ? "Probe placed: " + (a.name || "") : a.kind === "visit" ? `Dairy visit: ${a.text}` : a.kind === "created" ? "Sack added" : `${a.kind}${a.reason ? ": " + a.reason : ""}${a.text ? ": " + a.text : ""}`;
}
function logAs(rep, fmt) {
  const name = `feedguard-log-${new Date(rep.generated).toISOString().slice(0, 10)}`;
  if (fmt === "csv") {
    const c = v => { let s = String(v ?? ""); if (/^[=+\-@\t]/.test(s) && !/^-?[\d.]+$/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const L = [["type", "sack", "feed", "supplier", "batch", "date_ist", "state", "co2_avg_ppm", "co2_max_ppm", "humidity_max_pct", "temp_max_c", "detail"]];
    for (const s of rep.sacks) { const h = [s.name, s.feed, s.supplier, s.batch];
      for (const d of s.days) L.push(["day", ...h, d.day, STN[d.state], d.co2, d.co2_max, d.rh_max, d.t_max, d.n + " readings"]);
      for (const a of s.timeline) L.push(["event", ...h, ist(a.t), a.state != null ? STN[a.state] : "", "", "", "", "", actText(a)]); }
    return new Response("\uFEFF" + L.map(r => r.map(c).join(",")).join("\r\n"), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}.csv"`, "cache-control": "no-store" } });
  }
  if (fmt === "pdf") {
    const lines = [{ t: `Farm: ${rep.farm || "-"}   Village: ${rep.village || "-"}` }, { t: `Made ${ist(rep.generated / 1000)} IST, last ${rep.days} days, ${rep.sacks.length} sack(s).` }, { t: rep.note }];
    for (const s of rep.sacks) {
      lines.push({ h: `${s.name}: ${s.state == null ? "no probe" : STN[s.state]}${s.status !== "open" ? " (" + s.status + ")" : ""}` }, { t: `Feed ${s.feed.replace(/_/g, " ")}, supplier ${s.supplier || "-"}, batch ${s.batch || "-"}, ${s.kg || "?"} kg, opened ${s.opened || "-"}` });
      const w = [75, 60, 80, 80, 85, 80];
      if (s.days.length) { lines.push({ cells: ["Day", "State", "CO2 avg", "CO2 highest", "Humidity high", "Temp high"], w, bold: true }); for (const d of s.days) lines.push({ cells: [d.day, STN[d.state], d.co2 + " ppm", d.co2_max + " ppm", d.rh_max + " %", d.t_max + " °C"], w }); }
      if (s.timeline.length) { lines.push({ cells: ["When (IST)", "What happened"], w: [130, 380], bold: true }); for (const a of s.timeline.slice(-80)) lines.push({ cells: [ist(a.t), actText(a)], w: [130, 380] }); }
    }
    return new Response(makePdf({ title: "FeedGuard feed-safety log", lines }), { headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${name}.pdf"`, "cache-control": "no-store" } });
  }
  return json(200, { ok: true, log: rep });
}
/* Links a dairy can open without an account: <id>.<expiry>.<signature>; the record can be revoked at any time. */
const linkSig = async (id, exp) => (await sha256(`explink:${id}:${exp}:${await pepper()}`)).slice(0, 32);

/* ---------------- sharing with a dairy ----------------
   share/<CODE> {owner, devices: "all"|[ids], viewers: [...]}. A viewer is a co-op ("org:<id>") or, for staff
   not in one, a person ("u:<email>"). Every dairy request re-reads the share, so revoking works at once. */
async function orgOf(email) { const o = await get("staff/" + email); return o ? get("org/" + o.org) : null; }
async function viewerOf(email) { const o = await orgOf(email); return { key: o ? "org:" + o.id : "u:" + email, org: o }; }
const lnk = async v => `lnk/${(await sha256(v)).slice(0, 24)}/`;
async function shareFor(viewer, code) {
  const s = /^[A-Z2-9]{6}$/.test(code) ? await get("share/" + code) : null;
  return s && !s.revoked && s.viewers.includes(viewer) ? s : null;
}
async function farmView(code, share, full = false) {
  const me = await get("acct/" + share.owner); if (!me || me.revoked) return null;
  const allow = share.devices === "all" ? null : share.devices, devs = (await devicesOf(share.owner)).filter(d => !allow || allow.includes(d.id));
  const sacks = (await sacksOf(share.owner)).filter(s => s.status === "open" && (!allow || (s.probes || []).some(p => !p.to && allow.includes(p.dev)))).map(s => publicSack(s, devs.find(d => d.sack === s.id))).sort(queueSort);
  const n = [0, 0, 0, 0]; for (const s of sacks) if (s.state != null) n[s.state]++;
  return { code, farm: me.org || me.name || "Farm " + code, farmer: me.name || "", phone: share.show_phone ? me.phone || "" : "", village: me.village || "", counts: { learning: n[0], green: n[1], amber: n[2], red: n[3] },
    worst: sacks.length ? Math.max(...sacks.map(s => s.state ?? 0)) : null, offline: devs.filter(d => !publicDev(d).online).length, updated: Math.max(0, ...devs.map(d => d.last_seen || 0)) || null, ...(full ? { sacks } : {}) };
}

/* ---------------- village damp-feed map ----------------
   Opt-in farms only, simulator probes left out, and an area or supplier is shown only when at least
   MAP_MIN farms are in it. Positions are averaged and rounded to about 5 km. */
const MAP_MIN = 3, norm = s => clean(s, 60).toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
async function villageMap() {
  const hit = await get("sys/map"); if (hit && now() - hit.at < 10 * 60 * 1000) return hit;
  const mod = (await get("sys/mapmod")) || { hide: [], alias: {} }, areas = {}, sup = {}, mon = t => new Date((t + 19800) * 1000).toISOString().slice(0, 7);
  const grp = (o, name) => { let k = norm(name); k = mod.alias[k] || k; return k ? o[k] ||= { key: k, name: mod.alias[norm(name)] ? k : clean(name, 60), farms: new Set(), pos: {}, counts: [0, 0, 0, 0], months: {} } : null; };
  for (const a of await all("acct/")) {
    if (!a.map_opt_in || a.revoked || !a.village) continue;
    for (const s of await sacksOf(a.email)) {
      const real = (s.probes || []).filter(p => !VIRTUAL(p.dev)); if (!real.length) continue;
      const bad = ((await get("act/" + s.id)) || []).filter(x => x.kind === "state" && x.state >= 2);
      for (const g of [grp(areas, a.village), grp(sup, s.supplier)]) {
        if (!g) continue;
        g.farms.add(a.email); if (a.geo) g.pos[a.email] = a.geo;
        if (s.status === "open") g.counts[s.state]++;
        const seen = new Set(); for (const b of bad) { const k = mon(b.t) + b.state; if (!seen.has(k)) { seen.add(k); const m = g.months[mon(b.t)] ||= { amber: 0, red: 0 }; m[b.state === 3 ? "red" : "amber"]++; } }
      }
    }
  }
  const pub = (o, geo) => Object.values(o).filter(g => g.farms.size >= MAP_MIN && !mod.hide.includes(g.key)).map(g => {
    const ps = Object.values(g.pos), av = i => Math.round(ps.reduce((t, p) => t + p[i], 0) / ps.length * 20) / 20;
    return { key: g.key, name: g.name, farms: g.farms.size, green: g.counts[1], amber: g.counts[2], red: g.counts[3], months: Object.entries(g.months).sort().slice(-12).map(([m, x]) => ({ month: m, ...x })), ...(geo ? { pos: ps.length >= MAP_MIN ? [av(0), av(1)] : null } : {}) };
  }).sort((a, b) => b.red - a.red || b.amber - a.amber);
  const out = { at: now(), min_farms: MAP_MIN, areas: pub(areas, true), suppliers: pub(sup, false) };
  await set("sys/map", out); return out;
}

async function limited(name, who, max, ms) {
  const k = `rl/${name}/` + (await sha256(who)).slice(0, 24), h = ((await get(k)) || []).filter(x => now() - x < ms);
  if (h.length >= max) return true; await set(k, [...h, now()]); return false;
}
const codeOf = n => { const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; return Array.from(crypto.getRandomValues(new Uint8Array(n)), b => A[b % A.length]).join(""); };
function applyConfig(dev, inc) {
  const c = cfgOf(dev);
  for (const [k, [lo, hi]] of Object.entries(CONFIG_RANGE)) if (inc?.[k] != null && isFinite(+inc[k])) c[k] = Math.min(hi, Math.max(lo, +inc[k]));
  for (const k of ["led", "buzzer"]) if (inc?.[k] != null) c[k] = !!inc[k];
  if (c.red_rise_ppm <= c.amber_rise_ppm || c.red_abs_ppm <= c.amber_abs_ppm) return false;
  dev.config = c; dev.cfg_ver = (dev.cfg_ver || 1) + 1; return true;
}

/* ---------------- translation (free MyMemory service, each text once per language) ---------------- */
const MSG_LANGS = LANGS;
function detectLang(text) {
  // from the script; Devanagari is read as Hindi and the Bengali script as Bengali
  // (Marathi and Assamese writers' apps send their language explicitly)
  const S = [["gu", /[\u0A80-\u0AFF]/], ["pa", /[\u0A00-\u0A7F]/], ["or", /[\u0B00-\u0B7F]/], ["ta", /[\u0B80-\u0BFF]/], ["te", /[\u0C00-\u0C7F]/],
             ["kn", /[\u0C80-\u0CFF]/], ["ml", /[\u0D00-\u0D7F]/], ["bn", /[\u0980-\u09FF]/], ["ur", /[\u0600-\u06FF]/], ["hi", /[\u0900-\u097F]/]];
  for (const [l, re] of S) if (re.test(text)) return l;
  return "en";
}
async function translate(text, from, to) {
  if (!text || from === to) return text;
  const key = "tr/" + await sha256(from + ">" + to + ":" + text);
  const hit = await get(key);
  if (hit) return hit.t;
  try {
    const u = new URL("https://api.mymemory.translated.net/get");
    u.searchParams.set("q", text.slice(0, 480)); u.searchParams.set("langpair", from + "|" + to);
    const de = env("BREVO_SENDER_EMAIL"); if (de) u.searchParams.set("de", de);
    const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 6000);
    const r = await fetch(u, { signal: ctl.signal }); clearTimeout(tm);
    const j = await r.json();
    let out = j?.responseData?.translatedText;
    if (!out || /MYMEMORY WARNING|QUERY LENGTH LIMIT|INVALID LANGUAGE PAIR/i.test(out) || +j?.responseStatus >= 400) return null;
    out = String(out).replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
    await set(key, { t: out, at: now() });
    return out;
  } catch { return null; }
}

/* ---------------- releases (app + firmware OTA) ---------------- */

const RELEASE_DEFAULT = {      // empty url = not published yet; site/releases.json and the admin portal fill these in
  ...Object.fromEntries(["desktop", "mac", "android", "ios", "dairy_android", "dairy_ios"].map(k => [k, { version: "1.0.0", min: "1.0.0", url: "", sha256: "", notes: "" }])),
  web: { version: VERSION, min: "1.0.0" },
  notice: null
};

let ORIGIN = "";
async function releases() {
  // Per platform, the newest version wins, from: built-in defaults, site/releases.json, admin portal.
  const out = { ...RELEASE_DEFAULT };
  for (const src of [await staticReleases(), (await get("sys/releases")) || {}]) {
    for (const [k, v] of Object.entries(src || {})) {
      if (v && typeof v === "object" && v.version && out[k] && out[k].version) { if (cmpVer(out[k].version, v.version) <= 0) out[k] = { ...out[k], ...v }; }
      else out[k] = v;
    }
  }
  return out;
}
async function staticReleases() {
  // App versions published with the website (site/releases.json). Changing that file is a
  // plain website update (GitHub Pages), so a new app release never needs a Netlify deploy.
  // Anything set in the admin portal still wins.
  try { const r = await fetch(ORIGIN + "/releases.json", { cache: "no-store" }); if (r.ok) return await r.json(); } catch {}
  return {};
}
async function staticFirmware() {
  // Firmware that ships with the website (site/firmware/stable.json), so probes can
  // update before anyone has uploaded a build through the admin portal.
  try {
    const r = await fetch(ORIGIN + "/firmware/stable.json", { cache: "no-store" });
    if (!r.ok) return [];
    const j = await r.json();
    return (j.releases || []).map(f => ({ ...f, static: true }));
  } catch { return []; }
}
async function latestFirmware(channel = "stable", model = "fg-c3") {
  const list_ = [...((await get("fw/index")) || []), ...(await staticFirmware())];
  const ok = list_.filter(f => f.model === model && !f.withdrawn &&
                               (channel === "beta" ? true : f.channel === "stable"));
  ok.sort((a, b) => cmpVer(b.version, a.version));
  return ok[0] || null;
}

/* ---------------- router ---------------- */

export default async (req, context) => {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api/, "").replace(/\/+$/, "") || "/";
  const method = req.method;
  ORIGIN = url.origin;
  let body = {};
  const ctype = req.headers.get("content-type") || "";
  if (method !== "GET" && method !== "HEAD" && ctype.includes("json")) {
    try { body = await req.json(); } catch { return json(400, { error: "Body is not valid JSON." }); }
  }
  try {
    return await route(req, url, path, method, body, context);
  } catch (e) {
    console.error("api error", path, e);
    return json(500, { error: "Server error: " + clean(e.message, 200) });
  }
};

async function route(req, url, path, method, body, context) {
  const ip = context?.ip || "x";
  /* ---- public ---- */
  if (path === "/" || path === "/health") {
    return json(200, { ok: true, service: "feedguard-api", version: VERSION, code: globalThis.__fgCode || "built-in",
                       mailer: env("BREVO_API_KEY") && env("BREVO_SENDER_EMAIL") ? "brevo" : null, time: now() });
  }
  if (method === "POST" && path === "/auth/request") return authRequest(body, req, false);
  if (method === "POST" && path === "/auth/verify") return authVerify(body, req, false);
  if (method === "POST" && path === "/admin/auth/request") return authRequest(body, req, true);
  if (method === "POST" && path === "/admin/auth/verify") return authVerify(body, req, true);

  if (method === "GET" && path === "/app/latest") {
    const rel = await releases();
    const plat = clean(url.searchParams.get("platform"), 16) || "web";
    const running = clean(url.searchParams.get("v"), 20);
    const r = rel[plat] || rel.web;
    return json(200, { ok: true, platform: plat, latest: r.version, min: r.min || "", url: r.url || "",
      sha256: r.sha256 || "", notes: r.notes || "", notice: rel.notice || null,
      update: running ? cmpVer(running, r.version) < 0 : false,
      required: running && r.min ? cmpVer(running, r.min) < 0 : false });
  }
  if (method === "GET" && path === "/firmware/latest") {
    const fw = await latestFirmware(clean(url.searchParams.get("channel"), 10) || "stable",
                                    clean(url.searchParams.get("model"), 20) || "fg-c3");
    const running = clean(url.searchParams.get("v"), 20);
    if (!fw) return json(200, { ok: true, firmware: null });
    return json(200, { ok: true, update: running ? cmpVer(running, fw.version) < 0 : null,
      firmware: { version: fw.version, model: fw.model, channel: fw.channel, size: fw.size, sha256: fw.sha256,
                  notes: fw.notes, published: fw.published, url: "/api/firmware/file/" + encodeURIComponent(fw.version) } });
  }
  let m;
  if (method === "GET" && (m = path.match(/^\/firmware\/file\/([0-9A-Za-z.\-]+)$/))) {
    const bin = await db().get("fwbin/" + m[1], { type: "arrayBuffer" });
    if (!bin) {
      const st = (await staticFirmware()).find(f => f.version === m[1]);
      if (st) return Response.redirect(url.origin + st.file, 302);
      return json(404, { error: "No such firmware." });
    }
    return new Response(bin, { headers: { "content-type": "application/octet-stream",
      "content-disposition": `attachment; filename="feedguard-${m[1]}.bin"`, "cache-control": "public, max-age=3600" } });
  }
  if (method === "POST" && path === "/support") {
    const name = clean(body.name, 100), email = clean(body.email, 254).toLowerCase();
    const topic = clean(body.topic, 60) || "General", message = clean(body.message, 4000);
    if (!isEmail(email) || message.length < 5) return json(400, { error: "Add your email and a message." });
    const rk = "rl/support/" + await sha256(ip);
    const hits = ((await get(rk)) || []).filter(x => now() - x < 3600 * 1000);
    if (hits.length >= 5) return json(429, { error: "Too many messages. Try again in an hour." });
    await set(rk, [...hits, now()]);
    const id = "T" + Date.now().toString(36).toUpperCase();
    await set("ticket/" + id, { id, name, email, topic, message, t: now(), status: "open", replies: [] });
    const owner = env("FEEDGUARD_SUPPORT_EMAIL");
    let forwarded = false, acked = false;
    if (owner) {
      try { await sendMail({ to: owner, replyTo: email, subject: `[FeedGuard ${id}] ${topic} — ${name || email}`,
        html: mailShell("New support message", `<p><b>From:</b> ${esc(name)} &lt;${esc(email)}&gt;<br><b>Topic:</b> ${esc(topic)}<br><b>Ticket:</b> ${id}</p>
${mailQuote(esc(message))}`) }); forwarded = true; } catch {}
    }
    try { await sendMail({ to: email, subject: `We got your message (${id})`,
      html: mailShell("Thanks — we've got your message", `<p>Hi ${esc(name || "there")},</p><p>Your ticket number is <b>${id}</b>. We usually reply within one working day.</p>
${mailQuote(esc(message))}`) }); acked = true; } catch {}
    return json(200, { ok: true, ticket: id, forwarded, acked });
  }

  /* Wi-Fi pairing (no Bluetooth, e.g. iPhone): the probe in setup mode registers a 6-digit
     code; the owner types it in the app within 20 minutes. */
  if (method === "POST" && path === "/devices/claim") {
    const id = clean(body.id, 20).toLowerCase(), code = clean(body.code, 6), tok = clean(body.token, 80);
    if (!/^[0-9a-f]{12}$/.test(id) || !/^\d{6}$/.test(code) || tok.length < 16) return json(400, { error: "bad claim" });
    const rk = "rl/claim/" + id;
    const hits = ((await get(rk)) || []).filter(x => now() - x < 3600 * 1000);
    if (hits.length >= 10) return json(429, { error: "too many claims" });
    await set(rk, [...hits, now()]);
    if (await limited("claimip", ip, 30, 3600e3)) return json(429, { error: "too many claims" });
    const held = await get("claim/" + code);      // a code another probe is still showing is not handed over
    if (held && held.id !== id && now() - held.t < 20 * 60 * 1000) return json(409, { error: "code in use", retry: true });
    await set("claim/" + code, { id, token_hash: await sha256(tok), fw: clean(body.fw, 20), hw: clean(body.hw, 20), t: now() });
    return json(200, { ok: true });
  }
  /* ---- the probe itself, over Wi-Fi ---- */
  if (method === "POST" && path === "/ingest") {
    const id = clean(req.headers.get("x-device-id"), 20).toLowerCase(), tok = bearer(req);
    if (!/^[0-9a-f]{12}$/.test(id) || !tok) return json(401, { error: "device auth missing" });
    const dev = await get("dev/" + id);
    if (!dev || !dev.owner) return json(403, { error: "not paired", needs_pairing: true });
    if (dev.token_hash !== await sha256(tok)) return json(403, { error: "bad device token", needs_pairing: true });
    if (body.rssi != null) dev.rssi = Math.round(+body.rssi) || null;
    const res = await takeRows(dev, body, "wifi", MAX_ROWS), fw = await latestFirmware(dev.channel || "stable", dev.hw || "fg-c3");
    return json(200, { ok: true, accepted: res.accepted, alerts: res.alerts, time: Math.floor(now() / 1000), cfg_ver: dev.cfg_ver || 1, config: cfgOf(dev),
      newsack: dev.newsack || undefined, sack: res.sack ? { name: res.sack.name, state: res.sack.state } : null,
      ota: dev.fw_pending ? { version: dev.fw_pending.version, url: dev.fw_pending.url, sha256: dev.fw_pending.sha256, size: dev.fw_pending.size } : undefined,
      fw_latest: fw ? fw.version : null, fw_update: fw && dev.fw ? cmpVer(dev.fw, fw.version) < 0 : false });
  }
  /* ---- log links: no account needed ---- */
  if (method === "GET" && (m = path.match(/^\/log\/([0-9a-f]{20})\.(\d{10})\.([0-9a-f]{32})$/))) {
    if (await limited("log", ip, 120, 3600e3)) return json(429, { error: "Too many requests. Try again later." });
    const L = await get("explink/" + m[1]);
    if (m[3] !== await linkSig(m[1], m[2]) || !L) return json(404, { error: "This link is not valid." });
    if (L.revoked) return json(410, { error: "The farmer has turned this link off.", revoked: true });
    if (+m[2] * 1000 < now()) return json(410, { error: "This link has expired. Ask the farmer for a new one.", expired: true });
    return logAs(await buildLog(L.owner, { sack: L.sack, days: L.days }), url.searchParams.get("format"));
  }

  /* ---- admin ---- */
  if (path.startsWith("/admin/")) return adminRoute(req, url, path, method, body);

  /* ---- signed-in people: farmers and dairy staff ---- */
  const s = await sessionFor(req, "user");
  if (!s) return json(401, { error: "Please sign in again.", signin: true });
  const me = s.acct, email = me.email;

  if (path === "/me" && method === "GET") {
    const org = await orgOf(email), rel = await releases();
    return json(200, { ok: true, account: publicAcct(me), slots: await kitSlots(me), paired: (await devicesOf(email)).length, notice: rel.notice || null, org: org ? { id: org.id, name: org.name } : null });
  }
  if (path === "/me" && method === "POST") {
    for (const f of ["name", "org", "role", "phone", "village"]) if (body[f] != null) me[f] = clean(body[f], f === "village" ? 60 : 120);
    if (body.geo !== undefined) { const g = body.geo; me.geo = Array.isArray(g) && Math.abs(+g[0]) <= 90 && Math.abs(+g[1]) <= 180 ? [+(+g[0]).toFixed(2), +(+g[1]).toFixed(2)] : null; }   // about 1 km, never exact
    if (body.map_opt_in !== undefined) me.map_opt_in = !!body.map_opt_in;
    const st = body.settings;
    if (st && typeof st === "object") {
      const hm = (v, d) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : d, old = me.settings || {};
      me.settings = { ...old, ...(LANGS.includes(st.lang) ? { lang: st.lang } : {}) };
      for (const f of ["alert_email", "push"]) if (st[f] !== undefined) me.settings[f] = !!st[f];
      if (st.quiet) me.settings.quiet = { on: !!st.quiet.on, from: hm(st.quiet.from, "22:00"), to: hm(st.quiet.to, "06:00") };
    }
    await set("acct/" + email, me);
    if (body.map_opt_in !== undefined || body.village != null || body.geo !== undefined) await del("sys/map");
    return json(200, { ok: true, account: publicAcct(me) });
  }
  if (path === "/me/delete" && method === "POST") {      // everything of this person, now and for good
    if (body.confirm !== "DELETE") return json(400, { error: "Type DELETE to confirm." });
    const o = await own(email), wipe = async p => { const ks = await list(p); for (let i = 0; i < ks.length; i += 20) await Promise.all(ks.slice(i, i + 20).map(del)); };
    for (const x of await sacksOf(email)) await del("act/" + x.id);
    for (const d of await devicesOf(email)) { d.sack = null; await dropDevice(d); await wipe(`rd/${d.id}/`); await del("dev/" + d.id); }
    for (const x of await all(`shareidx/${o}/`)) { const sh = await get("share/" + x.code); if (sh) { sh.revoked = true; sh.owner = ""; await set("share/" + x.code, sh); } await del("visits/" + x.code); }
    for (const x of await all(`explidx/${o}/`)) await del("explink/" + x.id);
    for (const p of ["sack", "devidx", "shareidx", "explidx"]) await wipe(`${p}/${o}/`);
    for (const k of await list("ticket/")) { const x = await get(k); if (x?.email === email) await del(k); }
    for (const k of await list("sess/")) { const x = await get(k); if (x?.email === email && x.kind === "user") await del(k); }
    await del("alert/" + email); await del("acct/" + email); await del("sys/map"); return json(200, { ok: true });
  }
  if (path === "/push" && method === "POST") {
    const token = clean(body.token, 200);
    if (!/^Expo(nent)?PushToken\[[\w-]+\]$/.test(token)) return json(400, { error: "Not an Expo push token." });
    me.push = (me.push || []).filter(x => x.token !== token); if (!body.remove) me.push.push({ token, platform: clean(body.platform, 12), t: now() });
    me.push = me.push.slice(-8); await set("acct/" + email, me); return json(200, { ok: true, phones: me.push.length });
  }
  if (path === "/signout" && method === "POST") { await del("sess/" + s.tokHash); return json(200, { ok: true }); }
  if (path === "/sessions/signout-others" && method === "POST") {
    let n = 0; for (const k of await list("sess/")) { const x = await get(k); if (x && x.email === email && x.kind === "user" && k !== "sess/" + s.tokHash) { await del(k); n++; } }
    return json(200, { ok: true, signed_out: n });
  }
  if (path === "/kit/activate" && method === "POST") {
    if (await limited("kit", email, 10, 3600e3)) return json(429, { error: "Too many tries. Wait an hour." });
    const code = clean(body.code, 40).toUpperCase().replace(/[^A-Z0-9]/g, "");
    const h = await sha256("fgkit:" + code), kit = code.length >= 8 ? await get("kit/" + h) : null;
    if (!kit || kit.revoked) return json(404, { error: "That code is not valid. Check the card in the kit box." });
    if (kit.owner && kit.owner !== email) return json(409, { error: "This kit is already activated on another account." });
    if (!kit.owner) { kit.owner = email; kit.activated = now(); await set("kit/" + h, kit); await audit(email, "kit activated", kit.label || h.slice(0, 8)); }
    me.kits = [...new Set([...(me.kits || []), h])]; await set("acct/" + email, me);
    return json(200, { ok: true, slots: await kitSlots(me), kit: { label: kit.label, slots: kit.slots } });
  }

  /* ---- home: the "use this sack first" queue ---- */
  if (path === "/home" && method === "GET") {
    const devs = await devicesOf(email), sacks = (await sacksOf(email)).filter(x => x.status === "open");
    const a = (await get("alert/" + email)) || [];
    return json(200, { ok: true, sacks: sacks.map(x => publicSack(x, devs.find(d => d.sack === x.id))).sort(queueSort), devices: devs.map(publicDev), unread: a.filter(x => !x.read).length, updated: now() });
  }
  if (path === "/sacks" && method === "GET") {
    const devs = await devicesOf(email), st = url.searchParams.get("status") || "open";
    return json(200, { ok: true, sacks: (await sacksOf(email)).filter(x => st === "all" || x.status === st).map(x => publicSack(x, devs.find(d => d.sack === x.id))).sort(queueSort) });
  }
  if (path === "/sacks" && method === "POST") {
    const dev = body.device ? await get("dev/" + clean(body.device, 12)) : null;
    if (body.device && (!dev || dev.owner !== email)) return json(404, { error: "Probe not found on your account." });
    if ((await list(`sack/${await own(email)}/`)).length >= 2000) return json(400, { error: "Too many sacks on this account." });
    const x = await newSack(me, body); if (dev) await assign(dev, x, { by: email });
    return json(200, { ok: true, sack: publicSack(x, dev) });
  }
  if ((m = path.match(/^\/sacks\/([0-9a-z]+)(\/.*)?$/))) {
    const x = await getSack(email, m[1]), sub = m[2] || "";
    if (!x) return json(404, { error: "Sack not found." });
    const dev = (await devicesOf(email)).find(d => d.sack === x.id);
    if (!sub && method === "GET") {
      const to = Math.floor(now() / 1000) + 3600, days = Math.min(120, Math.max(1, +url.searchParams.get("days") || 7)), rows = await sackRows(x, to - days * 86400, to), c = cfgOf(dev);
      const b = [0, 1, 2, 3, 4, 5, 6, 7].map(i => baselineAt(x.risk, c, i * 10800));
      return json(200, { ok: true, sack: publicSack(x, dev), rows, baseline: b[0] && { slots: b.map(v => Math.round(v.mean)), amber: Math.round(b[0].amber), red: Math.round(Math.max(c.red_rise_ppm, b[0].amber * 2)) },
        limits: c, timeline: ((await get("act/" + x.id)) || []).slice(-200).reverse(), share_text: x.state >= 2 ? shareText(x, me.settings?.lang || "en") : "" });
    }
    if (!sub && method === "POST") { const y = sackFields(body, x); if (!y.name) y.name = x.name; await putSack(y); if (y.supplier !== x.supplier) await del("sys/map"); return json(200, { ok: true, sack: publicSack(y, dev) }); }
    if (sub === "/probe" && method === "POST") {
      const d = await get("dev/" + clean(body.device, 12));
      if (!d || d.owner !== email) return json(404, { error: "Probe not found on your account." });
      if (x.status !== "open") return json(400, { error: "This sack is closed." });
      await assign(d, x, { by: email }); return json(200, { ok: true, sack: publicSack(x, d), device: publicDev(d) });
    }
    if (sub === "/action" && method === "POST") {
      const a = clean(body.action, 12), reason = clean(body.reason, 200);
      if (!(a in ACTIONS)) return json(400, { error: "Unknown action." });
      if (a === "discarded" && !reason) return json(400, { error: "Say why the sack was discarded." });
      if (x.status !== "open") return json(400, { error: "This sack is closed." });
      if (a === "dried" && x.state === 3) return json(400, { error: "A red sack can't be made safe by drying. Do not feed it to animals." });   // drying stops mould but leaves the toxin
      await logAct(x.id, { kind: a, reason, text: clean(body.text, 300), by: email });
      if (a === "moved") { if (body.place != null) x.place = clean(body.place, 40); await putSack(x); }
      if (ACTIONS[a]) { if (dev) { await unassign(dev); await set("dev/" + dev.id, dev); } const y = await getSack(email, x.id); y.status = ACTIONS[a]; y.closed = now(); y.reason = reason; await putSack(y); await del("sys/map"); return json(200, { ok: true, sack: publicSack(y) }); }
      if (a === "dried" && dev) { const at = Math.floor(now() / 1000); dev.sack = null; await assign(dev, x, { at, by: email }); await del("sys/map"); }   // learn the dried sack afresh
      return json(200, { ok: true, sack: publicSack(x, dev) });
    }
    if (sub === "/delete" && method === "POST") { if (dev) { await unassign(dev); await set("dev/" + dev.id, dev); } await del(await sackKey(email, x.id)); await del("act/" + x.id); await del("sys/map"); return json(200, { ok: true }); }
    return json(404, { error: "Not found" });
  }

  /* ---- probes ---- */
  if (path === "/devices" && method === "GET") return json(200, { ok: true, devices: (await devicesOf(email)).map(publicDev), slots: await kitSlots(me) });
  if (path === "/devices/pair" && method === "POST") {
    const id = clean(body.device_id, 20).toLowerCase().replace(/[^0-9a-f]/g, ""), tok = clean(body.token, 80);
    if (id.length !== 12 || tok.length < 16) return json(400, { error: "Could not read the probe's ID. Hold BOOT for 2 s and try again." });
    return pairDevice(me, { id, token_hash: await sha256(tok), name: body.name, fw: body.fw, hw: body.hw });
  }
  if (path === "/devices/pair-code" && method === "POST") {
    if (await limited("paircode", email, 20, 600e3)) return json(429, { error: "Too many tries. Wait 10 minutes." });
    const code = clean(body.code, 10).replace(/\D/g, ""), c = code.length === 6 ? await get("claim/" + code) : null;
    if (!c || now() - c.t > 20 * 60 * 1000) return json(404, { error: "That code isn't valid yet. Wait until the setup page says \"Connected\", then try again. Codes last 20 minutes." });
    const r = await pairDevice(me, { id: c.id, token_hash: c.token_hash, name: body.name, fw: c.fw, hw: c.hw });
    if (r.status === 200) await del("claim/" + code);
    return r;
  }
  if ((m = path.match(/^\/devices\/([0-9a-f]{12})(\/.*)?$/))) {
    const id = m[1], sub = m[2] || "", dev = await get("dev/" + id);
    if (!dev || dev.owner !== email) return json(404, { error: "Probe not found on your account." });
    if (!sub && method === "GET") return json(200, { ok: true, device: publicDev(dev) });
    if (!sub && method === "POST") {
      if (body.name) dev.name = clean(body.name, 40);
      if (body.channel) dev.channel = body.channel === "beta" ? "beta" : "stable";
      await set("dev/" + id, dev); return json(200, { ok: true, device: publicDev(dev) });
    }
    if (sub === "/config" && method === "POST") {
      if (!applyConfig(dev, body.config)) return json(400, { error: "Red limits must be higher than amber limits." });
      await set("dev/" + id, dev); return json(200, { ok: true, device: publicDev(dev) });
    }
    if (sub === "/readings" && method === "GET") {
      const to = +url.searchParams.get("to") || Math.floor(now() / 1000) + 3600, from = Math.max(+url.searchParams.get("from") || to - 86400, to - 120 * 86400);
      return json(200, { ok: true, rows: await readRows(id, from, to), columns: ["t", "co2_ppm", "rh_pct", "temp_c", "battery_pct", "state", "flags"] });
    }
    if (sub === "/upload" && method === "POST") {      // log pulled over Bluetooth by a phone or the desktop app
      const r = await takeRows(dev, body, "bluetooth", 20000);
      return json(200, { ok: true, accepted: r.accepted, alerts: r.alerts, cfg_ver: dev.cfg_ver || 1, config: cfgOf(dev), newsack: dev.newsack || undefined, time: Math.floor(now() / 1000) });
    }
    if (sub === "/ota-wifi" && method === "POST") {
      if (body.cancel) { dev.fw_pending = null; await set("dev/" + id, dev); return json(200, { ok: true, device: publicDev(dev) }); }
      const fw = await latestFirmware(dev.channel || "stable", dev.hw || "fg-c3");
      if (!fw) return json(404, { error: "No firmware published yet." });
      if (dev.fw && cmpVer(dev.fw, fw.version) >= 0) return json(400, { error: `This probe already runs ${dev.fw}.` });
      dev.fw_pending = { version: fw.version, url: fw.static ? fw.file : "/api/firmware/file/" + encodeURIComponent(fw.version), sha256: fw.sha256, size: fw.size, requested: now() };
      await set("dev/" + id, dev); return json(200, { ok: true, device: publicDev(dev) });
    }
    if (sub === "/firmware-done" && method === "POST") { dev.fw = clean(body.version, 20); dev.fw_pending = null; dev.fw_updated = now(); await set("dev/" + id, dev); await audit(email, "probe firmware updated", id + " → " + dev.fw); return json(200, { ok: true, device: publicDev(dev) }); }
    if (sub === "/unpair" && method === "POST") { await dropDevice(dev); await audit(email, "probe removed", id); return json(200, { ok: true }); }
    return json(404, { error: "Not found" });
  }

  if (path === "/alerts" && method === "GET") { const a = ((await get("alert/" + email)) || []).slice(-300).reverse(); return json(200, { ok: true, alerts: a, unread: a.filter(x => !x.read).length }); }
  if (path === "/alerts/read" && method === "POST") { const a = (await get("alert/" + email)) || []; for (const x of a) x.read = true; await set("alert/" + email, a); return json(200, { ok: true }); }

  /* ---- feed-safety log and its links ---- */
  if (path === "/log" && method === "GET") return logAs(await buildLog(email, { sack: clean(url.searchParams.get("sack"), 24) || null, days: Math.min(365, Math.max(1, +url.searchParams.get("days") || 90)) }), url.searchParams.get("format"));
  if (path === "/log/links" && method === "GET") return json(200, { ok: true, links: (await all(`explidx/${await own(email)}/`)).sort((a, b) => b.created - a.created) });
  if (path === "/log/links" && method === "POST") {
    const sack = body.sack ? await getSack(email, clean(body.sack, 24)) : null; if (body.sack && !sack) return json(404, { error: "Sack not found." });
    const id = rand(10), exp = Math.floor(now() / 1000) + Math.round(Math.min(90, Math.max(1 / 1440, +body.valid_days || 7)) * 86400), days = Math.min(365, Math.max(1, Math.round(+body.days || 90)));
    const link = `${SITE}/log/?k=${id}.${exp}.${await linkSig(id, exp)}`, rec = { id, owner: email, sack: sack?.id || null, days, expires: exp * 1000, created: now(), label: clean(body.label, 60) || sack?.name || "", revoked: false };
    await set("explink/" + id, rec); await set(`explidx/${await own(email)}/${id}`, { ...rec, link, owner: undefined });
    return json(200, { ok: true, link, id, expires: rec.expires });
  }
  if (path === "/log/links/revoke" && method === "POST") {
    const id = clean(body.id, 20), L = await get("explink/" + id); if (!L || L.owner !== email) return json(404, { error: "Link not found." });
    L.revoked = true; await set("explink/" + id, L); const k = `explidx/${await own(email)}/${id}`; await set(k, { ...(await get(k)), revoked: true }); return json(200, { ok: true });
  }

  /* ---- share with a dairy ---- */
  if (path === "/shares" && method === "GET") {
    const out = []; for (const x of await all(`shareidx/${await own(email)}/`)) { const sh = await get("share/" + x.code); if (sh && !sh.revoked) out.push({ code: sh.code, devices: sh.devices, created: sh.created, label: sh.label, joined: sh.names || [] }); }
    return json(200, { ok: true, shares: out });
  }
  if (path === "/shares" && method === "POST") {
    const mine = new Set((await devicesOf(email)).map(d => d.id)), devices = body.devices === "all" || !Array.isArray(body.devices) ? "all" : body.devices.map(String).filter(d => mine.has(d));
    if (!devices.length) return json(400, { error: "Choose at least one probe." });
    let code; do code = codeOf(6); while (await get("share/" + code));
    await set("share/" + code, { code, owner: email, devices, created: now(), label: clean(body.label, 60), show_phone: !!body.show_phone, viewers: [], names: [] });
    await set(`shareidx/${await own(email)}/${code}`, { code });
    return json(200, { ok: true, code, link: `${SITE}/dairy/?code=${code}` });
  }
  if (path === "/shares/revoke" && method === "POST") {
    const code = clean(body.code, 6).toUpperCase(), sh = await get("share/" + code); if (!sh || sh.owner !== email) return json(404, { error: "Code not found." });
    sh.revoked = true; await set("share/" + code, sh); await del(`shareidx/${await own(email)}/${code}`); return json(200, { ok: true });
  }
  if (path === "/map" && method === "GET") return json(200, { ok: true, ...(await villageMap()), opted_in: !!me.map_opt_in, village: me.village || "" });

  /* ---- dairy / co-op staff: read only, only joined farms, only the shared probes ---- */
  if (path.startsWith("/dairy/")) {
    const v = await viewerOf(email), base = await lnk(v.key);
    if (path === "/dairy/join" && method === "POST") {
      if (await limited("join", email, 10, 600e3) || await limited("joinip", ip, 30, 600e3)) return json(429, { error: "Too many tries. Wait 10 minutes." });
      const code = clean(body.code, 12).toUpperCase().replace(/[^A-Z0-9]/g, ""), sh = code.length === 6 ? await get("share/" + code) : null;
      if (!sh || sh.revoked) return json(404, { error: "That code is not valid. Ask the farmer for a new one." });
      if (!sh.viewers.includes(v.key)) { sh.viewers.push(v.key); sh.names = [...(sh.names || []), { name: v.org?.name || me.org || me.name || "Dairy", t: now() }]; await set("share/" + code, sh); await audit(email, "dairy joined farm", code); }
      await set(base + code, { code, t: now() }); return json(200, { ok: true, farm: await farmView(code, sh) });
    }
    if (path === "/dairy/farms" && method === "GET") {
      const farms = []; for (const k of await list(base)) { const code = k.split("/").pop(), sh = await shareFor(v.key, code); const f = sh && await farmView(code, sh); if (f) farms.push(f); else await del(k); }
      farms.sort((a, b) => (b.worst ?? -1) - (a.worst ?? -1) || a.farm.localeCompare(b.farm)); return json(200, { ok: true, org: v.org ? { name: v.org.name } : null, farms, updated: now() });
    }
    if (path === "/dairy/map" && method === "GET") return json(200, { ok: true, ...(await villageMap()) });
    if ((m = path.match(/^\/dairy\/farms\/([A-Z2-9]{6})(\/.*)?$/))) {
      const sh = await shareFor(v.key, m[1]), sub = m[2] || ""; if (!sh) return json(404, { error: "This farm is no longer shared with you." });
      const allow = sh.devices === "all" ? null : sh.devices;
      if (!sub && method === "GET") return json(200, { ok: true, farm: await farmView(m[1], sh, true), visits: ((await get("visits/" + m[1])) || []).slice(-50).reverse() });
      if (sub === "/log" && method === "GET") {
        const id = clean(url.searchParams.get("sack"), 24) || null, rep = await buildLog(sh.owner, { sack: id, devices: allow, days: Math.min(180, Math.max(1, +url.searchParams.get("days") || 30)) });
        if (id && !rep.sacks.length) return json(404, { error: "That sack is not shared with you." }); return logAs(rep, url.searchParams.get("format"));
      }
      if (sub === "/visit" && method === "POST") {
        const text = clean(body.text, 600); if (!text) return json(400, { error: "Write a note first." });
        const sackId = clean(body.sack, 24), x = sackId ? await getSack(sh.owner, sackId) : null;
        if (sackId && (!x || (allow && !(x.probes || []).some(p => allow.includes(p.dev))))) return json(404, { error: "That sack is not shared with you." });
        const k = "visits/" + m[1], a = (await get(k)) || [], rec = { id: rand(5), t: Math.floor(now() / 1000), by: me.name || v.org?.name || "Dairy", text, sack: x?.id || null, sack_name: x?.name || "" };
        a.push(rec); await set(k, a.slice(-500)); if (x) await logAct(x.id, { kind: "visit", text, name: rec.by });
        const ak = "alert/" + sh.owner, al = (await get(ak)) || []; al.push({ id: rand(5), t: rec.t, kind: "visit", level: "info", sack: x?.id || null, name: rec.by, text, read: false }); await set(ak, al.slice(-500));
        return json(200, { ok: true, visit: rec });
      }
      if (sub === "/leave" && method === "POST") { sh.viewers = sh.viewers.filter(q => q !== v.key); await set("share/" + m[1], sh); await del(base + m[1]); return json(200, { ok: true }); }
    }
    return json(404, { error: "Not found" });
  }
  if (path === "/translate" && method === "POST") {      // visit notes in the reader's own language
    if (await limited("tr", email, 200, 3600e3)) return json(429, { error: "Too many requests." });
    const text = clean(body.text, 480), to = LANGS.includes(body.to) ? body.to : "en", from = LANGS.includes(body.from) ? body.from : detectLang(text), out = await translate(text, from, to);
    return json(200, { ok: true, text: out || text, translated: !!out && from !== to, from });
  }
  return json(404, { error: "Not found", path });
}

/* ---------------- admin portal API ---------------- */

async function adminRoute(req, url, path, method, body) {
  const s = await sessionFor(req, "admin");
  if (!s) return json(401, { error: "Admin sign-in needed.", signin: true });
  const role = await isAdmin(s.email);
  if (!role) return json(403, { error: "No longer an administrator." });
  const who = s.email;
  const write = method !== "GET";
  if (write) await audit(who, method + " " + path, JSON.stringify(body).slice(0, 200));

  if (path === "/admin/whoami") return json(200, { ok: true, email: who, role });
  if (path === "/admin/status") {
    const accts = await list("acct/"), devs = await list("dev/"), tickets = await list("ticket/");
    let online = 0, paired = 0;
    for (const k of devs) { const d = await get(k); if (d?.owner) paired++; if (d?.last_seen && now() - d.last_seen < offlineAfter(d)) online++; }
    let open = 0; for (const k of tickets) { const t = await get(k); if (t?.status === "open") open++; }
    const mails = (await list("mail/")).length;
    return json(200, { ok: true, version: VERSION, users: accts.length, probes: devs.length, paired, online, code: globalThis.__fgCode || "built-in", sacks: (await list("sack/")).length, orgs: (await list("org/")).length, tickets_open: open, mails_sent: mails,
      mailer: { configured: !!(env("BREVO_API_KEY") && env("BREVO_SENDER_EMAIL")), sender_set: !!env("BREVO_SENDER_EMAIL"), support_set: !!env("FEEDGUARD_SUPPORT_EMAIL") },
      firmware: await latestFirmware("stable"), releases: await releases() });
  }
  if (path === "/admin/users" && method === "GET") {
    const out = [];
    for (const k of await list("acct/")) { const a = await get(k); if (a) out.push({ ...publicAcct(a), last_seen: a.last_seen, revoked: !!a.revoked, last_client: a.last_client }); }
    const devs = []; for (const k of await list("dev/")) { const d = await get(k); if (d) devs.push(d); }
    for (const u of out) u.probes = devs.filter(d => d.owner === u.email).length;
    out.sort((a, b) => (b.last_seen || 0) - (a.last_seen || 0));
    return json(200, { ok: true, users: out });
  }
  if (path === "/admin/users/revoke" && method === "POST") {
    const e = clean(body.email, 254).toLowerCase();
    const a = await get("acct/" + e); if (!a) return json(404, { error: "No such user." });
    a.revoked = !body.restore; a.revoked_at = body.restore ? null : now(); await set("acct/" + e, a);
    if (a.revoked) for (const k of await list("sess/")) { const x = await get(k); if (x?.email === e) await del(k); }
    return json(200, { ok: true, revoked: a.revoked });
  }
  if (path === "/admin/devices" && method === "GET") {
    const out = [];
    for (const k of await list("dev/")) { const d = await get(k); if (d) { const sk = d.sack && await getSack(d.owner, d.sack); out.push({ ...publicDev(d), owner: d.owner, sack_name: sk?.name || "", state: sk ? sk.state : null }); } }
    out.sort((a, b) => (b.last_seen || 0) - (a.last_seen || 0));
    return json(200, { ok: true, devices: out });
  }
  if (path === "/admin/devices/release" && method === "POST") {
    const id = clean(body.id, 12); const d = await get("dev/" + id);
    if (!d) return json(404, { error: "No such probe." });
    await dropDevice(d); return json(200, { ok: true });
  }
  if (path === "/admin/kits" && method === "GET") {
    const out = [];
    for (const k of await list("kit/")) { const x = await get(k); if (x) out.push({ hash: k.slice(4, 16), label: x.label, slots: x.slots, owner: x.owner || null, created: x.created, activated: x.activated || null, revoked: !!x.revoked }); }
    out.sort((a, b) => b.created - a.created);
    return json(200, { ok: true, kits: out });
  }
  if (path === "/admin/kits" && method === "POST") {
    const n = Math.min(200, Math.max(1, +body.count || 1));
    const slots = Math.min(20, Math.max(1, +body.slots || PAIR_SLOTS_DEFAULT));
    const label = clean(body.label, 40) || "Batch " + new Date().toISOString().slice(0, 10);
    const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", codes = [];
    for (let i = 0; i < n; i++) {
      const r = crypto.getRandomValues(new Uint8Array(12));
      const c = Array.from(r, b => A[b % A.length]).join("");
      const pretty = "FG-" + c.slice(0, 4) + "-" + c.slice(4, 8) + "-" + c.slice(8, 12);
      const h = await sha256("fgkit:" + ("FG" + c));
      await set("kit/" + h, { label: label + " #" + (i + 1), slots, created: now(), by: who });
      codes.push(pretty);
    }
    return json(200, { ok: true, codes, note: "Shown once. Only a hash is stored — save these now." });
  }
  if (path === "/admin/kits/revoke" && method === "POST") {
    const pre = clean(body.hash, 16);
    for (const k of await list("kit/" + pre)) { const x = await get(k); x.revoked = !body.restore; await set(k, x); }
    return json(200, { ok: true });
  }
  if (path === "/admin/firmware" && method === "GET") {
    const fw = [...((await get("fw/index")) || []), ...(await staticFirmware())].sort((a, b) => cmpVer(b.version, a.version));
    return json(200, { ok: true, firmware: fw });
  }
  if (path === "/admin/firmware/upload" && method === "POST") {
    // Raw body = the .bin; details in headers so the 6 MB limit is all firmware.
    const version = clean(url.searchParams.get("version"), 20);
    const channel = url.searchParams.get("channel") === "beta" ? "beta" : "stable";
    const model = clean(url.searchParams.get("model"), 20) || "fg-c3";
    const notes = clean(url.searchParams.get("notes"), 600);
    if (!/^\d+\.\d+\.\d+$/.test(version)) return json(400, { error: "Version must look like 1.2.3" });
    const buf = new Uint8Array(await req.arrayBuffer());
    if (buf.length < 50000 || buf[0] !== 0xE9) return json(400, { error: "This is not an ESP32 app image (.bin should start with 0xE9)." });
    const idx = (await get("fw/index")) || [];
    if (idx.find(f => f.version === version && f.model === model)) return json(409, { error: "That version already exists. Never reuse a version number." });
    const sha = await sha256(buf);
    await db().set("fwbin/" + version, buf);
    idx.push({ version, model, channel, size: buf.length, sha256: sha, notes, published: now(), by: who });
    await set("fw/index", idx);
    return json(200, { ok: true, version, sha256: sha, size: buf.length });
  }
  if (path === "/admin/firmware/edit" && method === "POST") {
    const idx = (await get("fw/index")) || [];
    const f = idx.find(x => x.version === clean(body.version, 20));
    if (!f) return json(404, { error: "No such version." });
    if (body.channel) f.channel = body.channel === "beta" ? "beta" : "stable";
    if (body.withdrawn != null) f.withdrawn = !!body.withdrawn;
    if (body.notes != null) f.notes = clean(body.notes, 600);
    await set("fw/index", idx); return json(200, { ok: true, firmware: f });
  }
  if (path === "/admin/releases" && method === "POST") {
    const cur = { ...RELEASE_DEFAULT, ...((await get("sys/releases")) || {}) };
    for (const p of ["desktop", "mac", "android", "ios", "dairy_android", "dairy_ios", "web"]) {
      if (!body[p]) continue;
      const x = { ...cur[p] };
      for (const f of ["version", "min", "url", "sha256", "notes"]) if (body[p][f] != null) x[f] = clean(body[p][f], f === "notes" ? 600 : 400);
      cur[p] = x;
    }
    if (body.notice !== undefined) cur.notice = body.notice && body.notice.text
      ? { text: clean(body.notice.text, 300), level: ["info", "warn", "bad"].includes(body.notice.level) ? body.notice.level : "info", t: now() } : null;
    await set("sys/releases", cur);
    return json(200, { ok: true, releases: cur });
  }
  if (path === "/admin/mailcheck" && method === "POST") {
    const out = { configured: !!(env("BREVO_API_KEY") && env("BREVO_SENDER_EMAIL")) };
    if (out.configured) {
      try {
        const r = await fetch("https://api.brevo.com/v3/account", { headers: { "api-key": env("BREVO_API_KEY"), accept: "application/json" } });
        const a = await r.json().catch(() => ({}));
        out.account = r.ok ? { ok: true, plan: (a.plan || []).map(p => p.type + (p.credits != null ? " (" + p.credits + " credits)" : "")).join(", ") }
                           : { ok: false, error: a.message || "HTTP " + r.status };
        const r2 = await fetch("https://api.brevo.com/v3/senders", { headers: { "api-key": env("BREVO_API_KEY"), accept: "application/json" } });
        const sd = await r2.json().catch(() => ({}));
        const from = env("BREVO_SENDER_EMAIL").toLowerCase();
        const match = (sd.senders || []).find(x => (x.email || "").toLowerCase() === from);
        out.sender = r2.ok ? { found: !!match, active: match ? !!match.active : false } : { error: sd.message || "HTTP " + r2.status };
      } catch (e) { out.account = { ok: false, error: e.message }; }
      if (body.send) {
        try { await sendMail({ to: who, subject: "FeedGuard mail test", html: mailShell("Mail test", "<p>If you can read this, FeedGuard email works.</p>") }); out.test = { ok: true, to: who }; }
        catch (e) { out.test = { ok: false, error: e.message }; }
      }
    }
    return json(200, { ok: true, ...out });
  }
  if (path === "/admin/broadcast" && method === "POST") {
    const subject = clean(body.subject, 150), text = clean(body.text, 5000);
    if (!subject || text.length < 5) return json(400, { error: "Add a subject and a message." });
    const to = [];
    for (const k of await list("acct/")) { const a = await get(k); if (a && !a.revoked) to.push(a.email); }
    if (body.test) to.splice(0, to.length, who);
    let sent = 0, failed = [];
    for (const e of to) {
      try { await sendMail({ to: e, subject, replyTo: env("FEEDGUARD_SUPPORT_EMAIL") || undefined,
        html: mailShell(subject, `<div style="white-space:pre-wrap">${esc(text)}</div>`) }); sent++; }
      catch (err) { failed.push(e + ": " + err.message); if (failed.length > 3) break; }
    }
    return json(200, { ok: true, sent, failed, total: to.length });
  }
  if (path === "/admin/devices/config" && method === "POST") {
    const d = await get("dev/" + clean(body.id, 12)); if (!d) return json(404, { error: "No such probe." });
    if (!applyConfig(d, body.config)) return json(400, { error: "Red limits must be higher than amber limits." });
    await set("dev/" + d.id, d); return json(200, { ok: true, device: publicDev(d) });
  }
  /* co-operatives: the admin makes one and lists its staff; staff then sign in with their own email */
  if (path === "/admin/orgs" && method === "GET") return json(200, { ok: true, orgs: (await all("org/")).sort((a, b) => a.name.localeCompare(b.name)) });
  if (path === "/admin/orgs" && method === "POST") {
    const old = body.id ? await get("org/" + clean(body.id, 24)) : null, name = clean(body.name, 80) || old?.name;
    if (body.id && !old) return json(404, { error: "No such co-op." }); if (!name) return json(400, { error: "Give the co-op a name." });
    const staff = [...new Set((Array.isArray(body.staff) ? body.staff : old?.staff || []).map(e => clean(e, 254).toLowerCase()).filter(isEmail))].slice(0, 200), o = { id: old?.id || now().toString(36) + rand(3), name, staff, created: old?.created || now() };
    for (const e of staff) { const x = await get("staff/" + e); if (x && x.org !== o.id) return json(409, { error: e + " is already in another co-op." }); }
    for (const e of old?.staff || []) if (!staff.includes(e)) await del("staff/" + e);
    for (const e of staff) await set("staff/" + e, { org: o.id }); await set("org/" + o.id, o); return json(200, { ok: true, org: o });
  }
  if (path === "/admin/orgs/delete" && method === "POST") { const o = await get("org/" + clean(body.id, 24)); if (!o) return json(404, { error: "No such co-op." }); for (const e of o.staff) await del("staff/" + e); await del("org/" + o.id); return json(200, { ok: true }); }
  if (path === "/admin/alerts" && method === "GET") {
    const out = []; for (const k of await list("alert/")) for (const a of (await get(k)) || []) if (a.kind === "state") out.push({ ...a, owner: k.slice(6) });
    return json(200, { ok: true, alerts: out.sort((a, b) => b.t - a.t).slice(0, 300) });
  }
  if (path === "/admin/map" && method === "GET") return json(200, { ok: true, map: await villageMap(), mod: (await get("sys/mapmod")) || { hide: [], alias: {} }, opted_in: (await all("acct/")).filter(a => a.map_opt_in).length });
  if (path === "/admin/map" && method === "POST") {
    const alias = {}; for (const [a, b] of Object.entries(body.alias || {}).slice(0, 500)) if (norm(a) && norm(b) && norm(a) !== norm(b)) alias[norm(a)] = norm(b);
    const mod = { hide: (Array.isArray(body.hide) ? body.hide : []).map(norm).filter(Boolean).slice(0, 500), alias }; await set("sys/mapmod", mod); await del("sys/map"); return json(200, { ok: true, mod, map: await villageMap() });
  }
  if (path === "/admin/tickets" && method === "GET") {
    const out = []; for (const k of await list("ticket/")) { const x = await get(k); if (x) out.push(x); }
    out.sort((a, b) => b.t - a.t); return json(200, { ok: true, tickets: out });
  }
  if (path === "/admin/tickets/reply" && method === "POST") {
    const t = await get("ticket/" + clean(body.id, 20)); if (!t) return json(404, { error: "No such ticket." });
    const text = clean(body.text, 5000);
    if (text) {
      await sendMail({ to: t.email, replyTo: env("FEEDGUARD_SUPPORT_EMAIL") || undefined, subject: `Re: [FeedGuard ${t.id}] ${t.topic}`,
        html: mailShell("Reply from FeedGuard support", `<div style="white-space:pre-wrap">${esc(text)}</div><hr style="border:0;border-top:1px solid #f2dfb8"><p style="color:#7a6a48;font-size:12px">Your message:</p><div style="white-space:pre-wrap;color:#7a6a48;font-size:12px">${esc(t.message)}</div>`) });
      t.replies.push({ t: now(), by: who, text });
    }
    if (body.status) t.status = body.status === "closed" ? "closed" : "open";
    await set("ticket/" + t.id, t); return json(200, { ok: true, ticket: t });
  }
  if (path === "/admin/audit" && method === "GET") {
    const keys = (await list("audit/")).sort().slice(-300).reverse();
    const out = []; for (const k of keys) { const x = await get(k); if (x) out.push(x); }
    return json(200, { ok: true, audit: out });
  }
  if (path === "/admin/admins") {
    if (method === "GET") return json(200, { ok: true, owner_is_you: role === "owner", fixed: fixedAdmins(), admins: (await get("sys/admins")) || [] });
    if (role !== "owner") return json(403, { error: "Only the owner can change administrators." });
    const e = clean(body.email, 254).toLowerCase(); if (!isEmail(e)) return json(400, { error: "Invalid email." });
    let a = (await get("sys/admins")) || [];
    a = a.filter(x => x.email !== e);
    if (!body.remove) a.push({ email: e, role: "admin", added: now(), by: who });
    await set("sys/admins", a); return json(200, { ok: true, admins: a });
  }

  /* Invites: email someone to use the FeedGuard app (optionally with a fresh kit code),
     or to help run the admin portal (owner only). */
  if (path === "/admin/invites" && method === "GET") {
    const out = []; for (const k of await list("invite/")) { const x = await get(k); if (x) out.push(x); }
    out.sort((a, b) => b.t - a.t); return json(200, { ok: true, invites: out, owner: role === "owner" });
  }
  if (path === "/admin/invites" && method === "POST") {
    const email = clean(body.email, 254).toLowerCase(), name = clean(body.name, 80);
    const kind = body.kind === "admin" ? "admin" : body.kind === "both" ? "both" : "app";
    const note = clean(body.message, 1500);
    if (!isEmail(email)) return json(400, { error: "Enter a valid email address." });
    if (kind !== "app" && role !== "owner") return json(403, { error: "Only the owner can invite administrators." });
    let kitCode = null;
    if (kind !== "admin" && body.kit) {
      const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      const c = Array.from(crypto.getRandomValues(new Uint8Array(12)), b => A[b % A.length]).join("");
      kitCode = "FG-" + c.slice(0, 4) + "-" + c.slice(4, 8) + "-" + c.slice(8, 12);
      await set("kit/" + await sha256("fgkit:FG" + c), { label: "Invite: " + email, slots: Math.min(20, Math.max(1, +body.slots || PAIR_SLOTS_DEFAULT)), created: now(), by: who });
    }
    if (kind !== "app") {
      let a = (await get("sys/admins")) || [];
      if (!a.find(x => x.email === email)) a.push({ email, role: "admin", added: now(), by: who, invited: true });
      await set("sys/admins", a);
    }
    const first = name ? esc(name.split(" ")[0]) : "there";
    const appPart = kind !== "admin" ? `<p><b>Get the FeedGuard app</b> for Windows, Mac, Android or iPhone, then sign in with this email address (${esc(email)}) — we'll email you a 6-digit code each time.</p>
<p>${mailButton("https://feedguard-khetlabs.netlify.app/download/", "Download FeedGuard", "primary")}</p>
${kitCode ? `<p>Your kit activation code (Account → Activate kit):</p><p style="font:600 20px ui-monospace,Menlo,Consolas,monospace;letter-spacing:3px;color:${MAIL_BRAND.accent}">${kitCode}</p>` : ""}
<p>New to FeedGuard? <a href="https://feedguard-khetlabs.netlify.app/app/sim/">See the live simulation</a> or watch the <a href="https://feedguard-khetlabs.netlify.app/media/feedguard-setup.mp4">setup video</a>.</p>` : "";
    const adminPart = kind !== "app" ? `<p><b>You've been made a FeedGuard administrator.</b> Open the admin portal and sign in with this email address (${esc(email)}):</p>
<p>${mailButton("https://feedguard-khetlabs.netlify.app/admin/", "Open the admin portal", "secondary")}</p>` : "";
    try {
      await sendMail({ to: email, replyTo: who, subject: kind === "app" ? "You're invited to FeedGuard" : kind === "admin" ? "You're invited to the FeedGuard admin portal" : "You're invited to FeedGuard and its admin portal",
        html: mailShell("You're invited to FeedGuard", `<p>Hi ${first},</p><p>${esc(who)} invited you to FeedGuard — a probe for cattle-feed sacks that warns you before mouldy feed reaches your animals.</p>
${note ? `${mailQuote(esc(note))}` : ""}${appPart}${adminPart}`) });
    } catch (e) { return json(502, { error: "Could not send the invite: " + e.message }); }
    const id = Date.now().toString(36) + rand(3);
    const rec = { id, email, name, kind, kit: kitCode ? kitCode.slice(0, 7) + "-…" : null, t: now(), by: who, sends: 1 };
    await set("invite/" + id, rec);
    return json(200, { ok: true, invite: rec, kit_code: kitCode });
  }
  if (path === "/admin/invites/resend" && method === "POST") {
    const x = await get("invite/" + clean(body.id, 20)); if (!x) return json(404, { error: "No such invite." });
    try { await sendMail({ to: x.email, replyTo: who, subject: "Reminder: you're invited to FeedGuard",
      html: mailShell("A reminder from FeedGuard", `<p>Hi ${esc(x.name ? x.name.split(" ")[0] : "there")},</p><p>Just a reminder that ${esc(x.by)} invited you to FeedGuard.</p>
${x.kind !== "admin" ? `<p><a href="https://feedguard-khetlabs.netlify.app/download/">Download the FeedGuard app</a> and sign in with ${esc(x.email)}.</p>` : ""}
${x.kind !== "app" ? `<p><a href="https://feedguard-khetlabs.netlify.app/admin/">Open the admin portal</a> and sign in with ${esc(x.email)}.</p>` : ""}`) }); }
    catch (e) { return json(502, { error: "Could not send: " + e.message }); }
    x.sends = (x.sends || 1) + 1; x.last = now(); await set("invite/" + x.id, x);
    return json(200, { ok: true, invite: x });
  }
  if (path === "/admin/invites/delete" && method === "POST") { await del("invite/" + clean(body.id, 20)); return json(200, { ok: true }); }
  if (path === "/admin/signout" && method === "POST") { await del("sess/" + s.tokHash); return json(200, { ok: true }); }
  return json(404, { error: "Not found", path });
}

// The route is declared by the loader (api.mjs), which runs this file.
export const LOADER_COMPAT = 1;
