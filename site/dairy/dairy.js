/* FeedGuard Dairy: joined farms, their sacks and logs, visit notes, village map, settings. Read only.
   The last answers are kept in localStorage, so everything seen once opens without internet. */
import { icon, stateIcon, stateChip, STATE_WORD } from "/assets/icons.js";
import { esc, U, when, stateBox, facts, days, timeline, NOTE, FEED, fileButtons } from "/log/logview.js";
const root = document.getElementById("root"), $ = (s, el = document) => el.querySelector(s);
const T = s => window.fgI18n ? window.fgI18n.t(s) : s;
const store = { get(k) { try { return JSON.parse(localStorage.getItem("fg-dairy-" + k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem("fg-dairy-" + k, JSON.stringify(v)); } catch {} },
  clear() { for (const k of Object.keys(localStorage)) if (k.startsWith("fg-dairy-")) localStorage.removeItem(k); } };
let session = store.get("session"), saved = 0;        // saved: time of the copy on screen, 0 = fresh
const toast = m => { document.querySelectorAll(".toast").forEach(t => t.remove()); const t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); t.textContent = m; document.body.append(t); setTimeout(() => t.remove(), 4000); };
const OFFLINE = "No internet. Try again when you are connected.";

async function api(path, body) {
  let r; try { r = await fetch("/api" + path, { method: body ? "POST" : "GET", headers: { "x-fg-client": "dairy-web/1.0.0", ...(body ? { "content-type": "application/json" } : {}), ...(session ? { authorization: "Bearer " + session } : {}) }, body: body && JSON.stringify(body) }); }
  catch { throw Object.assign(new Error(OFFLINE), { offline: true }); }
  if (/format=/.test(path) && r.ok) return r.blob();
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && session) { leave(); throw Object.assign(new Error("Please sign in again."), { signin: true }); }
  if (!r.ok) throw Object.assign(new Error(j.error || "The server did not answer. Try again in a minute."), { status: r.status, offline: r.status >= 500 });
  return j;
}
/* Fresh answer, or the saved copy when there is no connection. */
async function load(path) {
  const at = location.hash, never = new Promise(() => {});      // if the screen changed meanwhile, never draw over the new one
  try { const j = await api(path); store.set("c" + path, { t: Date.now(), j }); return at === location.hash ? j : never; }
  catch (e) { if (at !== location.hash) return never; const c = store.get("c" + path); if (e.offline && c) { saved = Math.max(saved, c.t); return c.j; } if (e.status === 404) localStorage.removeItem("fg-dairy-c" + path); throw e; }
}
function leave() { session = null; store.clear(); render(); }
const busy = async (b, fn) => { b.disabled = true; try { await fn(); } catch (e) { if (!e.signin) toast(T(e.message)); } b.disabled = false; };

/* ---------- sign in ---------- */
function signIn() {
  root.innerHTML = `<main class="d-sign"><div class="row"><a class="brand" href="/"><img class="wide" src="/assets/logo-wide.png" alt="FeedGuard" width="159" height="44"></a><button data-lang-picker type="button"></button><button class="theme-btn" data-theme-toggle type="button"></button></div>
    <h1>For dairies</h1><p>See the feed-safety log of the farms that share it with you.</p>
    <form id="f1"><div class="field"><label for="em">Your email</label><input id="em" type="email" required autocomplete="email"></div><button class="btn">Email me a code</button></form>
    <form id="f2" class="hide"><p><span>We sent a 6-digit code to</span> <b data-no-tr id="to"></b></p><div class="field"><label for="cd">Code from the email</label><input id="cd" class="code-input" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required></div>
      <div class="field hide" id="nw"><label for="nm">Your name</label><input id="nm" autocomplete="name" maxlength="80"></div><button class="btn">Sign in</button><button class="btn ghost" type="button" id="bk" style="margin-top:10px">Use another email</button></form>
    <div id="er" class="notice hide" role="alert" style="margin-top:14px"></div></main>`;
  const er = m => { $("#er").textContent = m; $("#er").classList.toggle("hide", !m); }, sw = on => { $("#f1").classList.toggle("hide", on); $("#f2").classList.toggle("hide", !on); er(""); };
  const go = (f, fn) => $(f).onsubmit = async e => { e.preventDefault(); const b = $(f + " .btn"); b.disabled = true; er(""); try { await fn(); } catch (x) { er(x.message); } b.disabled = false; };
  go("#f1", async () => { const email = $("#em").value.trim(), j = await api("/auth/request", { email }); $("#to").textContent = email; $("#nw").classList.toggle("hide", !j.isNew); sw(true); $("#cd").focus(); });
  go("#f2", async () => { const j = await api("/auth/verify", { email: $("#em").value.trim(), code: $("#cd").value, client: "dairy-web/1.0.0", role: "dairy", lang: window.fgI18n?.lang, profile: { name: $("#nm").value.trim() } }); session = j.session; store.set("session", session); render(); });
  $("#bk").onclick = () => sw(false);
}

