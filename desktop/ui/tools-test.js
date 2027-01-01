/* Probe simulator, API tester and the cloud account. */
import { $, $$, esc, btn, icon, head, time, now, sleep, toast, ask, onClick, save, stamp, csv, api, call, acct, store, chart, stateChip, BASE } from "./lib.js";
import { story } from "./story.js";
import { RISK_DEFAULT, F, riskNew, riskStep, baselineAt } from "./risk.mjs";

/* ---------- simulator: stories from story.js through the same risk logic as the probe ---------- */
const KINDS = { dry: "Dry sack, all fine", damp: "Damp: amber, then red", slow: "Slow rise", hotdamp: "Hot and damp air", opened: "Opened for feeding", moved: "Moved to a new sack", wifi: "Wi-Fi lost for a day", lowbat: "Battery runs low", badstart: "Bad from the start" };
const hex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, "0")).join("");
/* One simulated probe at a time in the account: a new run replaces the last one and its sacks. */
async function dropSim() {
  const old = store.get("sim"); if (!old || old.email !== acct.me?.email) return;
  for (const s of old.sacks || []) await api(`/sacks/${s}/delete`, {}).catch(() => {});
  await api(`/devices/${old.id}/unpair`, {}).catch(() => {}); store.set("sim", null);
}
async function newSim() {
  await dropSim();
  const sim = { id: "f00d" + hex(4), token: hex(20), email: acct.me.email, sacks: [] };
  const d = (await api("/devices/pair", { device_id: sim.id, token: sim.token, name: "Simulated probe", fw: "1.0.0", hw: "fg-c3" })).device;
  store.set("sim", sim); return { ...sim, config: d.config };
}
export function simulator(v) {
  v.innerHTML = head("Probe simulator", "Plays days of made-up readings in minutes, through the same alarm logic as the real probe. These are not real measurements.");
  v.insertAdjacentHTML("beforeend", `<div class="card"><div class="form"><div><label for="kind">Story</label><select id="kind">${Object.entries(KINDS).map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select></div>
      <div><label for="days">Days</label><input id="days" type="number" min="2" max="30" value="7"></div><div><label for="speed">Speed</label><select id="speed"><option value="0">At once</option><option value="2">1 day in 2 seconds</option><option value="15" selected>1 day in 15 seconds</option><option value="60">1 day in 1 minute</option></select></div>
      <div><label for="seed">Variation</label><input id="seed" type="number" min="1" max="9999" value="7"></div></div>
    <div class="row"><label class="check"><input type="checkbox" id="cloud"> Send it to my account as a simulated probe</label></div><p class="muted" style="margin:0 0 12px">Alarms from a simulated probe can send you real emails. A new run replaces the last simulated probe and its sacks.</p>
    <div class="row">${btn("go", "play", "Play")}${btn("stop", "stop", "Stop", "ghost")}${btn("csv", "file-down", "Save as CSV", "ghost")}${btn("drop", "trash", "Remove the simulated probe", "ghost")}<span id="msg" class="muted"></span></div></div>
    <div class="big4" id="big"></div><div class="two"><div class="card"><h3>CO₂</h3><div id="c1"></div></div><div class="card"><h3>Humidity and temperature</h3><div id="c2"></div></div></div><div class="card"><h3>What happened</h3><ul class="ev" id="ev"></ul></div>`);
  let run = 0, rows = [], dirty = null; const msg = t => $("#msg", v).textContent = t;
  $("#stop", v).disabled = $("#csv", v).disabled = true;

  async function play() {
    const me = ++run, alive = () => me === run, kind = $("#kind", v).value, days = Math.min(30, Math.max(2, +$("#days", v).value || 7)), speed = +$("#speed", v).value;
    let sim = null; if ($("#cloud", v).checked) { if (!acct.session) throw new Error("Sign in first, under Cloud account"); msg("Adding the simulated probe…"); sim = await newSim(); }
    const start = now() - Math.round(days * 86400), all = story(kind, { start, days, seed: +$("#seed", v).value || 1 }), cfg = { ...RISK_DEFAULT, bat_low_pct: 15, ...(sim?.config || {}) }, end = all.at(-1)[0];
    const risk = riskNew(start), base = [], marks = []; rows = []; let state = 0, linked = true, low = false, sent = 0, busy = null, failed = "";
    $("#ev", v).innerHTML = ""; $("#go", v).disabled = true; $("#stop", v).disabled = false;
    const event = (t, html, mark) => { $("#ev", v).insertAdjacentHTML("afterbegin", `<li><time>${time(t)}</time>${html}</li>`); if (mark) marks.push({ t, text: mark }); };
    const draw = () => {
      const r = rows.at(-1); if (!r) return; const s = { from: start, to: end };
      $("#big", v).innerHTML = `<div>State<b>${stateChip(state)}</b></div><div>CO₂, ppm<b>${r[1]}</b></div><div>Humidity<b>${r[2]} %</b></div><div>Temperature<b>${r[3]} °C</b></div><div>Battery<b>${r[4]} %</b></div>`;
      chart($("#c1", v), { ...s, unit: "ppm", marks, series: [{ name: "CO₂", color: "var(--ink)", pts: rows.map(x => [x[0], x[1]]) }, { name: "Amber line", color: "var(--s2)", dash: 1, pts: base.map(b => [b[0], b[1]]) }, { name: "Red line", color: "var(--s3)", dash: 1, pts: base.map(b => [b[0], b[2]]) }] });
      chart($("#c2", v), { ...s, unit: "", marks, series: [{ name: "Humidity", unit: "%", color: "var(--s0)", pts: rows.map(x => [x[0], x[2]]) }, { name: "Temperature", unit: "°C", color: "var(--s3)", pts: rows.map(x => [x[0], x[3]]) }] });
    };
    dirty = draw;
    /* Like the probe: send every sync interval and at once on amber or red; keep the rows while the Wi-Fi is away. */
    const send = async () => {
      while (sim && linked && sent < rows.length && !failed) {
        const part = rows.slice(sent), r = await call("/ingest", { token: sim.token, headers: { "x-device-id": sim.id }, body: { fw: "1.0.0", hw: "fg-c3", bat: part.at(-1)[4], rssi: -60, rows: part } }).catch(e => ({ status: 0, json: { error: e.message } }));
        if (r.status !== 200) { failed = r.json?.error || "The server answered " + r.status; break; }
        sent += part.length; msg(`${sent} of ${all.length} readings sent`);
      }
      busy = null;
    };
    const t0 = performance.now(); let lastDraw = 0, i = 0;
    while (i < all.length && alive()) {
      const upto = speed ? Math.min(all.length, Math.ceil((performance.now() - t0) / 1000 / speed * 96)) : Math.min(all.length, i + 96); let urgent = false;
      for (; i < upto; i++) {
        const r = all[i], s = riskStep(risk, cfg, r), b = baselineAt(risk, cfg, r[0]); r[5] = s; rows.push(r);
        if (b) base.push([r[0], Math.round(b.mean + b.amber), Math.round(b.mean + Math.max(cfg.red_rise_ppm, 2 * b.amber))]); else base.push([r[0], null, null]);
        if (i && r[6] & F.NEWSACK) event(r[0], `${icon("package", 20)}<span>Probe moved to a new sack</span>`, "New sack");
        if (r[6] & F.NOLINK) { linked = false; event(r[0], `${icon("wifi-off", 20)}<span>Wi-Fi lost. The probe keeps its readings.</span>`, "Wi-Fi lost"); }
        if (r[6] & F.LINKUP) { linked = urgent = true; event(r[0], `${icon("wifi", 20)}<span>Wi-Fi is back. The kept readings are sent.</span>`, "Wi-Fi back"); }
        if (!low && r[4] <= cfg.bat_low_pct) { low = true; event(r[0], `${icon("battery-low", 20)}<span>Battery is low. Charge the probe.</span>`, "Battery low"); }
        if (s !== state || !i) { state = s; if (s > 1) urgent = true; event(r[0], stateChip(s)); }
      }
      if (sim && !busy && linked && (urgent || rows.length - sent >= 16)) busy = send();
      if (performance.now() - lastDraw > 150) { draw(); lastDraw = performance.now(); }
      await sleep(speed ? 50 : 0);
    }
    if (!alive()) return;
    draw(); await busy; await send();
    if (sim && !failed) {
      const sacks = (await api("/sacks?status=all")).sacks, tl = []; for (const s of sacks) if (!old.has(s.id)) tl.push(s);
      store.set("sim", { ...store.get("sim"), sacks: tl.map(s => s.id) }); const s = tl.find(x => x.device?.id === sim.id);
      event(rows.at(-1)[0], `${icon("globe", 20)}<span>The server's answer</span>${stateChip(s?.state ?? null)}`); msg(s?.state === state ? `All ${rows.length} readings sent. The server agrees with the probe.` : `All ${rows.length} readings sent, but the server and the probe do not agree.`);
    } else msg(failed ? "Not sent: " + failed : `${rows.length} readings played`);
    done();
  }
  let old = new Set();
  const done = () => { $("#go", v).disabled = false; $("#stop", v).disabled = true; $("#csv", v).disabled = !rows.length; };
  $("#go", v).onclick = async () => { $("#go", v).disabled = true; msg("Starting…"); try { if ($("#cloud", v).checked && acct.session) { await dropSim(); old = new Set((await api("/sacks?status=all")).sacks.map(s => s.id)); } await play(); } catch (e) { toast(e.message); msg(""); done(); } };
  $("#stop", v).onclick = () => { run++; msg("Stopped"); done(); };
  onClick(v, "csv", () => save(`feedguard-simulated-${$("#kind", v).value}-${stamp()}.csv`, csv(rows)));
  onClick(v, "drop", async () => { if (!store.get("sim")) return toast("There is no simulated probe"); await dropSim(); toast("The simulated probe and its sacks are removed"); });
  const resize = () => dirty?.(); addEventListener("resize", resize);
  return () => { run++; removeEventListener("resize", resize); };
}

