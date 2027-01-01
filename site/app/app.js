/* FeedGuard farmer app: one page for the website, the phone app (WebView) and the desktop app.
   Routes live in the hash (#/sack/<id> …). Text is plain English; /assets/i18n.js swaps whole sentences,
   so user content is wrapped in data-no-tr by U(). API: docs/CONTRACT.md. */
import { icon, stateIcon, stateChip, STATE_WORD, STATE_ADVICE } from "/assets/icons.js";
import { Probe, bleSupported } from "./ble.js";
import { drawChart, co2Options, hm } from "./chart.js";
import { sackArt } from "./art.js";
import { RISK_DEFAULT } from "./sim/risk.js";

const VERSION = "1.0.0", NATIVE = window.__fgNativeInfo || null, DESKTOP = window.fgDesktop || null;
const PLATFORM = NATIVE?.platform || (DESKTOP ? "desktop" : "web"), RUNNING = NATIVE?.version || DESKTOP?.version || VERSION;
const root = document.getElementById("root");
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const U = s => `<span data-no-tr>${esc(s)}</span>`;
const T = s => window.fgI18n ? fgI18n.t(s) : s;
const locale = () => window.fgI18n?.locale || "en-IN";
const secs = t => t > 1e12 ? t / 1000 : t;
const when = t => U(new Date(secs(t) * 1000).toLocaleString(locale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }));
const date = d => U(new Date(d).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" }));
const ago = t => { if (!t) return "Never"; const s = Date.now() / 1000 - secs(t); return s < 90 ? "Just now" : s < 5400 ? `${Math.round(s / 60)} min ago` : s < 129600 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} days ago`; };
const post = m => NATIVE && window.ReactNativeWebView?.postMessage(JSON.stringify(m));
const FEEDS = { pellets: "Cattle feed pellets", cottonseed_cake: "Cottonseed cake", maize: "Maize", groundnut_cake: "Groundnut cake", mixed: "Mixed ration", chaff: "Chaff", other: "Other feed" };
const opts = (o, v) => Object.entries(o).map(([k, t]) => `<option value="${k}"${k === String(v) ? " selected" : ""}>${t}</option>`).join("");

/* ---------- storage, API, offline copy ---------- */
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem("fg." + k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem("fg." + k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { localStorage.removeItem("fg." + k); }
};
let session = store.get("session"), me = store.get("me"), unread = 0, latest = null, tick = 0;
const clearSaved = () => Object.keys(localStorage).filter(k => k.startsWith("fg.saved.")).forEach(k => localStorage.removeItem(k));
const saveKey = p => `saved.${me?.email}.${p}`;
function savePage(path, j) {
  const v = { t: Date.now(), j };
  if (!store.set(saveKey(path), v)) { clearSaved(); store.set(saveKey(path), v); }      // storage full: keep the newest page
}
async function raw(path, opt = {}) {
  try { return await fetch((NATIVE?.apiBase || DESKTOP?.apiBase || "") + "/api" + path, { ...opt, headers: { "x-fg-client": PLATFORM + "/" + RUNNING, ...(session ? { authorization: "Bearer " + session } : {}), ...(opt.body ? { "content-type": "application/json" } : {}) } }); }
  catch { throw Object.assign(new Error("No internet. Check the connection and try again."), { offline: true }); }
}
async function api(path, body) {
  const r = await raw(path, body ? { method: "POST", body: JSON.stringify(body) } : {}), j = await r.json().catch(() => null);
  if (r.status === 401 && j?.signin && session) { forget(); render(); }
  if (!r.ok || !j) throw Object.assign(new Error(j?.error || "The server did not answer. Try again in a minute."), { offline: r.status >= 500 || !j, data: j || {} });
  return j;
}
/* GET that keeps the last answer on the phone and falls back to it without internet */
async function load(path) {
  try { const j = await api(path); savePage(path, j); return j; }
  catch (e) { const c = e.offline && store.get(saveKey(path)); if (!c) throw e; return { ...c.j, saved: c.t }; }
}
/* The phone app must take itself off the alert list while the session still works. */
const nativeSignout = () => !NATIVE ? null : new Promise(done => { window.__fgSignedOut = done; post({ type: "signout" }); setTimeout(done, 3000); });
function forget() { session = me = null; unread = 0; store.del("session"); store.del("me"); clearSaved(); post({ type: "signout" }); }
function setMe(a) { me = a; store.set("me", a); }

/* ---------- small UI pieces ---------- */
function toast(t) { $$(".toast").forEach(x => x.remove()); const d = document.createElement("div"); d.className = "toast"; d.setAttribute("role", "status"); d.textContent = t; ($("dialog[open]") || document.body).append(d); setTimeout(() => d.remove(), 4000); }
function dialog(title, html, onClose) {
  const d = document.createElement("dialog"); d.className = "dlg"; d.innerHTML = `<button class="x" type="button" aria-label="Close">${icon("x", 24)}</button><h2>${title}</h2><div>${html}</div>`;
  document.body.append(d); d.showModal(); $(".x", d).onclick = () => d.close();
  d.addEventListener("close", () => { d.remove(); onClose?.(); }); return d;
}
const ask = (title, text, yes, danger) => new Promise(res => {
  const d = dialog(title, `<p>${text}</p><div class="btns"><button class="btn ${danger ? "danger" : ""}" data-y>${yes}</button><button class="btn ghost" data-n>Cancel</button></div>`, () => res(false));
  $("[data-y]", d).onclick = () => { res(true); d.close(); }; $("[data-n]", d).onclick = () => d.close();
});
/* A form in a dialog. send(values, form) may throw: the message is shown and the dialog stays open. */
function formDialog(title, html, button, send) {
  const d = dialog(title, `<form>${html}<p class="say bad-t" role="alert"></p><button class="btn wide">${button}</button></form>`), f = $("form", d);
  f.onsubmit = async e => { e.preventDefault(); const b = $("button:not([type])", f); b.disabled = true; $(".say", f).textContent = "";
    try { await send(Object.fromEntries(new FormData(f)), f); d.close(); } catch (x) { $(".say", f).textContent = x.message; } b.disabled = false; };
  return d;
}
const field = (label, name, attrs = "", hint = "") => `<div class="field"><label>${label}${hint ? `<span class="hint">${hint}</span>` : ""}<input name="${name}" ${attrs}></label></div>`;
const select = (label, name, options, hint = "") => `<div class="field"><label>${label}${hint ? `<span class="hint">${hint}</span>` : ""}<select name="${name}">${options}</select></label></div>`;
const tickBox = (label, attrs, hint = "") => `<label class="tick"><input type="checkbox" ${attrs}><span>${label}${hint ? `<span class="hint">${hint}</span>` : ""}</span></label>`;
const empty = (art, title, text, btns = "") => `<div class="empty">${art}<b>${title}</b><p>${text}</p><div class="btns">${btns}</div></div>`;
const head = (title, sub = "", right = "", back = "") => `<div class="head">${back ? `<a class="back" href="${back}" aria-label="Back">${icon("arrow-left", 24)}</a>` : ""}<div><h1>${title}</h1>${sub ? `<div class="sub">${sub}</div>` : ""}</div>${right}</div>`;
const btn = (act, ic, text, cls = "", data = "") => `<button type="button" class="btn ${cls}" data-a="${act}" ${data}>${ic ? icon(ic, 22) : ""}<span>${text}</span></button>`;
const battery = b => b == null ? "" : `<span class="${b <= 15 ? "bad-t" : ""}">${icon(b <= 30 ? "battery-low" : "battery", 20)}<span>${b <= 15 ? `Charge the probe: ${b}%` : `Battery ${b}%`}</span></span>`;
const offline = d => d?.offline_since ? `<span class="warn-t">${icon("wifi-off", 20)}<span>No news from the probe since <b data-no-tr>${when(d.offline_since)}</b></span></span>` : "";
const copy = async t => { try { await navigator.clipboard.writeText(t); } catch { const a = document.createElement("textarea"); a.value = t; ($("dialog[open]") || document.body).append(a); a.select(); document.execCommand("copy"); a.remove(); } toast("Copied"); };
const wa = text => `https://wa.me/?text=${encodeURIComponent(text)}`;
const waBtn = (text, label) => `<a class="btn wa" target="_blank" rel="noopener" href="${esc(wa(text))}">${icon("message", 22)}<span>${label}</span></a>`;
async function download(path, name, mime) {
  const r = await raw(path); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "The download failed. Try again.");
  const blob = await r.blob();
  if (NATIVE) return new Promise(res => { const f = new FileReader(); f.onload = () => { post({ type: "download", name, base64: f.result.split(",")[1], mime }); res(); }; f.readAsDataURL(blob); });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

/* ---------- Bluetooth: every job is the same dialog ---------- */
const WAKE = "Press the button on the probe once. Its Bluetooth stays on for 90 seconds.";
function bleDialog({ title, intro = WAKE, form = "", button = "Connect", id, run, done = "Done", cancel }) {
  const s = bleSupported(); let p = null, ended = false;
  const d = dialog(title, s.ok ? `<form><p>${intro}</p>${form}<div class="say" role="status"></div><div class="bar hide"><i style="width:0"></i></div><button class="btn wide">${icon("bluetooth", 22)}<span>${button}</span></button></form>`
    : `<p class="notice warn">${icon("info", 22)}<span>${s.why}</span></p>`, async () => { if (p && !ended && cancel) await cancel(p).catch(() => {}); p?.disconnect(); });
  if (!s.ok) return;
  const f = $("form", d), b = $("form>button", d), out = $(".say", d), bar = $(".bar", d);
  const say = (t, part) => { out.className = "say"; out.textContent = t; if (part != null) { bar.classList.remove("hide"); bar.firstChild.style.width = part * 100 + "%"; } };
  f.onsubmit = async e => { e.preventDefault(); b.disabled = true; p = new Probe(); say("Looking for the probe…");
    try {
      const v = Object.fromEntries(new FormData(f)), info = await p.connect();
      if (id && info.id !== id) throw new Error("This is a different probe. Choose the right one and try again.");
      const end = await run(p, info, say, v, out); ended = true; say(end || done); b.remove(); p.disconnect(); render(true);
      f.insertAdjacentHTML("beforeend", `<button type="button" class="btn wide">OK</button>`); $("form>button", d).onclick = () => d.close();
    } catch (x) { p.disconnect(); out.className = "say bad-t"; out.textContent = x.name === "NotFoundError" ? "No probe was chosen. Press the button on the probe and try again." : x.message; b.disabled = false; }
  };
}
function kitDialog() {
  return new Promise((res, rej) => { let ok = false;
    const d = formDialog("Enter your kit code", field("Kit code", "code", 'required autocomplete="off" autocapitalize="characters" placeholder="FG-XXXX-XXXX-XXXX"', "It is printed on the card in the kit box. You need it only once."), "Turn on my kit",
      async v => { await api("/kit/activate", v); ok = true; toast("Your kit is on"); });
    d.addEventListener("close", () => ok ? res() : rej(new Error("Enter the kit code first. It is on the card in the kit box.")));
  });
}
async function withKit(fn) { try { return await fn(); } catch (e) { if (!e.data?.needs_activation) throw e; await kitDialog(); return fn(); } }

/* ---------- screens: each has load() → data, html(data), optional after(data) ---------- */
const sackCard = s => `<a class="sack s${s.state ?? "n"}" href="#/sack/${s.id}">${stateChip(s.state)}<h3 data-no-tr>${esc(s.name)}</h3><p class="adv">${STATE_ADVICE[s.state ?? "n"]}</p>${nums(s.last)}
  <div class="facts">${s.place ? `<span>${icon("map-pin", 20)}${U(s.place)}</span>` : ""}${battery(s.device?.battery)}${offline(s.device)}${s.last ? `<span>${icon("clock", 20)}<span>Measured <b data-no-tr>${when(s.last[0])}</b></span></span>` : ""}</div></a>`;
const nums = r => r ? `<div class="nums"><div><b data-no-tr>${r[1]}</b><span>CO₂ ppm</span></div><div><b data-no-tr>${Math.round(r[2])}%</b><span>Humidity</span></div><div><b data-no-tr>${Math.round(r[3])} °C</b><span>Temperature</span></div></div>` : "";
const WHY = { 1: "CO₂ is well above the normal level of this sack.", 2: "CO₂ is rising fast.", 4: "The air in the sack is damp and warm. Mould likes that.", 8: "CO₂ is very high.", 16: "CO₂ has been high for a long time." };
const whys = w => Object.entries(WHY).filter(([b]) => w & b).map(([, t]) => `<li>${t}</li>`).join("");
const REASONS = ["Mould seen", "Bad smell", "Red alarm", "Wet feed", "Other reason"];
const TURN = ["Started learning this sack", "Turned green: fine", "Turned amber: use first", "Turned red: do not feed"];
function event(e) {
  const A = { created: ["plus", "Sack added"], probe: ["cpu", "Probe put in this sack"], used: ["check", "Used up"], dried: ["thermometer", "Dried. The probe learns the sack again."], discarded: ["trash", "Thrown away"], moved: ["package", "Moved to a new place"], note: ["message", "Note"], visit: ["users", "Note from the dairy"],
    alert: ["bell", e.quiet ? "Alert kept until the quiet hours end" : e.level === "red" ? "Red alert sent" : "Amber alert sent"] };
  const [ic, text] = A[e.kind] || [null, TURN[e.state]], more = [e.kind === "probe" || e.kind === "visit" ? e.name : "", e.text].filter(Boolean);
  return `<li class="${e.kind === "state" ? "st" + e.state : ""}">${ic ? icon(ic, 26) : stateIcon(e.state)}<div><b>${text}</b>${e.reason ? `<div>${REASONS.includes(e.reason) ? e.reason : U(e.reason)}</div>` : ""}${more.map(m => `<div>${U(m)}</div>`).join("")}<time>${when(e.t)}</time></div></li>`;
}
let days = 7;

const views = {
  home: { tab: "", live: true, load: () => load("/home"),
    html: d => { unread = d.unread;
      const g = [["Keep these away from animals", d.sacks.filter(s => s.state === 3)], ["Use these sacks first", d.sacks.filter(s => s.state === 2)], ["Other sacks", d.sacks.filter(s => !(s.state >= 2))]].filter(x => x[1].length);
      return head("My sacks", d.saved ? "" : `Updated ${hm(secs(d.updated))}`, d.sacks.length ? btn("addSack", "plus", "Add a sack") : "") +
        (d.sacks.length ? g.map(([t, l]) => `<h2 class="group">${g.length > 1 || l[0].state >= 2 ? t : "All sacks"}</h2><div class="sacks">${l.map(sackCard).join("")}</div>`).join("")
          : `<div class="card">${empty(sackArt(1, 130), "No sacks yet", "Add a feed sack, then put a probe in it. FeedGuard tells you which sack to use first.", btn("addSack", "plus", "Add a sack") + `<a class="btn ghost" href="/app/sim/">${icon("play", 22)}<span>No probe? See the simulator</span></a>`)}</div>`) +
        `<p style="margin-top:22px"><a class="btn ghost" href="#/closed">${icon("list", 22)}<span>Used and thrown-away sacks</span></a></p>`; } },

  closed: { tab: "", load: () => load("/sacks?status=all"), html: d => { const l = d.sacks.filter(s => s.status !== "open").sort((a, b) => b.closed - a.closed);
    return head("Used and thrown-away sacks", "", "", "#/") + `<div class="card">${l.map(s => `<a class="rowl" href="#/sack/${s.id}">${icon(s.status === "used" ? "check" : "trash", 24)}<span class="grow"><b data-no-tr>${esc(s.name)}</b><br><span class="muted">${s.status === "used" ? "Used up" : "Thrown away"}</span></span><span class="muted">${when(s.closed)}</span></a>`).join("") || "<p>Nothing here yet.</p>"}</div>`; } },

  sack: { tab: "", live: true, load: id => load(`/sacks/${id}?days=${days}`),
    html: d => { const s = d.sack, open = s.status === "open", st = s.state, v = s.device, D = `data-id="${s.id}"`;
      return head(U(s.name), FEEDS[s.feed], "", "#/") + `<div class="cols"><div>
      <section class="card o3"><div class="seg" role="group" aria-label="Time shown">${[1, 7, 30].map(n => `<button data-a="days" data-n="${n}" class="${n === days ? "on" : ""}" aria-pressed="${n === days}">${n === 1 ? "1 day" : n + " days"}</button>`).join("")}</div>
        <div class="ch" style="margin-top:14px"><h3>CO₂ (ppm)</h3><div class="plot" id="c1"></div>${d.baseline ? `<div class="key"><span><i></i><span>Normal for this sack</span></span>${d.rows.some(r => r[6] & 2) ? `<span><i class="mv"></i><span>Probe put in</span></span>` : ""}</div>` : ""}</div>
        <div class="ch"><h3>Humidity (%)</h3><div class="plot" id="c2"></div></div><div class="ch"><h3>Temperature (°C)</h3><div class="plot" id="c3"></div></div>
        ${daily(d.rows)}</section></div><div>
      <section class="now s${st ?? "n"} o1">${open ? stateChip(st) : `<span class="st">${icon("check-circle", 40)}<span>${s.status === "used" ? "Used up" : "Thrown away"}</span></span>`}
        ${open ? `<p class="adv">${STATE_ADVICE[st ?? "n"]}</p>` : s.reason ? `<p class="adv">${REASONS.includes(s.reason) ? s.reason : U(s.reason)}</p>` : ""}
        ${open && st >= 2 && whys(s.why) ? `<h3>Why?</h3><ul class="why">${whys(s.why)}</ul>` : ""}${open && st === 0 && s.learn_until ? `<p>Learning ends <b data-no-tr>${when(s.learn_until)}</b></p>` : ""}
        ${nums(s.last)}<div class="facts">${s.last ? `<span>${icon("clock", 20)}<span>Measured <b data-no-tr>${when(s.last[0])}</b></span></span>` : ""}${v ? `<a href="#/probe/${v.id}">${U(v.name)}</a>` : ""}${battery(v?.battery)}${offline(v)}</div>
        ${open && d.share_text ? `<div class="btns" style="margin-top:14px">${waBtn(d.share_text, "Share on WhatsApp")}</div>` : ""}
        ${open && !v ? `<div class="btns" style="margin-top:14px">${btn("putProbe", "cpu", "Put a probe in this sack", "", D)}</div>` : ""}</section>
      ${open ? `<section class="card o2"><h2>What did you do?</h2><div class="do">${[["used", "check", "Used up"], ["dried", "thermometer", "Dried in the sun"], ["discarded", "trash", "Thrown away"], ["moved", "package", "Moved the sack"]].filter(x => !(st === 3 && x[0] === "dried")).sort((x, y) => st === 3 ? (y[0] === "discarded") - (x[0] === "discarded") : 0).map(([a, i, t]) => btn("act", i, t, st === 3 && a === "discarded" ? "" : "ghost", `${D} data-k="${a}" data-state="${st}" ${v ? "data-probe" : ""}`)).join("")}${v ? btn("moveProbe", "cpu", "Move the probe", "ghost", `data-id="${v.id}"`) : ""}${btn("act", "message", "Add a note", "ghost", `${D} data-k="note"`)}${btn("editSack", "sliders", "Change details", "ghost", D)}</div></section>` : ""}
      <section class="card o4"><h2>About this sack</h2><div class="kv" style="font-size:16px">${[["Feed", FEEDS[s.feed]], ["Supplier", s.supplier && U(s.supplier)], ["Batch", s.batch && U(s.batch)], ["Place", s.place && U(s.place)], ["Bought", s.bought && date(s.bought)], ["Opened", s.opened && date(s.opened)], ["Weight", s.kg && `${s.kg} kg`]].filter(x => x[1]).map(([a, b]) => `<b>${a}</b><span>${b}</span>`).join("")}</div>
        <p style="margin:14px 0 0"><a class="btn ghost" href="#/log?sack=${s.id}">${icon("file-down", 22)}<span>Log of this sack</span></a></p>${open ? "" : `<p style="margin:10px 0 0">${btn("delSack", "trash", "Delete this sack", "danger", D)}</p>`}</section>
      <section class="card o4"><h2>History</h2><ul class="tl">${d.timeline.slice(0, 40).map(event).join("")}</ul></section></div></div>`; },
    after: d => { cur = d.sack; const now = Math.floor(Date.now() / 1000), to = Math.max(now, d.rows.at(-1)?.[0] || 0), from = Math.max(to - days * 86400, Math.min(d.rows[0]?.[0] || 0, to - 21600)), L = d.limits, marks = d.rows.filter(r => r[6] & 2).map(r => r[0]);
      const paint = () => { if (!$("#c1")) return; const base = { rows: d.rows, from, to, marks, gap: 3 * L.read_interval_s + 3600 };
        drawChart($("#c1"), { ...base, col: 1, unit: "ppm", title: "CO₂ (ppm)", start: marks.at(-1), ...co2Options(d.baseline, L) });
        drawChart($("#c2"), { ...base, col: 2, unit: "%", min: 10, height: 170, title: "Humidity (%)", lines: [{ at: L.damp_rh, text: `Damp above ${L.damp_rh}%`, cls: "amber" }] });
        drawChart($("#c3"), { ...base, col: 3, unit: "°C", digits: 1, min: 5, height: 170, title: "Temperature (°C)", lines: [{ at: L.damp_temp_c, text: `Warm enough for mould above ${L.damp_temp_c} °C`, cls: "" }] }); };
      paint(); window.onresize = paint; } },

  probes: { tab: "probes", live: true, load: () => load("/devices"), html: d => head("Probes", "", btn("addProbe", "plus", "Add a probe")) +
    (d.slots ? "" : `<div class="notice info">${icon("key", 22)}<div class="grow"><p style="margin:0 0 10px">Have a new kit? Turn it on with the code in the box.</p>${btn("kit", "key", "Enter kit code", "ghost")}</div></div>`) +
    (d.devices.length ? `<div class="sacks">${d.devices.map(v => `<a class="sack" href="#/probe/${v.id}"><h3 style="margin-top:0" data-no-tr>${esc(v.name)}</h3>${v.virtual ? `<span class="pill info">Simulated</span>` : ""}<div class="facts">${battery(v.battery)}<span>${icon("clock", 20)}<span>Last seen: <b>${ago(v.last_seen)}</b></span></span>${offline(v)}${v.sack ? "" : `<span class="warn-t">${icon("package", 20)}<span>Not in a sack</span></span>`}</div></a>`).join("")}</div>`
      : `<div class="card">${empty(sackArt(0, 130), "No probes yet", "A probe goes into the sack and watches it day and night.", `<a class="btn ghost" href="/app/sim/">${icon("play", 22)}<span>No probe? See the simulator</span></a>`)}</div>`) },

  probe: { tab: "probes", live: true, load: async id => ({ ...(await load("/devices/" + id)), home: await load("/home").catch(() => ({ sacks: [] })), fw: (await api("/firmware/latest").catch(() => ({}))).firmware }),
    html: ({ device: v, home, fw }) => { const s = home.sacks.find(x => x.id === v.sack), D = `data-id="${v.id}"`, newer = fw && v.fw && cmp(fw.version, v.fw) > 0;
      return head(U(v.name), v.virtual ? "Simulated probe" : "", "", "#/probes") + `<div class="cols"><div><section class="card o1"><div class="kv" style="font-size:17px">
        <b>In the sack</b><span>${s ? `<a href="#/sack/${s.id}">${U(s.name)}</a>` : "Not in a sack"}</span><b>Battery</b><span class="${v.low_battery ? "bad-t" : ""}">${v.battery == null ? "Not known yet" : v.low_battery ? `${v.battery}%: charge it now` : `${v.battery}%`}</span>
        <b>Last seen</b><span>${ago(v.last_seen)}</span><b>Readings saved</b><span data-no-tr>${v.rows}</span><b>Firmware</b><span>${v.fw ? U(v.fw) : "Not known yet"}</span></div>
        ${v.offline_since ? `<div class="notice warn" style="margin:14px 0 0">${icon("wifi-off", 22)}<span>This probe has been quiet for a long time. Its light still warns you. Go near it and sync with Bluetooth.</span></div>` : ""}
        ${v.newsack_pending ? `<div class="notice info" style="margin:14px 0 0">${icon("info", 22)}<span>The probe will start learning its new sack at the next sync.</span></div>` : ""}</section>
      <section class="card o2"><h2>Do something</h2><div class="do">${btn("sync", "bluetooth", "Sync with Bluetooth", "", D)}${btn("moveProbe", "package", "Put in a new sack", "ghost", D)}${btn("calibrate", "thermometer", "Fresh-air calibration", "ghost", D)}${btn("wifi", "wifi", "Set Wi-Fi", "ghost", D)}${btn("blink", "zap", "Find it: blink the light", "ghost", D)}${btn("renameProbe", "sliders", "Change the name", "ghost", `${D} data-name="${esc(v.name)}"`)}</div></section>
      <section class="card o3"><h2>Firmware</h2>${v.fw_pending ? `<p>Update to <b data-no-tr>${esc(v.fw_pending.version)}</b> is waiting. The probe fetches it at its next Wi-Fi sync.</p>${btn("otaCancel", "x", "Cancel the update", "ghost", D)}`
        : newer ? `<p>New version <b data-no-tr>${esc(fw.version)}</b></p><p class="muted">${U(fw.notes || "")}</p><div class="btns">${btn("otaWifi", "wifi", "Update over Wi-Fi", "", D)}${btn("otaBle", "bluetooth", "Update over Bluetooth", "ghost", D)}</div>` : `<p style="margin:0">${v.fw ? "This probe has the newest version." : "The version shows here after the first sync."}</p>`}</section></div>
      <div><section class="card o4"><h2>Alarm limits</h2><div class="notice warn">${icon("info", 22)}<span>These limits are starting guesses. They are not yet proven in real sacks, so change them only with care.</span></div>${btn("limits", "sliders", "See and change limits", "ghost wide", D)}</section>
      <section class="card o4"><h2>Remove this probe</h2><p>Your sacks and the log stay. You can add the probe again later.</p>${btn("unpair", "trash", "Remove probe", "danger", D)}</section></div></div>`; },
    after: d => { cur = d; } },

  alerts: { tab: "alerts", live: true, load: () => load("/alerts"), html: d => { unread = d.saved ? d.unread : 0;
    return head("Alerts") + (d.alerts.length ? `<div class="card"><ul class="tl">${d.alerts.map(a => { const st = a.level === "red" ? 3 : a.level === "amber" ? 2 : null, text = st ? TURN[st] : "Note from the dairy";
      return `<li class="${st ? "st" + st : ""}">${st ? stateIcon(st) : icon("users", 26)}<div class="grow"><b>${text}</b> ${a.read ? "" : `<span class="pill info">New</span>`}<div>${a.sack ? `<a href="#/sack/${a.sack}"><b data-no-tr>${esc(a.name)}</b></a>` : U(a.name || "")}</div>${a.text ? `<div>${U(a.text)}</div>` : ""}${st ? `<div>${STATE_ADVICE[st]}</div>` : ""}<time>${when(a.t)}</time></div></li>`; }).join("")}</ul></div>`
      : `<div class="card">${empty("", "No alerts", "When a sack turns amber or red, it shows here and on your phone.")}</div>`); },
    after: d => { if (!d.saved && d.unread) api("/alerts/read", {}).then(() => shellNav()).catch(() => {}); } },

  log: { tab: "log", load: async (_, q) => ({ links: (await load("/log/links")).links, sacks: (await load("/sacks?status=all")).sacks, q }),
    html: d => head("Feed-safety log", "Show your dairy how you look after your feed.") + `<div class="cols"><div><section class="card o1"><form id="logF"><div class="two">${select("Sacks", "sack", `<option value="">All sacks</option>` + d.sacks.map(s => `<option value="${s.id}" data-no-tr${d.q.get("sack") === s.id ? " selected" : ""}>${esc(s.name)}</option>`).join(""))}${select("How far back", "days", opts({ 7: "7 days", 30: "30 days", 90: "90 days", 365: "1 year" }, 90))}</div></form>
      <h3>Save it on this phone or computer</h3><div class="btns">${btn("dl", "file-down", "Download PDF", "", 'data-f="pdf"')}${btn("dl", "file-down", "Download CSV", "ghost", 'data-f="csv"')}</div><p class="muted" style="margin:12px 0 0">The PDF can only print names in English letters. The link shows every language.</p></section>
      <section class="card o2"><h2>Send a link</h2><p>Anyone with the link can read the log, without an account. You can turn it off at any time.</p>${btn("mkLink", "link", "Make a link")}</section></div>
      <div><section class="card o3"><h2>Your links</h2>${d.links.map(l => { const off = l.revoked || l.expires < Date.now(); return `<div class="rowl"><div class="grow"><b>${l.label ? U(l.label) : "All sacks"}</b><div class="muted">${l.revoked ? "Turned off" : off ? "Out of date" : `Works until <b data-no-tr>${when(l.expires)}</b>`}</div></div>${off ? "" : `<div class="btns">${btn("copy", "copy", "Copy", "ghost", `data-t="${esc(l.link)}"`)}${btn("killLink", "x", "Turn off", "danger", `data-id="${l.id}"`)}</div>`}</div>`; }).join("") || "<p>No links yet.</p>"}</section></div></div>
      <div class="notice info" style="margin-top:16px">${icon("info", 22)}<span>FeedGuard is an early warning. It does not measure aflatoxin. Only a lab test does.</span></div>` },

  share: { tab: "share", load: async () => ({ shares: (await load("/shares")).shares, devices: (await load("/devices")).devices }),
    html: d => head("Share with a dairy", "", btn("mkShare", "plus", "Make a code")) + `<div class="notice info">${icon("shield", 22)}<span>The dairy can only look: sack states, readings and the log of the probes you choose. You can stop it at any time.</span></div>` +
      (d.shares.map(s => `<section class="card"><div class="bigcode" data-no-tr>${s.code}</div>${s.label ? `<p><b data-no-tr>${esc(s.label)}</b></p>` : ""}<p>${s.devices === "all" ? "All probes" : s.devices.map(i => U(d.devices.find(v => v.id === i)?.name || i)).join(", ")}</p>
        <p>${s.joined.length ? `<b>Joined:</b> ${s.joined.map(j => U(j.name || "?")).join(", ")}` : "Nobody has joined yet."}</p><div class="btns">${waBtn(shareText(s.code), "Send on WhatsApp")}${btn("copy", "copy", "Copy", "ghost", `data-t="${s.code}"`)}${btn("killShare", "x", "Stop sharing", "danger", `data-id="${s.code}"`)}</div></section>`).join("") || `<div class="card">${empty("", "You are not sharing", "Make a code and give it to your dairy. They type it in the FeedGuard Dairy app.")}</div>`) },

  map: { tab: "map", load: () => load("/map"), html: d => head("Village map", "Where feed turned damp") +
    `<section class="card" style="margin-bottom:14px">${tickBox("Add my farm to the map", `data-c="optin" ${d.opted_in ? "checked" : ""}`, `Only the number of green, amber and red sacks is shown, added up with other farms. A village appears only when at least ${d.min_farms} farms take part. Your name, farm and exact place are never shown.`)}
      <form id="vilF" class="two" style="margin-top:8px"><div>${field("Village", "village", `value="${esc(d.village)}" maxlength="60" autocomplete="address-level3"`)}</div><div class="field"><label>Place on the map<span class="hint">${me?.geo ? "Saved, rounded to about 1 km." : "Optional. Rounded to about 1 km."}</span></label><div class="btns">${NATIVE ? "" : btn("geo", "map-pin", "Use my location", "ghost")}${me?.geo ? btn("geoOff", "x", "Remove", "ghost") : ""}</div></div></form>${btn("saveVillage", "check", "Save village")}</section>
      <div class="map" id="map"></div><div class="cols" style="margin-top:14px"><section class="card o1"><h2>Villages</h2>${areas(d.areas, d.min_farms)}</section><section class="card o2"><h2>Feed suppliers</h2>${areas(d.suppliers, d.min_farms)}<p class="muted" style="margin:12px 0 0">A count is not proof against a supplier. Storage on the farm also makes feed damp.</p></section></div>`,
    after: d => { if (!window.L || !$("#map")) return; const m = L.map("map", { scrollWheelZoom: false }).setView([22.5, 72.5], 6);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 13, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(m);
      const css = getComputedStyle(document.documentElement), pts = d.areas.filter(a => a.pos);
      for (const a of pts) L.circleMarker(a.pos, { radius: 12 + Math.min(18, a.farms), color: "#241c0e", weight: 2, fillOpacity: .75, fillColor: css.getPropertyValue(a.red ? "--s3" : a.amber ? "--s2" : "--s1") }).addTo(m).bindPopup(`<b data-no-tr>${esc(a.name)}</b>${counts(a)}`);
      if (pts.length) m.fitBounds(pts.map(a => a.pos), { padding: [40, 40], maxZoom: 10 }); } },

  settings: { tab: "settings", load: () => load("/me"), html: d => { const a = d.account, s = a.settings, q = s.quiet || {}; if (!d.saved) setMe(a);
    return head("Settings") + `<div class="cols"><div><section class="card o1"><h2>About you</h2><form id="meF">${field("Your name", "name", `value="${esc(a.name)}" maxlength="120" autocomplete="name"`)}${field("Farm name", "org", `value="${esc(a.org)}" maxlength="120"`)}${field("Village", "village", `value="${esc(a.village)}" maxlength="60"`)}${field("Phone number", "phone", `value="${esc(a.phone)}" type="tel" maxlength="20" autocomplete="tel"`, "Shown to a dairy only if you choose that when sharing.")}</form>${btn("saveMe", "check", "Save")}</section>
      <section class="card o2"><h2>Language</h2><select data-lang-picker aria-label="Language"></select></section></div>
      <div><section class="card o3"><h2>Alerts</h2>${tickBox("Alerts on my phone", `data-c="push" ${s.push === false ? "" : "checked"}`, a.phones ? "" : "Needs the FeedGuard phone app.")}${tickBox("Alerts by email", `data-c="alert_email" ${s.alert_email === false ? "" : "checked"}`)}${tickBox("Quiet hours", `data-c="quiet" ${q.on ? "checked" : ""}`, "Amber alerts wait until morning. Red alerts always come.")}
        <div class="two"><div class="field"><label>From<input type="time" id="qf" data-c="quiet" value="${q.from || "22:00"}"></label></div><div class="field"><label>To<input type="time" id="qt" data-c="quiet" value="${q.to || "06:00"}"></label></div></div></section>
      <section class="card o4"><h2>Kit and account</h2><p>${d.slots ? `Your kit is on. It allows ${d.slots} probes.` : "No kit turned on yet."}</p><div class="btns">${btn("kit", "key", "Enter kit code", "ghost")}</div><p style="margin:16px 0 6px">Screen colours</p><button class="btn ghost" data-theme-toggle data-theme-label type="button"></button><p class="link-t" style="margin:16px 0 10px">${U(a.email)}</p><div class="btns">${btn("signout", "logout", "Sign out")}${btn("others", "smartphone", "Sign out other devices", "ghost")}</div><p style="margin:18px 0 6px">Delete my account and everything in it</p><div class="btns">${btn("wipe", "trash", "Delete account", "danger")}</div><p class="muted" style="margin:14px 0 0">Version <span data-no-tr>${esc(RUNNING)}</span></p></section></div></div>`; } },

  help: { tab: "help", load: async () => ({}), html: () => head("Help") + `<div class="cols"><div><section class="card o1"><h2>How to set up a probe</h2><video controls preload="none" playsinline poster="/media/feedguard-setup.jpg" src="/media/feedguard-setup.mp4"></video><div class="btns" style="margin-top:14px">${btn("walk", "play", "Show me the 5 steps")}<a class="btn ghost" href="/app/sim/">${icon("play", 22)}<span>Open the simulator</span></a></div></section>
      <section class="card o2"><h2>What the lights mean</h2>${[1, 2, 3, 0].map(s => `<div class="rowl"><div class="grow">${stateChip(s)}<div>${STATE_ADVICE[s]}</div></div></div>`).join("")}</section></div><div><section class="o3"><h2>Questions</h2>${FAQ.map(([q, a]) => `<details class="card"><summary>${q}</summary><p>${a}</p></details>`).join("")}<p style="margin-top:14px"><a class="btn ghost" href="/support/">${icon("mail", 22)}<span>Ask for help</span></a></p></section></div></div>` },

  more: { tab: "more", load: async () => ({}), html: () => head("More") + `<div class="card">${NAV.filter(n => n[3]).map(([r, ic, t]) => `<a class="rowl" href="#/${r}">${icon(ic, 26)}<b class="grow">${t}</b></a>`).join("")}<a class="rowl" href="/app/sim/">${icon("play", 26)}<b class="grow">Simulator</b></a></div>` }
};
const FAQ = [
  ["Is this an aflatoxin test?", "No. It is an early warning. Mould breathes, so CO₂ and damp rise in the sack before you can see it. Only a lab can measure aflatoxin."],
  ["Can I trust a green light?", "Green means the probe sees nothing unusual. FeedGuard is a student prototype and is not yet proven in a real sack. If the feed looks, smells or feels bad, do not feed it."],
  ["Does it work without internet?", "Yes. The light and the buzzer on the probe work alone. The phone gets the news at the next Wi-Fi or Bluetooth sync."],
  ["My farm has no Wi-Fi", "Open the probe page in this app, press the button on the probe once, and choose Sync with Bluetooth. Do this once a day."],
  ["The buzzer will not stop", "Press the button on the probe once. The buzzer stops for 12 hours. The light stays red."],
  ["How do I dry an amber sack?", "Spread the feed thin on a clean sheet in the sun and turn it. Then press Dried in the sun on the sack page, and the probe learns it again."],
  ["Why must the probe go outside?", "Its CO₂ sensor slowly drifts. Five minutes in fresh air sets it right. Do this every few months."]
];
const areas = (l, min) => l.map(a => `<div class="rowl"><div class="grow"><b data-no-tr>${esc(a.name)}</b><div class="muted">${a.farms} farms</div>${counts(a)}${a.months.length ? `<details class="more"><summary>Month by month</summary><table class="t"><tr><th>Month</th><th>Amber</th><th>Red</th></tr>${a.months.map(m => `<tr><td data-no-tr>${m.month}</td><td>${m.amber}</td><td>${m.red}</td></tr>`).join("")}</table></details>` : ""}</div></div>`).join("") || `<p>Nothing to show yet. It needs at least ${min} farms.</p>`;
const counts = a => `<div class="facts">${[[1, a.green], [2, a.amber], [3, a.red]].map(([s, n]) => `<span class="st${s}">${stateIcon(s, 20)}<b data-no-tr>${n}</b><span>${STATE_WORD[s]}</span></span>`).join("")}</div>`;
const shareText = code => `${T("See the feed safety of my farm in FeedGuard Dairy.")}\n${T("Code")}: ${code}\n${location.origin}/dairy/?code=${code}`;
function daily(rows) {
  const by = {}; for (const r of rows) if (r[1] != null) { const d = new Date(r[0] * 1000); d.setHours(0, 0, 0, 0); const x = by[+d] ||= [0, 0, -99]; for (let i = 0; i < 3; i++) x[i] = Math.max(x[i], r[i + 1] ?? -99); }
  return Object.keys(by).length ? `<details class="more"><summary>Highest numbers each day</summary><div class="scroll"><table class="t"><tr><th>Day</th><th>CO₂ ppm</th><th>Humidity</th><th>Temperature</th></tr>${Object.entries(by).reverse().map(([t, x]) => `<tr data-no-tr><td>${new Date(+t).toLocaleDateString(locale(), { day: "numeric", month: "short" })}</td><td>${x[0]}</td><td>${x[1]}%</td><td>${x[2]} °C</td></tr>`).join("")}</table></div></details>` : "";
}
const cmp = (a, b) => { const x = a.split("."), y = b.split("."); for (let i = 0; i < 3; i++) if ((+x[i] || 0) !== (+y[i] || 0)) return (+x[i] || 0) - (+y[i] || 0); return 0; };

/* ---------- forms used by several screens ---------- */
let cur = null;                                  // data of the sack or probe page on screen
const sackForm = (s = {}) => field("Name or number", "name", `value="${esc(s.name || "")}" maxlength="40" placeholder="${esc(T("Sack 1"))}"`) + select("Feed", "feed", opts(FEEDS, s.feed || "pellets")) + field("Place in the store", "place", `value="${esc(s.place || "")}" maxlength="40"`) +
  `<div class="two">${field("Supplier", "supplier", `value="${esc(s.supplier || "")}" maxlength="60"`)}${field("Batch", "batch", `value="${esc(s.batch || "")}" maxlength="40"`)}${field("Bought on", "bought", `type="date" value="${esc(s.bought || "")}"`)}${field("Opened on", "opened", `type="date" value="${esc(s.opened || "")}"`)}${field("Weight (kg)", "kg", `type="number" inputmode="numeric" min="0" max="2000" value="${s.kg ?? 50}"`)}</div>`;
async function addSack(device) {
  const free = (await api("/devices")).devices.filter(v => !v.sack || v.id === device);
  formDialog("Add a sack", select("Probe", "device", `<option value="">No probe yet</option>` + free.map(v => `<option value="${v.id}" data-no-tr${v.id === (device || free[0]?.id) ? " selected" : ""}>${esc(v.name)}</option>`).join("")) + sackForm(), "Add sack",
    async v => { if (!v.device) delete v.device; const j = await api("/sacks", v); go("sack/" + j.sack.id); if (v.device) tellProbe(v.device); });
}
/* The server tells the probe at its next sync; with Bluetooth it can learn at once. */
function tellProbe(id) { if (id.startsWith("f00d")) return; setTimeout(async () => { if (await ask("Push the probe into the sack", "It starts learning at its next sync. If it has no Wi-Fi, tell it now with Bluetooth.", "Tell it now")) acts.sync(null, { id }); }, 300); }
async function paired(device) { toast("Probe added"); await render(true); if (!device.sack && await ask("Your probe is ready", "Do you want to add the sack it will watch?", "Add a sack")) await addSack(device.id); }

const LIMITS = [["amber_rise_ppm", "Amber: CO₂ above normal (ppm)", "Amber when CO₂ is this much above the normal level of the sack."], ["red_rise_ppm", "Red: CO₂ above normal (ppm)", "Red when CO₂ is this much above the normal level."],
  ["amber_rate_pph", "Amber: CO₂ rising each hour (ppm)", "Amber when CO₂ climbs this fast for 6 hours."], ["amber_abs_ppm", "Amber: highest CO₂ (ppm)", "Always amber above this number."], ["red_abs_ppm", "Red: highest CO₂ (ppm)", "Always red above this number."],
  ["damp_rh", "Damp air (% humidity)", "Mould grows in damp air. Amber when it is damp and warm together."], ["damp_temp_c", "Warm air (°C)", "Used together with damp air."], ["damp_h", "Damp and warm for (hours)", "How long it must last before amber."],
  ["red_sustain_h", "Red after a long rise (hours)", "Red when CO₂ stays clearly high for this long."], ["learn_h", "Learning time (hours)", "How long the probe learns a new sack."], ["buzz_repeat_h", "Buzzer again after (hours)", "How often the buzzer sounds while a sack is red."]];

/* ---------- buttons: data-a="name" ---------- */
const acts = {
  addSack: () => addSack(),
  days: (_, d) => { days = +d.n; return render(true); },
  copy: (_, d) => copy(d.t),
  editSack: (_, d) => formDialog("Change details", sackForm(cur), "Save", async v => { await api("/sacks/" + d.id, v); render(true); }),
  delSack: async (_, d) => { if (await ask("Delete this sack?", "Its history and log are deleted too. This cannot be undone.", "Delete", true)) { await api(`/sacks/${d.id}/delete`, {}); go("closed"); } },
  act: async (_, d) => { const k = d.k, send = b => api(`/sacks/${d.id}/action`, { action: k, ...b }).then(() => { toast("Saved"); render(true); });
    if (k === "used") { if (d.state === "3" ? await ask("This sack is red", "Do not feed it to animals. If you threw it away, press Cancel and choose Thrown away.", "It was used up", true) : await ask("Is the sack used up?", "It leaves your list. The log is kept.", "Yes, used up")) return send({}); return; }
    if (k === "dried") { if (await ask("Is the feed dry again?", "Put the probe back in the sack. It learns the sack again for about 24 hours.", "Yes, it is dry")) { await send({}); if ("probe" in d) tellProbe(cur.device.id); } return; }
    if (k === "discarded") return formDialog("Thrown away", select("Why?", "reason", REASONS.map(r => `<option value="${r}">${r}</option>`).join("")) + field("More words", "text", 'maxlength="200"') + `<p class="muted">Keep bad feed away from all animals, also hens and dogs.</p>`, "Save", send);
    if (k === "moved") return formDialog("Where is the sack now?", field("Place in the store", "place", 'maxlength="40" required'), "Save", v => send({ ...v, text: v.place }));
    return formDialog("Add a note", `<div class="field"><label>Note<textarea name="text" rows="4" maxlength="300" required></textarea></label></div>`, "Save", send); },
  putProbe: async (_, d) => { const l = (await api("/devices")).devices; if (!l.length) return go("probes");
    formDialog("Put a probe in this sack", select("Probe", "device", l.map(v => `<option value="${v.id}" data-no-tr>${esc(v.name)}</option>`).join("")), "Save", async v => { await api(`/sacks/${d.id}/probe`, v); render(true); tellProbe(v.device); }); },
  moveProbe: async (_, d) => { const l = (await api("/sacks")).sacks.filter(s => s.device?.id !== d.id);
    formDialog("Which sack is the probe in now?", select("Sack", "sack", `<option value="">A new sack</option>` + l.map(s => `<option value="${s.id}" data-no-tr>${esc(s.name)}</option>`).join("")), "Next", async v => { if (!v.sack) { setTimeout(() => addSack(d.id)); return; } await api(`/sacks/${v.sack}/probe`, { device: d.id }); go("sack/" + v.sack); tellProbe(d.id); }); },

  kit: () => kitDialog().then(() => render(true), () => {}),
  addProbe: () => { const d = dialog("Add a probe", `<p>Hold the button on the probe for 2 seconds, then let go. The light blinks blue.</p><div class="btns" style="flex-direction:column">${btn("", "bluetooth", "With Bluetooth", "wide", "data-x=ble")}${btn("", "wifi", "With a 6-digit Wi-Fi code", "ghost wide", "data-x=code")}</div><p class="muted" style="margin-top:14px">Use the code on an iPhone without the FeedGuard app.</p>`);
    $("[data-x=ble]", d).onclick = () => { d.close(); acts.pairBle(); }; $("[data-x=code]", d).onclick = () => { d.close(); acts.pairCode(); }; },
  pairBle: () => bleDialog({ title: "Add with Bluetooth", intro: "Hold the button on the probe for 2 seconds, then let go. Choose FeedGuard in the list.", form: field("Name for the probe", "name", `maxlength="40" placeholder="${esc(T("Probe 1"))}"`) + `<details class="more"><summary>Farm Wi-Fi (if you have it)</summary>${field("Wi-Fi name", "ssid", 'maxlength="32" autocomplete="off"')}${field("Wi-Fi password", "pass", 'type="password" maxlength="63" autocomplete="off"', "It goes only to the probe, never to our server.")}</details>`,
    run: async (p, info, say, v) => { say("Adding the probe…"); const i = await p.pairInfo(), r = await withKit(() => api("/devices/pair", { device_id: i.id, token: i.token, fw: i.fw, hw: i.hw, name: v.name }));
      let end = "Your probe is added."; if (v.ssid) { say("Testing the Wi-Fi…"); try { await p.setWifi(v.ssid, v.pass); await p.testWifi(); } catch { end = "Your probe is added, but it could not join the Wi-Fi. Check the name and password, then choose Set Wi-Fi on the probe page."; } }
      $("dialog[open]")?.addEventListener("close", () => paired(r.device)); return end; } }),
  pairCode: () => formDialog("Add with a Wi-Fi code", `<ol style="padding-inline-start:22px"><li>In the Wi-Fi list of your phone, join <b data-no-tr>FeedGuard-XXXX</b>. The password is <b data-no-tr>feedguard</b>.</li><li>A page opens. Type your farm Wi-Fi name and password there.</li><li>Wait for Connected. Then type the 6-digit code here.</li></ol>` + field("6-digit code", "code", 'class="code-input" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" required autocomplete="off"') + field("Name for the probe", "name", 'maxlength="40"'), "Add probe",
    async v => { const r = await withKit(() => api("/devices/pair-code", v)); setTimeout(() => paired(r.device)); }),
  sync: (_, d) => bleDialog({ title: "Sync with Bluetooth", id: d.id, button: "Sync now", run: async (p, _i, say) => { say("Copying the readings…"); const r = await p.sync(api, n => say(`${n} readings copied`)); return `Done. ${r.rows} readings copied.`; } }),
  blink: (_, d) => bleDialog({ title: "Blink the light", id: d.id, run: async p => { await p.identify(); return "The light is blinking now."; } }),
  wifi: (_, d) => bleDialog({ title: "Set Wi-Fi", id: d.id, button: "Save on the probe", form: field("Wi-Fi name", "ssid", 'maxlength="32" required autocomplete="off"') + field("Wi-Fi password", "pass", 'type="password" maxlength="63" autocomplete="off"', "It goes only to the probe, never to our server.") + select("Save as", "slot", opts({ 0: "Wi-Fi 1", 1: "Wi-Fi 2", 2: "Wi-Fi 3", 3: "Wi-Fi 4" }, 0), "The probe remembers 4 networks, for example the farm and your phone hotspot."),
    run: async (p, _i, say, v) => { await p.setWifi(v.ssid, v.pass, +v.slot); say("Testing the Wi-Fi…"); await p.testWifi(); return "The probe joined the Wi-Fi."; } }),
  calibrate: (_, d) => bleDialog({ title: "Fresh-air calibration", id: d.id, intro: "Take the probe out of the sack. Go outdoors, away from people, animals and smoke. Put it down, press its button once, then start. Stand one step back.", button: "Start 5 minutes", cancel: p => p.calibrate(true),
    run: async (p, _i, say, _v, out) => { await p.calibrate(); const end = Date.now() + 3e5, c = document.createElement("div"); c.className = "count"; c.setAttribute("data-no-tr", ""); out.after(c); say("Leave the probe in the open air.");
      const t = setInterval(() => { const s = Math.max(0, Math.round((end - Date.now()) / 1000)); c.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; }, 250); let late;
      try { await new Promise((res, rej) => { p.onCal = j => j.ok ? res() : rej(new Error("The calibration did not work. Try again outdoors.")); p.onDisconnect = () => rej(new Error("Bluetooth was lost. Stay near the probe and start again.")); late = setTimeout(() => rej(new Error("The probe did not answer")), 345e3); }); }
      finally { clearInterval(t); clearTimeout(late); c.remove(); } return "Calibration done. Put the probe back in the sack."; } }),
  renameProbe: (_, d) => formDialog("Change the name", field("Name for the probe", "name", `value="${esc(d.name)}" maxlength="40" required`), "Save", async v => { await api("/devices/" + d.id, v); render(true); }),
  limits: (_, d) => { const c = cur.device.config, dlg = formDialog("Alarm limits", `<p class="muted">Starting guesses, until tested with a damp sack against a dry one.</p>` + LIMITS.map(([k, t, h]) => field(t, k, `type="number" inputmode="numeric" required value="${c[k]}"`, h)).join("") +
      select("Measure every", "read_interval_s", opts({ 300: "5 minutes", 900: "15 minutes", 1800: "30 minutes", 3600: "60 minutes", ...([300, 900, 1800, 3600].includes(c.read_interval_s) ? {} : { [c.read_interval_s]: `${Math.round(c.read_interval_s / 60)} minutes` }) }, c.read_interval_s), "More often uses more battery.") + select("Wi-Fi sync every", "sync_interval_s", opts({ 3600: "1 hour", 7200: "2 hours", 14400: "4 hours", 28800: "8 hours", 86400: "24 hours", ...([3600, 7200, 14400, 28800, 86400].includes(c.sync_interval_s) ? {} : { [c.sync_interval_s]: `${Math.round(c.sync_interval_s / 60)} minutes` }) }, c.sync_interval_s), "Amber and red are always sent at once.") +
      tickBox("Buzzer on red", `name="buzzer" ${c.buzzer ? "checked" : ""}`) + tickBox("Light", `name="led" ${c.led ? "checked" : ""}`) + `<p><button type="button" class="btn ghost wide" data-reset>Go back to the starting limits</button></p>`, "Save",
      async (v, f) => { const config = { buzzer: f.buzzer.checked, led: f.led.checked }; for (const k in v) if (k !== "buzzer" && k !== "led") config[k] = +v[k]; await api(`/devices/${d.id}/config`, { config }); toast("Saved. The probe gets it at the next sync."); render(true); });
    $("[data-reset]", dlg).onclick = () => { const f = $("form", dlg); for (const [k, v] of Object.entries({ ...RISK_DEFAULT, buzz_repeat_h: 6, read_interval_s: 900, sync_interval_s: 14400 })) if (f[k]) f[k].value = v; f.buzzer.checked = f.led.checked = true; }; },
  otaWifi: async (_, d) => { await api(`/devices/${d.id}/ota-wifi`, {}); toast("The probe updates at its next Wi-Fi sync"); render(true); },
  otaCancel: async (_, d) => { await api(`/devices/${d.id}/ota-wifi`, { cancel: true }); render(true); },
  otaBle: (_, d) => { const fw = cur.fw; bleDialog({ title: "Update over Bluetooth", id: d.id, button: "Start the update", intro: "Press the button on the probe once. Keep the phone next to it for a few minutes. If it stops half-way, the old version keeps running.",
    run: async (p, _i, say) => { say("Downloading…"); const r = await raw("/firmware/file/" + encodeURIComponent(fw.version)); if (!r.ok) throw new Error("The download failed. Try again."); const bin = await r.arrayBuffer(), sha = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bin))].map(x => x.toString(16).padStart(2, "0")).join("");
      if (sha !== fw.sha256) throw new Error("The download is damaged. Try again."); await p.ota(bin, sha, f => say(`${Math.round(f * 100)}% sent`, f)); await api(`/devices/${d.id}/firmware-done`, { version: fw.version }); return "Updated. The probe restarts now."; } }); },
  unpair: async (_, d) => { if (await ask("Remove this probe?", "It stops sending to your account.", "Remove probe", true)) { await api(`/devices/${d.id}/unpair`, {}); go("probes"); } },

  dl: async (_, d) => { const v = new FormData($("#logF")); await download(`/log?format=${d.f}&days=${v.get("days")}&sack=${v.get("sack")}`, `feedguard-log-${new Date().toISOString().slice(0, 10)}.${d.f}`, d.f === "pdf" ? "application/pdf" : "text/csv"); toast("Saved"); },
  mkLink: () => { const v = Object.fromEntries(new FormData($("#logF"))); formDialog("Make a link", field("Who is it for?", "label", 'maxlength="60"') + select("The link works for", "valid_days", opts({ 1: "1 day", 7: "7 days", 30: "30 days", 90: "90 days" }, 7)), "Make the link", async x => { const r = await api("/log/links", { valid_days: +x.valid_days, label: x.label, days: +v.days, sack: v.sack || undefined }); setTimeout(() => dialog("The link is ready", `<p class="link-t" data-no-tr>${esc(r.link)}</p><div class="btns">${waBtn(`${T("My feed-safety log")}: ${r.link}`, "Send on WhatsApp")}${btn("copy", "copy", "Copy", "ghost", `data-t="${esc(r.link)}"`)}</div>`)); render(true); }); },
  killLink: async (_, d) => { if (await ask("Turn off this link?", "People who have it can no longer open the log.", "Turn off", true)) { await api("/log/links/revoke", { id: d.id }); render(true); } },
  mkShare: async () => { const l = (await api("/devices")).devices; formDialog("Make a code for a dairy", field("Name of the dairy", "label", 'maxlength="60"') + `<div class="field"><label>Which probes?</label>${tickBox("All probes, also new ones", 'name="all" checked')}<div data-p hidden>${l.map(v => tickBox(U(v.name), `name="dev" value="${v.id}"`)).join("")}</div></div>` + tickBox("Show my phone number to the dairy", 'name="show_phone"'), "Make the code",
      async (_v, f) => { const r = await api("/shares", { label: f.label.value, devices: f.all.checked ? "all" : $$("[name=dev]:checked", f).map(x => x.value), show_phone: f.show_phone.checked }); setTimeout(() => dialog("Give this code to your dairy", `<div class="bigcode" data-no-tr>${r.code}</div><p>They type it in the FeedGuard Dairy app.</p><div class="btns">${waBtn(shareText(r.code), "Send on WhatsApp")}${btn("copy", "copy", "Copy", "ghost", `data-t="${r.code}"`)}</div>`)); render(true); });
    const f = $("dialog[open] form"); f.all.onchange = () => $("[data-p]", f).hidden = f.all.checked; },
  killShare: async (_, d) => { if (await ask("Stop sharing?", "The dairy can no longer see your farm.", "Stop sharing", true)) { await api("/shares/revoke", { code: d.id }); render(true); } },

  saveVillage: async () => { setMe((await api("/me", { village: $("#vilF").village.value })).account); toast("Saved"); return render(true); },
  geo: () => new Promise((res, rej) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(async p => { try { setMe((await api("/me", { geo: [+p.coords.latitude.toFixed(2), +p.coords.longitude.toFixed(2)] })).account); toast("Saved"); res(render(true)); } catch (e) { rej(e); } }, () => rej(new Error("The phone did not give its location. Allow it and try again.")), { timeout: 15000 }) : rej(new Error("The phone did not give its location. Allow it and try again."))),
  geoOff: async () => { setMe((await api("/me", { geo: null })).account); return render(true); },
  saveMe: async () => { setMe((await api("/me", Object.fromEntries(new FormData($("#meF"))))).account); toast("Saved"); },
  wipe: async () => {
    if (!confirm("Delete your account, sacks, probes, logs and alerts? This cannot be undone.") || !confirm("Are you sure? Everything will be gone.")) return;
    await nativeSignout(); await api("/me/delete", { confirm: "DELETE" }); forget(); location.hash = "#/"; render(); toast("Your account is deleted");
  },
  signout: async () => { await nativeSignout(); await api("/signout", {}).catch(() => {}); forget(); location.hash = "#/"; render(); },
  others: async () => { const r = await api("/sessions/signout-others", {}); toast(`${r.signed_out} signed out`); },
  walk: () => NATIVE ? post({ type: "walkthrough" }) : walkthrough(),
  retry: () => render(), update: () => DESKTOP ? DESKTOP.installUpdate(latest) : NATIVE ? post({ type: "update", info: latest }) : location.reload()
};
/* switches: data-c="name" */
const switches = {
  optin: async el => { if (el.checked && !$("#vilF").village.value.trim()) throw new Error("Write the name of your village first."); await api("/me", { map_opt_in: el.checked, village: $("#vilF").village.value }); toast("Saved"); render(true); },
  push: el => api("/me", { settings: { push: el.checked } }).then(() => toast("Saved")), alert_email: el => api("/me", { settings: { alert_email: el.checked } }).then(() => toast("Saved")),
  quiet: () => api("/me", { settings: { quiet: { on: $("[type=checkbox][data-c=quiet]").checked, from: $("#qf").value, to: $("#qt").value } } }).then(() => toast("Saved"))
};
document.addEventListener("click", async e => {
  const b = e.target.closest("[data-a]"); if (!b || !acts[b.dataset.a]) return;
  b.disabled = true; try { await acts[b.dataset.a](b, b.dataset); } catch (x) { toast(x.message); } b.disabled = false;
});
document.addEventListener("change", async e => { const f = switches[e.target.dataset?.c]; if (!f) return; try { await f(e.target); } catch (x) { if (e.target.type === "checkbox") e.target.checked = !e.target.checked; toast(x.message); } });
document.addEventListener("submit", e => { if (["logF", "vilF", "meF"].includes(e.target.id)) { e.preventDefault(); ({ vilF: acts.saveVillage, meF: acts.saveMe })[e.target.id]?.().catch(x => toast(x.message)); } });

