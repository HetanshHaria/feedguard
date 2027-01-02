/* FeedGuard admin portal. Admin sessions are separate from app sessions, last 12 hours,
   and are only issued to addresses on the admin list (the owner is FEEDGUARD_SUPPORT_EMAIL). */
import { icon, stateChip } from "/assets/icons.js";
if (top !== self) { document.body.textContent = ""; throw new Error("The admin portal does not open inside another page."); }
const root = document.getElementById("root");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const $ = (s, el = document) => el.querySelector(s);
const U = s => `<span data-no-tr>${esc(s)}</span>`;                   // user content: never translated
const T = s => (window.fgI18n ? window.fgI18n.t(s) : s);           // for confirm() boxes
let session = sessionStorage.getItem("fg.admin"), whoami = null;
const toast = (m, ms = 3500) => { const t = document.createElement("div"); t.className = "toast"; t.textContent = m; document.body.appendChild(t); setTimeout(() => t.remove(), ms); };
const fmt = t => t ? new Date(t).toLocaleString("en-IN", { day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "–";
const ago = t => { if (!t) return "never"; const s = (Date.now() - t) / 1000; return s < 60 ? "now" : s < 3600 ? Math.round(s / 60) + "m" : s < 86400 ? Math.round(s / 3600) + "h" : Math.round(s / 86400) + "d"; };
async function api(path, body, opts = {}) {
  const at = location.hash;
  const h = { ...(opts.headers || {}) }; if (session) h.authorization = "Bearer " + session;
  let b = body; if (body && !(body instanceof ArrayBuffer)) { b = JSON.stringify(body); h["content-type"] = "application/json"; }
  const r = await fetch("/api" + path, { method: body ? "POST" : "GET", headers: h, body: b });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) { session = null; sessionStorage.removeItem("fg.admin"); render(); throw new Error("Signed out"); }
  if (!body && at !== location.hash) return new Promise(() => {});      // the page changed meanwhile: never draw over the new one
  if (!r.ok) throw new Error(j.error || "HTTP " + r.status);
  return j;
}
function busy(b, on, t) { if (!b) return; if (on) { b.dataset.t = b.innerHTML; b.disabled = true; b.innerHTML = `<span class="spin"></span> ${t || ""}`; } else { b.disabled = false; b.innerHTML = b.dataset.t; } }

const act = async (b, fn) => { busy(b, true); try { await fn(); } catch (x) { toast(x.message); } if (b.isConnected) busy(b, false); };
function modal(title, inner, go, save) {
  const bg = document.createElement("div"); bg.className = "modal-bg";
  bg.innerHTML = `<form class="modal" role="dialog" aria-modal="true"><h2>${title}</h2>${inner}<div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn ghost" type="button" data-x>Cancel</button><button class="btn">${go}</button></div></form>`;
  document.body.append(bg); const f = bg.firstChild, close = () => bg.remove();
  $("[data-x]", f).onclick = close; bg.onkeydown = e => { if (e.key === "Escape") close(); }; $("input", f)?.focus();
  f.onsubmit = e => { e.preventDefault(); act(e.submitter, async () => { await save(f); close(); }); };
}

function signIn() {
  root.innerHTML = `<div class="auth-wrap"><button data-lang-picker></button><button class="theme-btn" data-theme-toggle type="button"></button><div class="auth-card card" style="padding:28px">
    <a class="brand" href="/"><img src="/assets/logo.svg" alt="">FeedGuard <span class="tag" style="margin-left:4px">Admin</span></a>
    <form id="f1" style="margin-top:20px"><h2>Admin sign-in</h2><p class="muted small">Only addresses on the admin list receive a code.</p>
      <div class="field"><label>Email</label><input id="em" type="email" required autocomplete="email"></div><button class="btn" style="width:100%">Email me a code</button></form>
    <form id="f2" class="hide" style="margin-top:20px"><h2>Enter the code</h2><div class="field"><input id="cd" class="code-input" inputmode="numeric" maxlength="6" required></div><button class="btn" style="width:100%">Sign in</button></form>
    <div id="err" class="notice hide" style="margin-top:12px"></div></div></div>`;
  const err = m => { $("#err").textContent = m; $("#err").classList.toggle("hide", !m); };
  $("#f1").onsubmit = async e => { e.preventDefault(); err(""); const b = $("#f1 button"); busy(b, true);
    try { await api("/admin/auth/request", { email: $("#em").value.trim() }); $("#f1").classList.add("hide"); $("#f2").classList.remove("hide"); $("#cd").focus(); } catch (x) { err(x.message); } busy(b, false); };
  $("#f2").onsubmit = async e => { e.preventDefault(); err(""); const b = $("#f2 button"); busy(b, true);
    try { const j = await api("/admin/auth/verify", { email: $("#em").value.trim(), code: $("#cd").value }); session = j.session; sessionStorage.setItem("fg.admin", session); location.hash = "#/"; render(); } catch (x) { err(x.message); busy(b, false); } };
}

const NAV = [["#/", "gauge", "Overview"], ["#/users", "users", "Users"], ["#/coops", "globe", "Co-ops"], ["#/probes", "cpu", "Probes"], ["#/alerts", "bell", "Alerts"], ["#/kits", "key", "Kit codes"], ["#/firmware", "package", "Firmware OTA"],
             ["#/releases", "upload", "App releases"], ["#/email", "mail", "Email"], ["#/invite", "send", "Invite"], ["#/map", "map", "Village map"], ["#/tickets", "message", "Support"], ["#/audit", "list", "Audit log"], ["#/admins", "shield", "Admins"]];
function shell(title, inner, actions = "") {
  const h = location.hash || "#/";
  root.innerHTML = `<div class="shell"><aside class="side scroll"><a class="brand" href="#/"><img src="/assets/logo.svg" alt="">FeedGuard<span class="adm">Admin</span></a>
    ${NAV.map(([href, ic, l]) => `<a class="nl ${h === href ? "on" : ""}" href="${href}"><span class="ic">${icon(ic, 17)}</span>${l}</a>`).join("")}
    <div class="sp" style="flex:1"></div><div class="foot hide-m">${U(whoami?.email)} · ${U(whoami?.role)}<br><a href="#" id="so">Sign out</a> · <a href="/app/sim/">Simulator</a></div></aside>
    <main class="main"><div class="topbar"><h1>${title}</h1>${actions}<button data-lang-picker></button><button class="theme-btn" data-theme-toggle type="button"></button></div><div class="content"><div id="view">${inner}</div></div></main></div>`;
  const so = $("#so"); if (so) so.onclick = async e => { e.preventDefault(); try { await api("/admin/signout", {}); } catch {} session = null; sessionStorage.removeItem("fg.admin"); render(); };
}
const spin = `<div class="empty"><span class="spin"></span></div>`;

async function overview() {
  shell("Overview", spin);
  const s = await api("/admin/status");
  $("#view").innerHTML = `
    ${!s.mailer.configured ? `<div class="notice warn" style="margin-bottom:16px">${icon("alert-triangle", 15)}Email is not configured: set <code>BREVO_API_KEY</code> and <code>BREVO_SENDER_EMAIL</code> in Netlify → Project configuration → Environment variables, then redeploy. Sign-in codes cannot be sent until then.</div>` : ""}
    <div class="grid g4" style="margin-bottom:16px">
      <div class="card"><div class="stat-l">${icon("users", 15)}Users</div><div class="kpi">${s.users}</div></div>
      <div class="card"><div class="stat-l">${icon("cpu", 15)}Probes paired</div><div class="kpi">${s.paired}<small> / ${s.probes}</small></div></div>
      <div class="card"><div class="stat-l">${icon("activity", 15)}Online</div><div class="kpi">${s.online}</div></div>
      <div class="card"><div class="stat-l">${icon("package", 15)}Sacks</div><div class="kpi">${s.sacks}</div></div>
      <div class="card"><div class="stat-l">${icon("message", 15)}Open tickets</div><div class="kpi" style="color:${s.tickets_open ? "var(--bad)" : "inherit"}">${s.tickets_open}</div></div>
      <div class="card"><div class="stat-l">${icon("mail", 15)}Emails sent</div><div class="kpi">${s.mails_sent}</div></div>
      <div class="card"><div class="stat-l">${icon("package", 15)}Firmware (stable)</div><div class="kpi">${U(s.firmware?.version || "–")}</div></div>
      <div class="card"><div class="stat-l">${icon("terminal", 15)}Server code</div><div class="kpi">${U(s.version)}</div><div class="tiny muted">${U(s.code)}</div></div>
      <div class="card"><div class="stat-l">${icon("globe", 15)}Co-ops</div><div class="kpi">${s.orgs}</div></div></div>
    <div class="grid g2"><div class="card tw"><h3>App versions</h3><table class="t"><tr><th>Platform</th><th>Latest</th><th>Minimum</th></tr>
      ${["desktop", "mac", "android", "ios", "dairy_android", "dairy_ios", "web"].map(p => `<tr><td class="mono" data-no-tr>${p}</td><td>${U(s.releases[p]?.version)}</td><td>${U(s.releases[p]?.min || "–")}</td></tr>`).join("")}</table></div>
    <div class="card"><h3>Mail</h3><div class="kv small"><b>Brevo key + sender</b><span>${s.mailer.configured ? `<span class="pill ok">Set</span>` : `<span class="pill bad">Missing</span>`}</span><b>Support inbox</b><span>${s.mailer.support_set ? `<span class="pill ok">Set</span>` : `<span class="pill bad">FEEDGUARD_SUPPORT_EMAIL missing</span>`}</span></div>
      <a class="btn ghost sm" href="#/email" style="margin-top:12px">Run the mail check</a></div></div>`;
}

async function users() {
  shell("Users", spin);
  const j = await api("/admin/users");
  $("#view").innerHTML = `<input id="q" type="search" placeholder="Search email, name, organisation…" style="margin-bottom:14px;max-width:380px">
    <div class="card tw"><table class="t" id="ut"><tr><th>User</th><th>Role</th><th>Kits</th><th>Probes</th><th>Last seen</th><th>Client</th><th></th></tr>
    ${j.users.map(u => `<tr data-s="${esc((u.email + " " + u.name + " " + u.org).toLowerCase())}"><td><b>${U(u.name || "–")}</b><div class="tiny muted">${U(u.email)} · ${U(u.org)}</div></td><td class="small">${U(u.role)}</td>
      <td>${u.kits.length}</td><td>${u.probes}</td><td class="small">${ago(u.last_seen)}</td><td class="tiny muted">${U(u.last_client || "")}</td>
      <td style="text-align:right"><button class="btn ${u.revoked ? "ghost" : "danger"} sm" data-e="${esc(u.email)}" data-r="${u.revoked ? 1 : 0}">${u.revoked ? "Restore" : "Suspend"}</button></td></tr>`).join("")}</table></div>`;
  $("#q").oninput = e => { const q = e.target.value.toLowerCase(); document.querySelectorAll("#ut tr[data-s]").forEach(r => r.style.display = r.dataset.s.includes(q) ? "" : "none"); };
  $("#ut").onclick = async e => { const b = e.target.closest("button[data-e]"); if (!b) return;
    if (!confirm(T((b.dataset.r === "1" ? "Restore " : "Suspend and sign out ") + b.dataset.e + "?"))) return;
    await api("/admin/users/revoke", { email: b.dataset.e, restore: b.dataset.r === "1" }); render(); };
}

/* ---------- co-operatives ---------- */
async function coops() {
  shell("Co-ops", spin, `<button class="btn" id="nc">${icon("plus", 15)}New co-op</button>`);
  const j = await api("/admin/orgs");
  $("#view").innerHTML = `<p class="muted small">Staff sign in to the dairy app with their own email. Everyone in a co-op sees the farms that any colleague has joined.</p>
    <div class="card tw"><table class="t"><tr><th>Co-op</th><th>Staff</th><th>Created</th><th></th></tr>${j.orgs.map(o => `<tr><td><b>${U(o.name)}</b></td><td class="small" data-no-tr>${o.staff.map(esc).join("<br>") || "–"}</td><td class="small">${fmt(o.created)}</td>
      <td style="text-align:right;white-space:nowrap"><button class="btn ghost sm" data-ed="${esc(o.id)}">Edit</button> <button class="btn danger sm" data-del="${esc(o.id)}">Delete</button></td></tr>`).join("") || `<tr><td colspan="4" class="muted">No co-ops yet.</td></tr>`}</table></div>`;
  const edit = o => modal(o ? "Edit co-op" : "New co-op", `<div class="field"><label>Name</label><input name="name" required maxlength="80" value="${esc(o?.name || "")}"></div><div class="field"><label>Staff emails, one per line</label><textarea name="staff" rows="7" data-no-tr>${esc((o?.staff || []).join("\n"))}</textarea></div>`, "Save co-op",
    async f => { await api("/admin/orgs", { id: o?.id, name: f.name.value, staff: f.staff.value.split(/[\s,;]+/).filter(Boolean) }); toast("Co-op saved"); render(); });
  $("#nc").onclick = () => edit();
  $("#view").onclick = async e => { const b = e.target.closest("button"); if (!b) return; const o = j.orgs.find(x => x.id === (b.dataset.ed || b.dataset.del));
    if (b.dataset.ed) edit(o); else if (b.dataset.del && confirm(T("Delete this co-op? Its staff lose access to the joined farms."))) act(b, async () => { await api("/admin/orgs/delete", { id: o.id }); render(); }); };
}

/* ---------- probes ---------- */
const CFG = [["read_interval_s", "Time between readings (s)", 60, 3600], ["sync_interval_s", "Time between Wi-Fi syncs (s)", 900, 86400], ["learn_h", "Learning time (h)", 1, 96], ["amber_rise_ppm", "Amber: CO₂ above normal (ppm)", 50, 5000], ["red_rise_ppm", "Red: CO₂ above normal (ppm)", 100, 20000], ["amber_rate_pph", "Amber: CO₂ rise per hour (ppm)", 5, 2000],
  ["amber_abs_ppm", "Amber: CO₂ at or above (ppm)", 500, 20000], ["red_abs_ppm", "Red: CO₂ at or above (ppm)", 800, 40000], ["damp_rh", "Damp air: humidity from (%)", 40, 99], ["damp_temp_c", "Damp air: temperature from (°C)", 0, 50], ["damp_h", "Damp air for (h)", 0, 48], ["red_sustain_h", "Red after high for (h)", 2, 240],
  ["clear_h", "Amber clears after (h)", 0, 48], ["confirm", "Readings needed to confirm", 1, 8], ["buzz_repeat_h", "Repeat the beep after (h)", 1, 48], ["bat_low_pct", "Low battery at (%)", 5, 50]];
async function probes() {
  shell("Probes", spin);
  const j = await api("/admin/devices");
  $("#view").innerHTML = `<div class="card tw"><table class="t"><tr><th>Probe</th><th>Owner</th><th>Sack</th><th>Battery</th><th>Firmware</th><th>Last sync</th><th>Readings</th><th></th></tr>
    ${j.devices.map(d => `<tr><td><b>${U(d.name)}</b>${d.virtual ? ` <span class="pill">simulated</span>` : ""}<div class="tiny muted mono">${esc(d.id.toUpperCase())}</div></td><td class="small">${d.owner ? U(d.owner) : "No owner"}</td><td>${d.sack_name ? `${U(d.sack_name)}<div>${stateChip(d.state)}</div>` : "–"}</td>
      <td>${d.battery != null ? `${d.battery}%` : "–"}${d.low_battery ? ` <span class="pill warn">low</span>` : ""}</td><td class="small">${U(d.fw || "–")} <span class="tiny muted">${U(d.channel)}</span></td><td class="small"><span class="pill ${d.online ? "ok" : "bad"}">${d.online ? "online" : "offline"}</span> ${ago(d.last_seen)}<div class="tiny muted">${U(d.last_via || "")}</div></td><td>${d.rows}</td>
      <td style="white-space:nowrap"><button class="btn ghost sm" data-cf="${esc(d.id)}">Settings</button>${d.owner ? ` <button class="btn danger sm" data-id="${esc(d.id)}">Release</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="8" class="muted">No probes have been paired yet.</td></tr>`}</table></div>`;
  $("#view").onclick = e => { const r = e.target.closest("[data-id]"), c = e.target.closest("[data-cf]");
    if (r && confirm(T("Remove this probe from its owner so it can be paired again?"))) act(r, async () => { await api("/admin/devices/release", { id: r.dataset.id }); render(); });
    if (c) { const d = j.devices.find(x => x.id === c.dataset.cf);
      modal("Probe settings", `<p class="muted small">The probe gets these at its next sync. The alarm limits are starting guesses.</p><div class="grid g2" style="gap:0 14px">${CFG.map(([k, l, lo, hi]) => `<div class="field"><label>${l}</label><input name="${k}" type="number" step="any" min="${lo}" max="${hi}" required value="${esc(d.config[k])}"></div>`).join("")}</div>
        ${[["led", "Light on"], ["buzzer", "Beep on"]].map(([k, l]) => `<label class="row"><input type="checkbox" name="${k}" ${d.config[k] ? "checked" : ""}><span>${l}</span></label>`).join("")}`, "Save settings", async f => {
          const config = Object.fromEntries(CFG.map(([k]) => [k, +f[k].value])); config.led = f.led.checked; config.buzzer = f.buzzer.checked;
          await api("/admin/devices/config", { id: d.id, config }); toast("Settings saved"); render(); }); } };
}

async function alerts() {
  shell("Alerts", spin);
  const j = await api("/admin/alerts");
  $("#view").innerHTML = `<div class="card tw"><table class="t"><tr><th>When</th><th>State</th><th>Sack</th><th>Owner</th><th>Probe</th></tr>${j.alerts.map(a => `<tr><td class="small">${fmt(a.t * 1000)}</td><td>${stateChip(a.level === "red" ? 3 : 2)}</td><td>${U(a.name)}</td><td class="small">${U(a.owner)}</td><td class="tiny mono">${esc((a.device || "").toUpperCase())}</td></tr>`).join("") || `<tr><td colspan="5" class="muted">No alerts yet.</td></tr>`}</table></div>`;
}

/* ---------- village map: hide names, merge spellings ---------- */
async function mapView() {
  shell("Village map", spin);
  const draw = ({ map, mod, opted_in }) => {
    const save = (b, m) => act(b, async () => draw({ ...(await api("/admin/map", m)), opted_in }));
    const tbl = (title, l) => `<div class="card tw"><h3>${title}</h3><table class="t"><tr><th>Name</th><th>Farms</th><th>Use first</th><th>Do not feed</th><th></th></tr>${l.map(a => `<tr><td><b>${U(a.name)}</b></td><td>${a.farms}</td><td>${a.amber}</td><td>${a.red}</td><td><button class="btn ghost sm" data-hide="${esc(a.key)}">Hide</button></td></tr>`).join("") || `<tr><td colspan="5" class="muted">Nothing to show yet.</td></tr>`}</table></div>`;
    $("#view").innerHTML = `<p class="muted small">Farms that turned the map on: ${+opted_in}. A name appears when at least ${+map.min_farms} farms have it.</p><div class="grid g2" style="align-items:start">${tbl("Areas", map.areas)}${tbl("Suppliers", map.suppliers)}
      <div class="card"><h3>Hidden names</h3>${mod.hide.map(k => `<div class="row" style="padding:6px 0"><span class="grow">${U(k)}</span><button class="btn ghost sm" data-show="${esc(k)}">Show again</button></div>`).join("") || `<p class="muted small">None.</p>`}</div>
      <form class="card" id="mg"><h3>Merge two spellings</h3><p class="muted small">Example: join "Bakrool" into "Bakrol".</p><div class="grid g2"><div class="field"><label>This name</label><input name="a" required></div><div class="field"><label>becomes</label><input name="b" required></div></div><button class="btn">Merge</button>
        ${Object.entries(mod.alias).map(([a, b]) => `<div class="row" style="padding:6px 0;margin-top:8px"><span class="grow" data-no-tr>${esc(a)} = ${esc(b)}</span><button class="btn ghost sm" type="button" data-un="${esc(a)}">Undo</button></div>`).join("")}</form></div>`;
    $("#view").onclick = e => { const b = e.target.closest("button"); if (!b) return; const { hide, show, un } = b.dataset;
      if (hide) save(b, { ...mod, hide: [...mod.hide, hide] }); if (show) save(b, { ...mod, hide: mod.hide.filter(x => x !== show) });
      if (un) { const alias = { ...mod.alias }; delete alias[un]; save(b, { ...mod, alias }); } };
    $("#mg").onsubmit = e => { e.preventDefault(); save(e.submitter, { ...mod, alias: { ...mod.alias, [e.target.a.value]: e.target.b.value } }); };
  };
  draw(await api("/admin/map"));
}

/* Cards to cut out and put in the kit boxes. */
function printKits(codes, slots) {
  const p = document.createElement("div"); p.className = "kit-print";
  p.innerHTML = codes.map(c => `<div><span>FeedGuard activation code</span><b>${esc(c)}</b><span>For ${slots} probes. In the app, open Settings and choose "Activate kit".</span></div>`).join("");
  document.body.append(p); document.body.classList.add("kits"); print(); document.body.classList.remove("kits"); p.remove();
}

async function kits() {
  shell("Kit codes", spin, `<button class="btn" id="mk">${icon("plus", 15)}Generate codes</button>`);
  const j = await api("/admin/kits");
  $("#view").innerHTML = `<p class="muted small">Each kit box carries one activation code. Only a SHA-256 of each code is stored, so codes are shown once when generated.</p>
    <div class="card tw"><table class="t"><tr><th>Label</th><th>Slots</th><th>Activated by</th><th>Created</th><th>Status</th><th></th></tr>
    ${j.kits.map(k => `<tr><td>${U(k.label)}<div class="tiny muted mono">${k.hash}</div></td><td>${k.slots}</td><td class="small">${U(k.owner || "–")}${k.activated ? `<div class="tiny muted">${fmt(k.activated)}</div>` : ""}</td>
      <td class="small">${fmt(k.created)}</td><td>${k.revoked ? `<span class="pill bad">revoked</span>` : k.owner ? `<span class="pill ok">active</span>` : `<span class="pill">unused</span>`}</td>
      <td><button class="btn ghost sm" data-h="${k.hash}" data-r="${k.revoked ? 1 : 0}">${k.revoked ? "Restore" : "Revoke"}</button></td></tr>`).join("") || `<tr><td colspan="6" class="muted">No codes yet.</td></tr>`}</table></div>`;
  $("#view").onclick = async e => { const b = e.target.closest("button[data-h]"); if (!b) return; await api("/admin/kits/revoke", { hash: b.dataset.h, restore: b.dataset.r === "1" }); render(); };
  $("#mk").onclick = () => {
    const bg = document.createElement("div"); bg.className = "modal-bg";
    bg.innerHTML = `<div class="modal"><h2>Generate kit codes</h2><div class="grid g3"><div class="field"><label>How many</label><input id="n" type="number" value="5" min="1" max="200"></div>
      <div class="field"><label>Probes per kit</label><input id="sl" type="number" value="2" min="1" max="20"></div><div class="field"><label>Batch label</label><input id="lb" placeholder="Batch 1"></div></div>
      <div id="out"></div><div class="row" style="justify-content:flex-end"><button class="btn ghost" id="cl">Close</button><button class="btn" id="go">Generate</button></div></div>`;
    document.body.appendChild(bg);
    $("#cl", bg).onclick = () => { bg.remove(); render(); };
    $("#go", bg).onclick = async e => { busy(e.target, true);
      try { const r = await api("/admin/kits", { count: +$("#n", bg).value, slots: +$("#sl", bg).value, label: $("#lb", bg).value });
        $("#out", bg).innerHTML = `<div class="notice warn" style="margin-bottom:10px">Save these now. They will not be shown again.</div><textarea rows="8" class="mono" readonly data-no-tr>${r.codes.join("\n")}</textarea>
          <button class="btn ghost sm" id="dl" style="margin:8px 0">${icon("download", 14)}Download CSV</button> <button class="btn ghost sm" id="pk">Print cards</button>`;
        $("#pk", bg).onclick = () => printKits(r.codes, +$("#sl", bg).value);
        $("#dl", bg).onclick = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["code\n" + r.codes.join("\n")], { type: "text/csv" })); a.download = "feedguard-kit-codes.csv"; a.click(); };
        e.target.remove(); } catch (x) { toast(x.message); busy(e.target, false); } };
  };
}

async function firmware() {
  shell("Firmware OTA", spin);
  const j = await api("/admin/firmware");
  $("#view").innerHTML = `<div class="grid g2" style="align-items:start">
    <form class="card" id="up"><h3>Publish new probe firmware</h3><p class="muted small">Upload the compiled app image (<code>FeedGuard.ino.bin</code>, starts with 0xE9). Every owner's app offers it and installs it on their probes over Bluetooth or Wi-Fi, after checking its SHA-256. Never reuse a version number.</p>
      <div class="grid g2"><div class="field"><label>Version</label><input name="version" placeholder="1.0.1" required pattern="\\d+\\.\\d+\\.\\d+"></div><div class="field"><label>Channel</label><select name="channel"><option value="beta">Beta first</option><option value="stable">Stable (everyone)</option></select></div></div>
      <div class="field"><label>Release notes</label><textarea name="notes" rows="2" placeholder="What changed, in plain words"></textarea></div>
      <div class="field"><label>Firmware file (.bin)</label><input type="file" name="bin" accept=".bin" required></div>
      <div id="upst" class="small" style="margin-bottom:8px"></div><button class="btn">Upload and publish</button></form>
    <div class="card tw"><h3>Releases</h3><table class="t"><tr><th>Version</th><th>Channel</th><th>Size</th><th>Published</th><th></th></tr>
      ${j.firmware.map(f => `<tr style="${f.withdrawn ? "opacity:.5" : ""}"><td><b>${U(f.version)}</b><div class="tiny muted">${U(f.notes || "")}</div><div class="tiny muted mono">${f.sha256.slice(0, 16)}…</div></td>
        <td>${f.static ? `<span class="pill">built-in</span>` : `<select data-v="${esc(f.version)}" class="ch" style="width:auto;padding:5px"><option value="beta" ${f.channel === "beta" ? "selected" : ""}>beta</option><option value="stable" ${f.channel === "stable" ? "selected" : ""}>stable</option></select>`}</td>
        <td class="small">${(f.size / 1024).toFixed(0)} KB</td><td class="small">${fmt(f.published)}</td>
        <td>${f.static ? "" : `<button class="btn ghost sm" data-w="${esc(f.version)}" data-x="${f.withdrawn ? 0 : 1}">${f.withdrawn ? "Restore" : "Withdraw"}</button>`}</td></tr>`).join("")}</table></div></div>`;
  $("#up").onsubmit = async e => {
    e.preventDefault(); const fd = new FormData(e.target), f = fd.get("bin"), b = $("#up button"); busy(b, true, "Uploading…");
    try { const buf = await f.arrayBuffer();
      const q = new URLSearchParams({ version: fd.get("version"), channel: fd.get("channel"), notes: fd.get("notes") });
      const r = await api("/admin/firmware/upload?" + q, buf, { headers: { "content-type": "application/octet-stream" } });
      toast(`Published ${r.version} (${(r.size / 1024).toFixed(0)} KB)`); render(); } catch (x) { $("#upst").textContent = "Error: " + x.message; busy(b, false); }
  };
  $("#view").addEventListener("change", async e => { if (e.target.classList.contains("ch")) { await api("/admin/firmware/edit", { version: e.target.dataset.v, channel: e.target.value }); toast("Channel changed"); } });
  $("#view").addEventListener("click", async e => { const b = e.target.closest("button[data-w]"); if (!b) return; await api("/admin/firmware/edit", { version: b.dataset.w, withdrawn: b.dataset.x === "1" }); render(); });
}

async function releases() {
  shell("App releases", spin);
  const s = await api("/admin/status"); const r = s.releases;
  const blk = (p, label, hint) => `<div class="card"><h3 class="row" style="gap:8px">${icon({ desktop: "monitor", mac: "laptop", android: "smartphone", ios: "smartphone", dairy_android: "users", dairy_ios: "users", web: "globe" }[p], 16)}${label}</h3><p class="muted small">${hint}</p><div class="grid g2"><div class="field"><label>Latest version</label><input data-p="${p}" data-f="version" value="${esc(r[p]?.version || "")}"></div>
    <div class="field"><label>Minimum allowed</label><input data-p="${p}" data-f="min" value="${esc(r[p]?.min || "")}"></div></div>
    ${p !== "web" ? `<div class="field"><label>Download URL</label><input data-p="${p}" data-f="url" value="${esc(r[p]?.url || "")}" placeholder="https://github.com/…/releases/download/…"></div>` : ""}
    ${["desktop", "mac", "android", "dairy_android"].includes(p) ? `<div class="field"><label>SHA-256 of the file</label><input class="mono" data-p="${p}" data-f="sha256" value="${esc(r[p]?.sha256 || "")}"></div>` : ""}
    <div class="field"><label>Release notes</label><input data-p="${p}" data-f="notes" value="${esc(r[p]?.notes || "")}"></div></div>`;
  $("#view").innerHTML = `<p class="muted small">Apps check this on start and every 30 minutes. Below <b>Minimum allowed</b> the app shows a full-screen "Update required" page. The Windows app downloads the installer, checks its SHA-256 and installs it; the phone apps also get JavaScript updates through Expo (EAS Update) and UI updates from each website deploy.</p>
    <div class="card" style="margin-bottom:16px"><h3 class="row" style="gap:8px">${icon("megaphone", 16)}In-app notice</h3><div class="row" style="flex-wrap:nowrap"><input id="nt" value="${esc(r.notice?.text || "")}" placeholder="Shown at the top of every app — leave empty for none"><select id="nl" style="width:auto"><option value="info">Info</option><option value="warn" ${r.notice?.level === "warn" ? "selected" : ""}>Warning</option><option value="bad" ${r.notice?.level === "bad" ? "selected" : ""}>Urgent</option></select></div></div>
    <div class="grid g2">${blk("desktop", "Windows app", "FeedGuard-Setup-x.y.z.exe")}${blk("mac", "Mac app", "FeedGuard-x.y.z.dmg")}${blk("android", "Farmer app, Android", "APK for direct install (Play Store builds update through the store)")}${blk("ios", "Farmer app, iPhone", "TestFlight or App Store link")}${blk("dairy_android", "Dairy app, Android", "FeedGuard Dairy APK")}${blk("dairy_ios", "Dairy app, iPhone", "TestFlight or App Store link")}${blk("web", "Web app", "Updates with every deploy; raise the minimum to force a reload")}</div>
    <button class="btn lg" id="sv" style="margin-top:16px">Save releases</button>`;
  $("#sv").onclick = async e => { const body = { notice: { text: $("#nt").value, level: $("#nl").value } };
    document.querySelectorAll("[data-p]").forEach(i => { (body[i.dataset.p] ||= {})[i.dataset.f] = i.value.trim(); });
    busy(e.target, true); try { await api("/admin/releases", body); toast("Saved — apps will see it within 30 minutes"); } catch (x) { toast(x.message); } busy(e.target, false); };
}

async function email() {
  shell("Email", `<div class="grid g2" style="align-items:start">
    <div class="card"><h3>Mail check</h3><p class="muted small">Asks Brevo whether the key works and the sender is verified. "Send test" emails you.</p>
      <div class="row"><button class="btn ghost" id="mc">Check</button><button class="btn" id="mt">Check + send test</button></div><div id="mo" class="small" style="margin-top:12px"></div>
      <details class="small muted" style="margin-top:14px"><summary>Codes not arriving?</summary><ol><li>Brevo → Senders: the sender address must be verified (green).</li><li>Brevo → Security → Authorised IPs: turn the restriction off — Netlify has no fixed IP, so Brevo silently blocks it.</li><li>New Brevo accounts must be activated for transactional email (Brevo support).</li><li>Check spam; add the sender to contacts.</li></ol></details></div>
    <form class="card" id="bc"><h3>Email all users</h3><p class="muted small">Sends one email per user from the FeedGuard sender. Try "Send to me only" first.</p>
      <div class="field"><label>Subject</label><input name="subject" required></div><div class="field"><label>Message</label><textarea name="text" rows="7" required></textarea></div>
      <div class="row"><button class="btn ghost" name="test" value="1">Send to me only</button><button class="btn" name="all" value="1">Send to everyone</button></div><div id="bo" class="small" style="margin-top:10px"></div></form></div>`);
  const mo = $("#mo"), bo = $("#bo");
  const check = async (send, b) => { busy(b, true); try { const r = await api("/admin/mailcheck", { send });
    mo.innerHTML = `<div class="kv"><b>Configured</b><span>${r.configured ? `<span class="pill ok">Yes</span>` : `<span class="pill bad">Set BREVO_API_KEY and BREVO_SENDER_EMAIL</span>`}</span>${r.account ? `<b>Brevo account</b><span>${r.account.ok ? `<span class="pill ok">${esc(r.account.plan || "OK")}</span>` : `<span class="pill bad">${esc(r.account.error)}</span>`}</span>` : ""}
      ${r.sender ? `<b>Sender</b><span>${r.sender.error ? `<span class="pill bad">${esc(r.sender.error)}</span>` : r.sender.found ? (r.sender.active ? `<span class="pill ok">Verified</span>` : `<span class="pill warn">Found but not active/verified</span>`) : `<span class="pill bad">Not found in Brevo senders</span>`}</span>` : ""}
      ${r.test ? `<b>Test email</b><span>${r.test.ok ? `<span class="pill ok">Sent to ${U(r.test.to)}</span>` : `<span class="pill bad">${esc(r.test.error)}</span>`}</span>` : ""}</div>`; } catch (x) { mo.textContent = "Error: " + x.message; } busy(b, false); };
  $("#mc").onclick = e => check(false, e.target); $("#mt").onclick = e => check(true, e.target);
  $("#bc").onsubmit = async e => { e.preventDefault(); const test = e.submitter?.name === "test"; const fd = new FormData(e.target);
    if (!test && !confirm(T("Send this email to every FeedGuard user?"))) return; busy(e.submitter, true);
    try { const r = await api("/admin/broadcast", { subject: fd.get("subject"), text: fd.get("text"), test }); bo.textContent = `Sent ${r.sent} of ${r.total}.` + (r.failed.length ? " Failed: " + r.failed.join("; ") : ""); } catch (x) { bo.textContent = "Error: " + x.message; } busy(e.submitter, false); };
}


async function invite() {
  shell("Invite", spin);
  const j = await api("/admin/invites");
  $("#view").innerHTML = `<div class="grid g2" style="align-items:start">
    <form class="card" id="inv"><h3>Invite someone</h3><p class="muted small">They get an email with the right links. App users sign in with their email in the FeedGuard app; admins sign in at the admin portal.</p>
      <div class="grid g2" style="gap:10px"><div class="field"><label>Email</label><input name="email" type="email" required placeholder="name@example.com"></div><div class="field"><label>Name (optional)</label><input name="name"></div></div>
      <div class="field"><label>Invite to</label><select name="kind" id="kind"><option value="app">Use the FeedGuard app</option>${j.owner ? `<option value="admin">Help run the admin portal</option><option value="both">The app and the admin portal</option>` : ""}</select>
        ${j.owner ? "" : `<div class="tiny muted" style="margin-top:4px">Only the owner can invite administrators.</div>`}</div>
      <div id="kitrow"><label class="row" style="font-weight:500"><input type="checkbox" name="kit" style="width:auto"> Include a new kit activation code</label>
        <div class="field" style="margin-top:8px"><label>Probes on that kit</label><input name="slots" type="number" value="2" min="1" max="20" style="max-width:120px"></div></div>
      <div class="field"><label>Personal message (optional)</label><textarea name="message" rows="3" placeholder="e.g. Here is the app for our feed trial."></textarea></div>
      <button class="btn">Send invite</button><div id="io" class="small" style="margin-top:10px"></div></form>
    <div class="card tw"><h3>Sent invites</h3><table class="t"><tr><th>Who</th><th>For</th><th>Sent</th><th></th></tr>
      ${j.invites.map(x => `<tr><td><b>${U(x.name || "–")}</b><div class="tiny muted">${U(x.email)}</div></td><td><span class="pill ${x.kind === "app" ? "" : "ok"}">${x.kind === "app" ? "app" : x.kind === "admin" ? "admin portal" : "app + admin"}</span>${x.kit ? `<div class="tiny muted mono">${esc(x.kit)}</div>` : ""}</td>
        <td class="small">${fmt(x.last || x.t)}${x.sends > 1 ? ` · ${x.sends}×` : ""}<div class="tiny muted">by ${U(x.by)}</div></td>
        <td style="text-align:right;white-space:nowrap"><button class="btn ghost sm" data-rs="${x.id}">Resend</button> <button class="btn danger sm icon" data-dl="${x.id}" title="Remove" aria-label="Remove">${icon("x", 14)}</button></td></tr>`).join("") || `<tr><td colspan="4" class="muted small">No invites yet.</td></tr>`}</table></div></div>`;
  const io = $("#io"), kind = $("#kind"), kr = $("#kitrow"); kind.onchange = () => kr.classList.toggle("hide", kind.value === "admin");
  $("#inv").onsubmit = async e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); f.kit = !!f.kit; const b = $("#inv button"); busy(b, true, "Sending…");
    try { const r = await api("/admin/invites", f);
      io.innerHTML = `<span class="ok-t">${icon("check-circle", 15)}</span> Invite sent to <b>${U(r.invite.email)}</b>.` + (r.kit_code ? ` Kit code (also in the email): <b class="mono">${esc(r.kit_code)}</b>` : "");
      toast("Invite sent"); setTimeout(() => location.hash === "#/invite" && render(), r.kit_code ? 6000 : 1200); } catch (x) { io.textContent = "Error: " + x.message; } busy(b, false); };
  $("#view").addEventListener("click", async e => {
    const rs = e.target.closest("[data-rs]"), dl = e.target.closest("[data-dl]");
    if (rs) { busy(rs, true); try { await api("/admin/invites/resend", { id: rs.dataset.rs }); toast("Reminder sent"); render(); } catch (x) { toast(x.message); busy(rs, false); } }
    if (dl && confirm(T("Remove this invite from the list? (Admin access, if any, stays — remove it under Admins.)"))) { await api("/admin/invites/delete", { id: dl.dataset.dl }); render(); }
  });
}

async function tickets() {
  shell("Support", spin);
  const j = await api("/admin/tickets");
  $("#view").innerHTML = j.tickets.map(t => `<div class="card" style="margin-bottom:12px"><div class="row"><b data-no-tr>${t.id}</b><span class="pill ${t.status === "open" ? "warn" : "ok"}">${t.status}</span><span class="grow small">${U(t.topic)} · ${U(t.name)} &lt;${U(t.email)}&gt;</span><span class="small muted">${fmt(t.t)}</span></div>
    <div style="white-space:pre-wrap;margin:10px 0" class="small">${U(t.message)}</div>${t.replies.map(r => `<div class="notice ok small" style="margin-bottom:6px"><b>${U(r.by)}</b> · ${fmt(r.t)}<br>${U(r.text)}</div>`).join("")}
    <div class="row" style="flex-wrap:nowrap"><textarea rows="2" data-id="${t.id}" placeholder="Reply by email…"></textarea><div class="grid" style="gap:6px"><button class="btn sm" data-send="${t.id}">Send</button><button class="btn ghost sm" data-close="${t.id}" data-s="${t.status === "open" ? "closed" : "open"}">${t.status === "open" ? "Close" : "Reopen"}</button></div></div></div>`).join("") || `<div class="card empty"><div class="big">${icon("inbox")}</div>No support messages yet.</div>`;
  $("#view").onclick = async e => { const s = e.target.closest("[data-send]"), c = e.target.closest("[data-close]");
    if (s) { const text = document.querySelector(`textarea[data-id="${s.dataset.send}"]`).value; if (!text.trim()) return; busy(s, true); try { await api("/admin/tickets/reply", { id: s.dataset.send, text, status: "closed" }); toast("Reply sent"); render(); } catch (x) { toast(x.message); busy(s, false); } }
    if (c) { await api("/admin/tickets/reply", { id: c.dataset.close, status: c.dataset.s }); render(); } };
}

async function audit() {
  shell("Audit log", spin);
  const j = await api("/admin/audit");
  $("#view").innerHTML = `<div class="card tw"><table class="t"><tr><th>When</th><th>Who</th><th>Action</th><th>Detail</th></tr>${j.audit.map(a => `<tr><td class="small">${fmt(a.t)}</td><td class="small">${U(a.who)}</td><td class="small"><b>${U(a.action)}</b></td><td class="tiny muted mono">${esc(a.detail)}</td></tr>`).join("")}</table></div>`;
}

async function admins() {
  shell("Admins", spin);
  const j = await api("/admin/admins");
  $("#view").innerHTML = `<div class="card" style="max-width:640px"><p class="muted small">The owner (the support inbox set on the server) is always an admin and is the only one who can add or remove others.</p>
    ${(j.fixed || []).map(e => `<div class="row" style="padding:8px 0;border-top:1px solid var(--line-2)"><span class="grow">${U(e)}</span><span class="tiny muted">set in Netlify</span></div>`).join("")}
    ${j.admins.map(a => `<div class="row" style="padding:8px 0;border-top:1px solid var(--line-2)"><span class="grow">${U(a.email)}</span><span class="tiny muted">added ${fmt(a.added)}</span>${j.owner_is_you ? `<button class="btn danger sm" data-rm="${esc(a.email)}">Remove</button>` : ""}</div>`).join("") || `<p class="small muted">No other admins.</p>`}
    ${j.owner_is_you ? `<form id="add" class="row" style="margin-top:14px;flex-wrap:nowrap"><input name="email" type="email" placeholder="teammate@email.com" required><button class="btn">Add admin</button></form>` : ""}</div>`;
  const f = $("#add"); if (f) f.onsubmit = async e => { e.preventDefault(); await api("/admin/admins", { email: new FormData(f).get("email") }); render(); };
  $("#view").onclick = async e => { const b = e.target.closest("[data-rm]"); if (b && confirm(T("Remove " + b.dataset.rm + "?"))) { await api("/admin/admins", { email: b.dataset.rm, remove: true }); render(); } };
}

const ROUTES = { "#/": overview, "#/users": users, "#/coops": coops, "#/probes": probes, "#/alerts": alerts, "#/map": mapView, "#/kits": kits, "#/firmware": firmware, "#/releases": releases, "#/email": email, "#/invite": invite, "#/tickets": tickets, "#/audit": audit, "#/admins": admins };
async function render() {
  if (!session) return signIn();
  try { if (!whoami) whoami = await api("/admin/whoami"); await (ROUTES[location.hash || "#/"] || overview)(); }
  catch (e) { if (session) { const v = $("#view"); if (v) v.innerHTML = `<div class="notice">${icon("alert-triangle", 15)}${esc(e.message)}</div>`; } }
}
window.addEventListener("hashchange", render);
render();