/* ---------- screens ---------- */
function shell(title, html, { back, tab } = {}) {
  const here = tab || "#/", notice = store.get("c/me")?.j.notice;
  root.innerHTML = `<div class="d-app"><header class="d-top">${back ? `<a class="back" href="${back}" aria-label="Back">${icon("arrow-left", 24)}</a>` : `<img src="/assets/app-icon-192.png" alt="" width="40" height="40" style="border-radius:8px">`}<h1>${title}</h1></header>
    ${saved ? `<div class="notice warn" style="margin-bottom:14px"><span>No internet. This is the last saved copy.</span> ${U(when(saved / 1000))}</div>` : ""}${notice ? `<div class="notice ${notice.level === "bad" ? "" : notice.level === "warn" ? "warn" : "info"}" style="margin-bottom:14px">${esc(notice.text)}</div>` : ""}<main>${html}</main></div>
    <nav class="d-tabs">${[["#/", "home", "Farms"], ["#/map", "map", "Map"], ["#/settings", "settings", "Settings"]].map(([h, i, l]) => `<a href="${h}" ${h === here ? 'class="on" aria-current="page"' : ""}>${icon(i, 24)}<span>${l}</span></a>`).join("")}</nav>`;
}
const counts = c => `<div class="d-counts">${[[3, c.red], [2, c.amber], [1, c.green], [0, c.learning]].filter(x => x[1]).map(([s, n]) => `<span class="st st${s}">${stateIcon(s)}<span data-no-tr>${n}</span><span>${STATE_WORD[s]}</span></span>`).join("") || `<span class="muted">No sack with a probe</span>`}</div>`;
const call = f => f.phone ? `<a class="btn ghost" href="tel:${esc(f.phone.replace(/[^\d+]/g, ""))}">${icon("phone", 20)}<span>Call the farmer</span></a>` : "";