/* ---------- first run: 5 steps ---------- */
const STEPS = [[() => `<div>${icon("plug", 110)}</div>`, "Charge the probe", "Use any phone charger with a USB-C cable."], [() => `<div>${icon("bluetooth", 110)}</div>`, "Add it to the app", "Hold its button for 2 seconds. Then press Probes and Add a probe."], [() => sackArt(1, 150), "Push it into a sack", "The spike goes into the feed. The light stays on top."],
  [() => sackArt(0, 150), "Wait 24 hours", "The light blinks blue while the probe learns what is normal for this sack."], [() => `<div style="display:flex;gap:4px">${[1, 2, 3].map(s => sackArt(s, 100)).join("")}</div>`, "Follow the light", "Green is fine. Amber: use this sack first, or dry it. Red: do not feed it."]];
function walkthrough() {
  let i = 0; store.set("walked", 1);
  const d = dialog("How FeedGuard works", "<div></div>"), box = d.lastChild;
  const paint = () => { const [art, t, p] = STEPS[i]; box.innerHTML = `<div class="step-art">${art()}</div><h2>${t}</h2><p>${p}</p><div class="dots" aria-hidden="true">${STEPS.map((_, k) => `<i class="${k === i ? "on" : ""}"></i>`).join("")}</div><div class="btns">${i ? `<button class="btn ghost" data-p>Back</button>` : ""}<button class="btn grow" data-n>${i === 4 ? "Start" : "Next"}</button></div>`;
    $("[data-n]", box).onclick = () => { if (i === 4) return d.close(); i++; paint(); }; if (i) $("[data-p]", box).onclick = () => { i--; paint(); }; };
  paint();
}