/* ---------- API tester ---------- */
const CALLS = [["GET", "/health"], ["GET", "/me"], ["GET", "/home"], ["GET", "/sacks?status=all"], ["POST", "/sacks", { name: "Test sack", feed: "pellets" }], ["GET", "/devices"], ["GET", "/alerts"], ["GET", "/log?days=90&format=json"], ["GET", "/shares"], ["GET", "/map"], ["GET", "/app/latest?platform=desktop"], ["GET", "/firmware/latest?channel=stable"]];
export { api_ as api };
function api_(v) {
  v.innerHTML = head("API tester", "Call the FeedGuard server and see its answer.");
  v.insertAdjacentHTML("beforeend", `<div class="two"><form class="card" id="f"><div class="field"><label for="pre">Ready-made calls</label><select id="pre">${CALLS.map((c, i) => `<option value="${i}">${c[0]} ${c[1]}</option>`).join("")}</select></div>
    <label for="path">Address</label><div class="row" style="flex-wrap:nowrap"><select id="m" aria-label="Method" style="width:100px"><option>GET</option><option>POST</option></select><input id="path" class="mono grow" spellcheck="false"></div><p class="muted tiny" data-no-tr>${esc(BASE)}/api</p>
    <label for="body">JSON to send</label><textarea id="body" class="mono" rows="7" spellcheck="false"></textarea><label class="check"><input type="checkbox" id="auth" checked> Use my session</label><div class="row"><button class="btn">${icon("send", 18)}<span>Send</span></button>${btn("copy", "copy", "Copy the answer", "ghost")}</div></form>
    <div class="card"><h3>Answer <span id="st" data-no-tr></span></h3><pre class="term" id="out" style="height:460px"></pre></div></div>`);
  const pick = i => { const [m, p, b] = CALLS[i]; $("#m", v).value = m; $("#path", v).value = p; $("#body", v).value = b ? JSON.stringify(b, null, 2) : ""; }; pick(0);
  $("#pre", v).onchange = e => pick(e.target.value); $("#copy", v).type = "button"; onClick(v, "copy", async () => { await navigator.clipboard.writeText($("#out", v).textContent); toast("Copied"); });
  $("#f", v).onsubmit = async e => {
    e.preventDefault(); const out = $("#out", v), st = $("#st", v); st.textContent = ""; out.textContent = "…";
    try {
      const method = $("#m", v).value, txt = $("#body", v).value.trim(), body = method === "POST" ? (txt ? JSON.parse(txt) : {}) : undefined;
      const r = await call("/" + $("#path", v).value.trim().replace(/^\/?(api\/)?/, ""), { method, body, token: $("#auth", v).checked ? acct.session : null });
      st.innerHTML = `<span class="pill ${r.status < 300 ? "ok" : "bad"}">${r.status}</span> <span class="muted tiny">${r.ms} ms, ${r.text.length} characters</span>`; out.textContent = (r.json ? JSON.stringify(r.json, null, 2) : r.text).slice(0, 200000);
    } catch (x) { out.textContent = x.message; }
  };
}