async function farms() {
  const j = await load("/dairy/farms");
  shell("Farms", `${j.org ? `<p class="muted">${U(j.org.name)}</p>` : ""}
    <div class="d-list">${j.farms.map(f => `<a class="d-item c${f.worst ?? "n"}" href="#/farm/${f.code}"><div class="grow"><div class="nm" data-no-tr>${esc(f.farm)}</div>${f.village ? `<div class="muted">${U(f.village)}</div>` : ""}${counts(f.counts)}${f.offline ? `<div class="row muted" style="margin-top:8px;gap:8px">${icon("wifi-off", 20)}<span>Probes not heard from: ${f.offline}</span></div>` : ""}</div></a>`).join("")}</div>
    ${j.farms.length ? "" : `<h2>No farms yet</h2><p>Ask a farmer for their 6-letter code. They find it in the FeedGuard app under "Share with dairy".</p>`}
    <a class="btn ${j.farms.length ? "ghost" : ""}" href="#/join">${icon("plus", 20)}<span>Add a farm</span></a>`);
}
function join(code = "") {
  shell("Add a farm", `<form id="jf" style="max-width:440px"><div class="field"><label for="jc">6-letter code from the farmer</label><input id="jc" class="code-input" value="${esc(code)}" maxlength="6" required autocapitalize="characters" autocomplete="off" spellcheck="false" style="text-transform:uppercase"></div><button class="btn">Add this farm</button></form>`, { back: "#/" });
  if (!code) $("#jc").focus();
  $("#jf").onsubmit = e => { e.preventDefault(); busy($("#jf .btn"), async () => { const j = await api("/dairy/join", { code: $("#jc").value }); store.set("code", null); toast(T("Farm added")); location.hash = "#/farm/" + j.farm.code; }); };
}
async function farm(code) {
  const { farm: f, visits } = await load("/dairy/farms/" + code);
  shell(U(f.farm), `<p>${[f.farmer, f.village].filter(Boolean).map(U).join(", ")}</p><div class="d-acts">${call(f)}</div>${f.updated ? `<p class="muted" style="margin-top:12px"><span>Last data from the probes:</span> ${U(when(f.updated / 1000))}</p>` : ""}
    <h2>Sacks</h2><div class="d-list">${f.sacks.map(s => `<a class="d-item c${s.state ?? "n"}" href="#/farm/${code}/sack/${esc(s.id)}"><div class="grow"><div class="nm" data-no-tr>${esc(s.name)}</div><div class="muted">${FEED[s.feed] || FEED.other}</div><div style="margin-top:8px">${stateChip(s.state)}</div>${s.device?.offline_since ? `<div class="muted" style="margin-top:6px"><span>Probe offline since</span> ${U(when(s.device.offline_since / 1000))}</div>` : ""}</div></a>`).join("") || `<p>No open sacks are shared with you.</p>`}</div>
    <h2>Feed-safety log of this farm</h2>${logTools("All shared sacks")}
    <h2>Visit notes</h2><form id="vf"><div class="field"><label for="vt">What did you see?</label><textarea id="vt" rows="3" maxlength="600" required></textarea></div><div class="field"><label for="vs">What is it about?</label><select id="vs"><option value="">The whole farm</option>${f.sacks.map(s => `<option data-no-tr value="${esc(s.id)}">${esc(s.name)}</option>`).join("")}</select></div><button class="btn">Save note</button><p class="muted" style="margin-top:8px">The farmer can read this note.</p></form>
    <ol class="d-time" id="vl">${visits.map((v, i) => `<li><time data-no-tr>${esc(when(v.t))}</time><b data-no-tr>${esc(v.by)}${v.sack_name ? ", " + esc(v.sack_name) : ""}</b><q data-no-tr>${esc(v.text)}</q><button class="btn ghost" style="margin-top:8px" type="button" data-tr="${i}">${icon("globe", 20)}<span>Translate</span></button></li>`).join("")}</ol>
    <h2>Leave this farm</h2><p>You will no longer see its sacks and log. You can join again with a code.</p><button class="btn danger" id="lv" type="button">Leave this farm</button>`, { back: "#/" });
  files(`/dairy/farms/${code}/log`);
  $("#vf").onsubmit = e => { e.preventDefault(); busy($("#vf .btn"), async () => { await api(`/dairy/farms/${code}/visit`, { text: $("#vt").value, sack: $("#vs").value || undefined }); toast(T("Note saved")); await render(); }); };
  $("#vl").onclick = e => { const b = e.target.closest("[data-tr]"); if (b) busy(b, async () => { const j = await api("/translate", { text: visits[b.dataset.tr].text, to: window.fgI18n?.lang || "en" }); if (!j.translated) return toast(T("No translation was found.")); $("q", b.parentNode).textContent = j.text; b.remove(); }); };
  $("#lv").onclick = e => { if (confirm(T("Leave this farm?"))) busy(e.target, async () => { await api(`/dairy/farms/${code}/leave`, {}); for (const k of Object.keys(localStorage)) if (k.startsWith("fg-dairy-c/dairy/farms/" + code)) localStorage.removeItem(k); location.hash = "#/"; }); };
}
let span = 30;
const logTools = label => `<div class="d-acts"><label class="sr" for="sp">Time</label><select id="sp">${[7, 30, 90, 180].map(n => `<option value="${n}" ${n === span ? "selected" : ""}>Last ${n} days</option>`).join("")}</select>${fileButtons}</div><p class="muted" style="margin-top:8px">${label}</p>`;
function files(path, redraw) {
  $("#sp").onchange = e => { span = +e.target.value; if (redraw) render(); };
  document.querySelectorAll("[data-file]").forEach(b => b.onclick = () => busy(b, async () => {
    const blob = await api(`${path}${path.includes("?") ? "&" : "?"}days=${span}&format=${b.dataset.file}`), a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `feedguard-log-${new Date().toISOString().slice(0, 10)}.${b.dataset.file}`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }));
}
async function sack(code, id) {
  const path = `/dairy/farms/${code}/log?sack=${id}`, { log } = await load(`${path}&days=${span}`), s = log.sacks[0];
  shell(U(s.name), `${stateBox(s)}${facts(s)}${logTools("Only this sack")}<h2>Day by day</h2>${days(s)}<h2>What happened</h2>${timeline(s)}${NOTE}`, { back: "#/farm/" + code });
  files(path, true);
}