/* ---------- shell, sign-in, router ---------- */
const NAV = [["", "home", "My sacks", 0], ["probes", "cpu", "Probes", 0], ["alerts", "bell", "Alerts", 0], ["log", "file", "Log", 0], ["share", "share", "Share with a dairy", 1], ["map", "map", "Village map", 1], ["settings", "settings", "Settings", 1], ["help", "help", "Help", 1]];
const go = r => { if (location.hash === "#/" + r) render(); else location.hash = "#/" + r; };
function shellNav(tab = route().v.tab) {
  const n = $(".rail"); if (!n) return; const on = t => t === tab ? 'on" aria-current="page' : "";
  n.innerHTML = `<a class="brand d" href="#/"><img src="/assets/logo-wide.png" alt="FeedGuard"></a>` + NAV.map(([r, ic, t, more]) => `<a class="t ${more ? "d" : ""} ${on(r)}" href="#/${r}">${icon(ic, 26)}<span>${t}</span>${r === "alerts" && unread ? `<i data-no-tr>${unread}</i>` : ""}</a>`).join("") + `<a class="t m ${tab === "more" || NAV.some(x => x[3] && x[0] === tab) ? on(tab) : ""}" href="#/more">${icon("menu", 26)}<span>More</span></a>`;
}
function route() { const [p, q] = location.hash.replace(/^#\/?/, "").split("?"), [name, id] = p.split("/"); const v = Object.hasOwn(views, name || "home") && ((name !== "sack" && name !== "probe") || /^[0-9a-z]+$/.test(id || "")) ? views[name || "home"] : views.home; return { v, id, q: new URLSearchParams(q) }; }
async function render(quiet) {
  if (!session) return signin();
  if (latest?.required) return must();
  const my = ++tick, { v, id, q } = route(), y = scrollY;
  if (!$(".app")) root.innerHTML = `<div class="app"><nav class="rail" aria-label="Main"></nav><main class="page"></main></div>`;
  shellNav(v.tab); const page = $(".page");
  if (!quiet) { page.innerHTML = `<div class="wait"><span class="spin"></span></div>`; window.scrollTo(0, 0); }
  let d; try { d = await v.load(id, q); } catch (e) {
    if (my !== tick || !session) return; if (quiet) return e.offline || toast(e.message);
    page.innerHTML = head("FeedGuard", "", "", v.tab || id ? "#/" : "") + `<div class="card">${empty("", "This did not load", esc(e.message), btn("retry", "refresh", "Try again"))}</div>`; return; }
  if (my !== tick || !session) return;
  window.onresize = null; const saved = d.saved || d.home?.saved;
  page.innerHTML = (saved ? `<div class="notice warn" role="status">${icon("wifi-off", 22)}<span>Offline, showing what was saved at <b data-no-tr>${Date.now() - saved < 432e5 ? hm(saved / 1000) : when(saved)}</b></span></div>` : "") +
    (latest?.notice ? `<div class="notice info">${icon("megaphone", 22)}${U(latest.notice)}</div>` : "") + (latest?.update && PLATFORM !== "web" ? `<div class="notice info">${icon("download", 22)}<div class="grow"><p style="margin:0 0 8px">A new version of the app is ready.</p>${btn("update", "download", "Update now")}</div></div>` : "") + v.html(d, id);
  document.title = `${T($("h1", page)?.textContent || "FeedGuard")} · FeedGuard`; shellNav(v.tab); v.after?.(d, id); window.scrollTo(0, quiet ? y : 0);
}
function must() { root.innerHTML = `<div class="in"><span></span><div class="box card"><h2>Please update FeedGuard</h2><p>This version is too old to work safely.</p>${btn("update", "download", "Update now", "wide")}</div></div>`; }
function signin() {
  root.innerHTML = `<div class="in"><div class="top"><button data-lang-picker></button><button class="theme-btn" data-theme-toggle type="button"></button></div><div class="box"><a class="brand" href="/"><img src="/assets/logo-wide.png" alt="FeedGuard"></a><p>Know which feed sack to use first, before mould spreads.</p><div class="card" id="si"></div>
    <p style="margin-top:18px"><a class="btn ghost wide" href="/app/sim/">${icon("play", 22)}<span>No probe? See the simulator</span></a></p></div></div>`;
  const box = $("#si"); let email = "";
  const form = (html, send) => { box.innerHTML = `<form>${html}<p class="say bad-t" role="alert"></p></form>`; const f = $("form", box); $("input", f).focus({ preventScroll: true });
    f.onsubmit = async e => { e.preventDefault(); const b = $(".btn", f); b.disabled = true; $(".say", f).textContent = ""; try { await send(Object.fromEntries(new FormData(f))); } catch (x) { $(".say", f).textContent = x.message; b.disabled = false; } }; };
  const first = () => form(`<h2>Sign in</h2>` + field("Email", "email", `type="email" required autocomplete="email" value="${esc(email)}"`, "We send you a 6-digit code. No password.") + `<button class="btn wide">Send the code</button>`, async v => { email = v.email.trim(); second((await api("/auth/request", { email })).isNew); });
  const second = isNew => { form(`<h2>Type the code</h2><p>We sent it to <b data-no-tr>${esc(email)}</b>. Look in spam too.</p>` + field("6-digit code", "code", 'class="code-input" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" required autocomplete="one-time-code"') + (isNew ? field("Your name", "name", 'maxlength="120" autocomplete="name" required') + field("Farm name", "org", 'maxlength="120"') : "") + `<button class="btn wide">Sign in</button><p style="margin:12px 0 0"><button type="button" class="btn ghost wide" data-b>Change the email</button></p>`,
    async v => { const r = await api("/auth/verify", { email, code: v.code, client: PLATFORM, lang: window.fgI18n?.lang, profile: isNew ? { name: v.name, org: v.org } : undefined }); clearSaved(); session = r.session; store.set("session", session); setMe(r.account); post({ type: "session", session }); render(); firstRun(); });
    $("[data-b]", box).onclick = first; };
  first();
}
function firstRun() { if (!NATIVE && !store.get("walked")) walkthrough(); }

window.addEventListener("hashchange", () => { $$("dialog[open]").forEach(d => d.close()); render(); });
const refresh = () => { if (session && !document.hidden && route().v.live && !$("dialog[open]") && !$(".page details[open]") && $(".page h1")) render(true); };
setInterval(refresh, 60000); document.addEventListener("visibilitychange", refresh); window.addEventListener("online", refresh);
async function start() {
  await (window.fgI18n?.ready); if (session) post({ type: "session", session });
  const check = api(`/app/latest?platform=${PLATFORM}&v=${encodeURIComponent(RUNNING)}`).then(j => { latest = j; }).catch(() => {});
  if (PLATFORM !== "web") await check;
  await render(); if (session) firstRun(); await check; if (latest?.notice || latest?.required) render(true);
  const lang = window.fgI18n?.lang; if (session && me && lang && me.settings?.lang !== lang) api("/me", { settings: { lang } }).then(r => setMe(r.account)).catch(() => {});
}
start();
if ("serviceWorker" in navigator && !NATIVE) navigator.serviceWorker.register("/app/sw.js", { scope: "/app/" }).catch(() => {});