/* ---------- cloud account ---------- */
export function account(v) {
  v.innerHTML = head("Cloud account", "The developer tools have their own sign-in, separate from the Dashboard.");
  if (!acct.session) {
    v.insertAdjacentHTML("beforeend", `<form class="card" id="f" style="max-width:460px"><div class="field"><label for="email">Email</label><input id="email" type="email" required autocomplete="email"></div><div class="field hide" id="cf"><label for="code">6-digit code from the email</label><input id="code" class="code-input" inputmode="numeric" maxlength="6" autocomplete="one-time-code"></div><button class="btn" id="next">${icon("mail", 18)}<span>Send me a code</span></button></form>`);
    let sent = false;
    $("#f", v).onsubmit = async e => {
      e.preventDefault(); const b = $("#next", v), email = $("#email", v).value.trim().toLowerCase(); b.disabled = true;
      try {
        if (!sent) { await api("/auth/request", { email }); sent = true; $("#email", v).readOnly = true; $("#cf", v).classList.remove("hide"); b.lastChild.textContent = "Sign in"; $("#code", v).focus(); }
        else { const r = await api("/auth/verify", { email, code: $("#code", v).value.trim(), client: "desktop", lang: window.fgI18n?.lang || "en" }); toast("Signed in"); acct.set(r.session, r.account); }
      } catch (x) { toast(x.message); } b.disabled = false;
    };
    return;
  }
  const me = acct.me || {};
  v.insertAdjacentHTML("beforeend", `<div class="card"><div class="kv"><b>Email</b><span data-no-tr>${esc(me.email)}</span><b>Name</b><span data-no-tr>${esc(me.name || "—")}</span><b>Farm</b><span data-no-tr>${esc(me.org || "—")}</span></div><div class="row">${btn("out", "logout", "Sign out", "ghost")}</div></div><div class="card"><h3>Probes in this account</h3><div id="list">…</div></div>`);
  onClick(v, "out", async () => { await api("/signout", {}).catch(() => {}); acct.set(null, null); });
  const load = async () => {
    const ds = (await api("/devices")).devices;
    $("#list", v).innerHTML = ds.length ? `<table class="t" data-no-tr><thead><tr><th>Name</th><th>Number</th><th>Firmware</th><th>Battery</th><th>Last seen</th><th></th></tr></thead><tbody>${ds.map(d => `<tr><td>${esc(d.name)}</td><td class="mono">${esc(d.id)}</td><td>${esc(d.fw || "—")}</td><td>${d.battery ?? "—"} %</td><td>${time(d.last_seen / 1000)}</td><td><button class="btn danger sm" data-del="${esc(d.id)}">${icon("trash", 16)}<span>Remove</span></button></td></tr>`).join("")}</tbody></table>` : "<p>No probes yet.</p>";
    $$("[data-del]", v).forEach(b => b.onclick = async () => { if (await ask("Remove this probe?", "It stops reporting to this account. Its sacks and log stay.", "Remove")) { try { await api(`/devices/${b.dataset.del}/unpair`, {}); await load(); } catch (e) { toast(e.message); } } });
  };
  load().catch(e => { $("#list", v).textContent = e.message; });
}