/* ---------- village map ---------- */
const leaflet = () => window.L ? Promise.resolve() : new Promise((ok, no) => {
  document.head.insertAdjacentHTML("beforeend", `<link rel="stylesheet" href="/vendor/leaflet/leaflet.css">`);
  const s = document.createElement("script"); s.src = "/vendor/leaflet/leaflet.js"; s.onload = ok; s.onerror = () => { s.remove(); no(new Error(OFFLINE)); }; document.head.append(s);
});
const worst = a => a.red ? 3 : a.amber ? 2 : a.green ? 1 : 0;
const monthName = m => new Date(m + "-15").toLocaleDateString(window.fgI18n?.locale || "en-IN", { month: "short", year: "numeric" });
const group = a => `<div class="d-item c${worst(a)}"><div class="grow"><div class="nm" data-no-tr>${esc(a.name)}</div><div class="muted">${+a.farms} farms</div>${counts({ red: a.red, amber: a.amber, green: a.green })}
  ${a.months.length ? `<details style="margin-top:8px"><summary>Warnings by month</summary>${a.months.map(m => `<div class="row" style="padding:6px 0"><b data-no-tr style="min-width:90px">${esc(monthName(m.month))}</b>${[[3, m.red], [2, m.amber]].filter(x => x[1]).map(([s, n]) => `<span class="st st${s}">${stateIcon(s, 22)}<span data-no-tr>${n}</span><span>${STATE_WORD[s]}</span></span>`).join("")}</div>`).join("")}</details>` : ""}</div></div>`;
async function map() {
  const j = await load("/dairy/map"), pts = j.areas.filter(a => a.pos);
  const none = `<p>Nothing to show yet. A name appears when at least ${+j.min_farms} farms that agreed to the map have it.</p>`;
  shell("Map of damp feed", `<p>Farms are never shown one by one. The marks are only near the real place.</p>${pts.length ? `<div class="map" id="mp" data-no-tr style="height:min(56vh,440px)"></div>` : ""}<h2>By area</h2><div class="d-list">${j.areas.map(group).join("") || none}</div><h2>By feed supplier</h2><div class="d-list">${j.suppliers.map(group).join("") || none}</div><p class="muted">A supplier on this list is not proven to be at fault. Feed can also get damp on the farm.</p>`, { tab: "#/map" });
  if (!pts.length) return;
  await leaflet(); if (!$("#mp")) return;
  const m = L.map("mp", { scrollWheelZoom: false }); L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 13, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(m);
  for (const a of pts) { const s = worst(a); L.marker(a.pos, { icon: L.divIcon({ className: "", iconSize: [0, 0], html: `<span class="d-pin st${s}" style="--c:${["#1565c0", "#2e7d32", "#f57f17", "#c62828"][s]}">${stateIcon(s, 22)}${esc(a.name)}</span>` }), title: a.name + ": " + T(STATE_WORD[s]), alt: a.name + ": " + T(STATE_WORD[s]) }).addTo(m); }
  pts.length > 1 ? m.fitBounds(pts.map(a => a.pos), { padding: [70, 50], maxZoom: 11 }) : m.setView(pts[0].pos, 11);
}

async function settings() {
  const { account: a, org } = await load("/me");
  shell("Settings", `<form id="sf" style="max-width:440px"><div class="field"><label for="nm">Your name</label><input id="nm" value="${esc(a.name)}" maxlength="80" autocomplete="name"></div><button class="btn">Save name</button></form>
    <h2>Language</h2><select data-lang-picker aria-label="Language" style="max-width:440px"></select>
    <h2>Screen colours</h2><button class="btn ghost" data-theme-toggle data-theme-label type="button"></button>
    <h2>Account</h2><dl class="d-facts"><div><dt>Email</dt><dd>${U(a.email)}</dd></div>${org ? `<div><dt>Co-operative</dt><dd>${U(org.name)}</dd></div>` : ""}</dl><button class="btn danger" id="so" type="button">Sign out</button>
    <p style="margin-top:28px"><a href="/support/">Help</a> &nbsp; <a href="/legal/privacy.html">Privacy</a></p>`, { tab: "#/settings" });
  $("#sf").onsubmit = e => { e.preventDefault(); busy($("#sf .btn"), async () => { await api("/me", { name: $("#nm").value.trim() }); toast(T("Saved")); }); };
  $("#so").onclick = async () => { try { await api("/signout", {}); } catch {} leave(); };
}

/* ---------- routing ---------- */
let turn = 0;
async function render(quiet) {
  if (!session) return signIn();
  const my = ++turn, h = location.hash, m = h.match(/^#\/farm\/([A-Z2-9]{6})(?:\/sack\/([0-9a-z]+))?$/), y = scrollY; saved = 0;
  try { if (m) await (m[2] ? sack(m[1], m[2]) : farm(m[1])); else if (h === "#/map") await map(); else if (h === "#/settings") await settings(); else if (h === "#/join") join(store.get("code") || ""); else await farms(); if (quiet === true) scrollTo(0, y); }
  catch (e) { if (e.signin || my !== turn || quiet === true) return; shell(m ? "Farm" : "FeedGuard", `<p>${esc(e.message)}</p><button class="btn" id="ag" type="button">Try again</button>`, { back: m && "#/" }); $("#ag").onclick = render; }
}
addEventListener("hashchange", () => { scrollTo(0, 0); render(); });
addEventListener("online", () => session && saved && render(true));
addEventListener("fg-lang", e => { if (session) fetch("/api/me", { method: "POST", keepalive: true, headers: { "content-type": "application/json", authorization: "Bearer " + session }, body: JSON.stringify({ settings: { lang: e.detail.lang } }) }).catch(() => {}); });
/* live: refresh every minute while visible, but never under someone's fingers */
setInterval(() => { if (session && !document.hidden && /^(#\/(farm\/.*)?)?$/.test(location.hash) && !$("#vt")?.value && !$("details[open]") && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) render(true); }, 60000);
const code = (new URLSearchParams(location.search).get("code") || "").toUpperCase().replace(/[^A-Z2-9]/g, "").slice(0, 6);
if (code) { store.set("code", code); history.replaceState(null, "", "/dairy/#/join"); }
if (session) load("/me").catch(() => {});
render();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/dairy/sw.js").catch(() => {});
