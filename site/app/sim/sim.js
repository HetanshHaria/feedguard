/* FeedGuard simulator. "Watch" runs in this page only: made-up sack curves (story.js) through the real
   alarm logic (risk.js = the server's risk.mjs). "Live" makes virtual probes (ids f00d…) on the signed-in
   account and sends the same rows through /api/ingest, as a probe does. */
import { icon, stateIcon, stateChip, STATE_ADVICE } from "/assets/icons.js";
import { story } from "/assets/story.js";
import { riskNew, riskStep, baselineAt, RISK_DEFAULT as C, F } from "./risk.js";
import { drawChart, co2Options, hm } from "../chart.js";
import { sackArt } from "../art.js";

const $ = s => document.querySelector(s), T = s => window.fgI18n ? fgI18n.t(s) : s, sleep = ms => new Promise(r => setTimeout(r, ms));
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const KINDS = { dry: ["Dry sack", "Dry feed. No mould grows."], damp: ["Damp sack", "Wet feed. Mould starts on day 3."], moved: ["Moved probe", "The probe goes to another sack on day 4."], hotdamp: ["Monsoon sack", "Damp, warm air from day 3."],
  wifi: ["No Wi-Fi", "The Wi-Fi is lost on day 4 for a day."], lowbat: ["Low battery", "The probe battery runs down."] };
const DAYS = 7, DAY = 86400, STEP = 900, hex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, "0")).join("");
let run = null;                                    // the story on screen: {mode, start, t, actors, playing, pick}

/* ---------- the stage, shared by both modes ---------- */
const dayNo = t => Math.min(DAYS, Math.floor((t - run.start) / DAY) + 1);
const clock = t => `Day ${dayNo(t)}, ${hm(t)}`;
const actor = (kind, seed, start, more = {}) => ({ kind, name: KINDS[kind][0], about: KINDS[kind][1], all: story(kind, { start, days: DAYS, step: STEP, seed }), i: 0, rows: [], risk: riskNew(), state: 0, ...more });
function happened(a, t, text, state, ic) {
  if (!state && !ic) return;
  $("#ev").insertAdjacentHTML("afterbegin", `<li>${ic ? icon(ic, 24) : `<span class="st${state}">${stateIcon(state, 24)}</span>`}<div><b>${a.name}</b><div>${text}</div><time>${clock(t)}</time></div></li>`);
}
function turned(a, t, s) {
  if (s === a.state) return; a.state = s;
  if (s) happened(a, t, STATE_ADVICE[s], s);
  if (s >= 2 && !run.held) run.pick = run.actors.indexOf(a);          // show the sack that needs attention
}
function build() {
  $("#ev").innerHTML = "";
  $("#store").innerHTML = run.actors.map((a, k) => `<button class="sk" data-k="${k}"><span data-art></span><span class="pl"><h3>${a.name}</h3><p>${a.about}</p><span data-chip></span><div class="n" data-no-tr></div></span></button>`).join("");
  run.actors.forEach((a, k) => { a.el = $(`[data-k="${k}"]`); a.drawn = undefined; });
  paint(true);
}
function paint() {
  const { t, start } = run; $("#clock").textContent = clock(t); $("#trk").style.width = (t - start) / (DAYS * DAY) * 100 + "%";
  for (const [k, a] of run.actors.entries()) {
    const r = a.rows.at(-1); a.el.setAttribute("aria-pressed", k === run.pick);
    if (a.drawn !== a.state) { a.drawn = a.state; a.el.className = "sk s" + a.state; a.el.querySelector("[data-art]").innerHTML = sackArt(a.state, 150); a.el.querySelector("[data-chip]").innerHTML = stateChip(a.state); }
    a.el.querySelector(".n").textContent = r ? `CO₂ ${r[1]} ppm · ${Math.round(r[2])}% · ${Math.round(r[3])} °C` : "–";
  }
  const a = run.actors[run.pick], m = a.risk.mean, ttl = `${T(a.name)}: CO₂ (ppm)`; if ($("#ct").textContent !== ttl) { $("#ct").textContent = ttl; $("#ct").setAttribute("data-no-tr", ""); }
  const b = a.risk.state && m ? baselineAt(a.risk, C, t) : null, slots = b && a.risk.cyc.map(c => m + c), marks = a.rows.filter(r => r[6] & F.NEWSACK).map(r => r[0]);
  drawChart($("#chart"), { rows: a.rows, col: 1, unit: "ppm", quiet: true, height: 204, from: start, to: start + DAYS * DAY, start: marks.at(-1), marks: marks.slice(1), dayName: x => T(`Day ${Math.round((x - start) / DAY) + 1}`), title: T("CO₂ (ppm)"),
    ...co2Options(b && { slots, amber: b.amber, red: Math.max(C.red_rise_ppm, b.amber * 2) }, C) });
}
const label = () => { const e = run.t >= run.start + DAYS * DAY; $("#pp").hidden = e && run.mode === "live"; $("#pp").innerHTML = `${icon(run.playing ? "stop" : "play", 22)}<span>${run.playing ? "Pause" : e ? "Play again" : "Play"}</span>`; };
const midnight = ms => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d / 1000; };
/* One reading through the alarm logic; what the probe itself would do. */
function step(a, r, quiet) {
  a.rows.push(r); const s = riskStep(a.risk, C, r);
  if ((r[6] & F.NEWSACK) && a.rows.length > 1) happened(a, r[0], "The probe was put in another sack. It learns again for 24 hours.", 0, "package");
  if (!quiet) turned(a, r[0], s); return s;
}

/* ---------- watch ---------- */
function watch(play = true) {
  const start = midnight(Date.now() - DAYS * DAY * 1000);
  run = { mode: "watch", start, t: start, playing: play, pick: 1, actors: ["dry", "damp", "moved", "hotdamp"].map((k, i) => actor(k, 3 + i, start)) };
  build(); label();
}
let secPerDay = 14, last = 0, drawn = 0;
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(.25, (now - last) / 1000); last = now;
  if (run?.mode !== "watch" || !run.playing) return;
  run.t = Math.min(run.start + DAYS * DAY, run.t + dt * DAY / secPerDay);
  for (const a of run.actors) while (a.i < a.all.length && a.all[a.i][0] <= run.t) step(a, a.all[a.i++]);
  if (now - drawn > 90) { drawn = now; paint(); }
  if (run.t >= run.start + DAYS * DAY) { run.playing = false; paint(); label(); }
}

/* ---------- live ---------- */
const session = () => { try { return JSON.parse(localStorage.getItem("fg.session")); } catch { return null; } };
async function api(path, body, headers) {
  let r; try { r = await fetch("/api" + path, { method: body ? "POST" : "GET", headers: { "content-type": "application/json", "x-fg-client": "sim/1.0.0", authorization: "Bearer " + session(), ...headers }, body: body && JSON.stringify(body) }); }
  catch { throw new Error("No internet. Check the connection and try again."); }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || "The server did not answer. Try again in a minute."); return j;
}
const TAG = "SIMULATION", say = (t, bad) => { const e = $("#lsay"); if (e) { e.textContent = t; e.className = "say" + (bad ? " bad-t" : ""); } };
async function removeAll() {
  const devs = (await api("/devices")).devices.filter(d => d.virtual), sacks = (await api("/sacks?status=all")).sacks.filter(s => s.batch === TAG || devs.some(d => d.id === s.device?.id));
  for (const s of sacks) await api(`/sacks/${s.id}/delete`, {});
  for (const d of devs) await api(`/devices/${d.id}/unpair`, {});
  return devs.length + sacks.length;
}
// The live run uses a real account, so it is offered only inside the apps (and on a developer's own computer).
const INAPP = /\bElectron\/|\bFeedGuard(Dairy)?\//.test(navigator.userAgent) || !!window.__fgNativeInfo || navigator.standalone === true || ["localhost", "127.0.0.1"].includes(location.hostname);
function livePanel() {
  if (!INAPP) { $("#live").innerHTML = `<section class="card" style="margin-bottom:14px"><h2>Run on the live servers</h2><p>This website only shows the simulation. To send virtual probes to your own account, open the simulator in the FeedGuard app for Windows or Mac.</p><a class="btn ghost" href="/download/">${icon("download", 22)}<span>Get the app</span></a></section>`; return; }
  $("#live").innerHTML = session() ? `<section class="card" style="margin-bottom:14px"><h2>Run on the live servers</h2><p class="intro">Virtual probes send seven days of readings to your own FeedGuard account in a few minutes. You see the sacks in the app and get real alerts on your phone and by email.</p>
    <div class="pick">${Object.entries(KINDS).map(([k, [n, d]]) => `<label class="tick"><input type="checkbox" value="${k}" ${["damp", "wifi", "lowbat", "moved"].includes(k) ? "checked" : ""}><span>${n}<span class="hint">${d}</span></span></label>`).join("")}</div>
    <p class="say" id="lsay" role="status">Choose up to 4. Starting removes older simulated probes and sacks.</p>
    <div class="btns"><button class="btn" id="lgo">${icon("play", 22)}<span>Start the live run</span></button><a class="btn ghost" href="/app/" target="_blank" rel="noopener">${icon("external-link", 22)}<span>Open the app</span></a><button class="btn danger" id="lrm">${icon("trash", 22)}<span>Remove simulated probes and sacks</span></button></div></section>`
    : `<section class="card" style="margin-bottom:14px"><h2>Run on the live servers</h2><p>Sign in first. Virtual probes then send their readings to your own account, and you see the sacks and alerts in the app.</p><a class="btn" href="/app/">${icon("user", 22)}<span>Sign in</span></a></section>`;
  if (!session()) return;
  const go = $("#lgo"), rm = $("#lrm");
  rm.onclick = async () => { rm.disabled = go.disabled = true; if (run?.mode === "live") run.stop = true; await run?.job; say("Removing…"); try { await removeAll(); say("All simulated probes and sacks are removed."); $("#play").hidden = true; } catch (e) { say(e.message, true); } rm.disabled = go.disabled = false; };
  go.onclick = async () => { const kinds = [...document.querySelectorAll(".pick :checked")].map(x => x.value); if (!kinds.length || kinds.length > 4) return say("Choose 1 to 4 stories.", true);
    go.disabled = true; $("#live").classList.add("going"); const job = live(kinds); if (run) run.job = job.catch(() => {}); try { await job; } catch (e) { say(e.message, true); if (run?.mode === "live") { run.playing = false; label(); } } go.disabled = false; $("#live").classList.remove("going"); };
}
async function live(kinds) {
  const start = Math.floor(Date.now() / 1000 / STEP) * STEP - DAYS * DAY;
  const me = run = { mode: "live", start, t: start, playing: true, pick: 0, actors: kinds.map((k, i) => actor(k, 11 + i, start, { id: "f00d" + hex(4), token: hex(24), wait: [] })) };
  say("Making the virtual probes…"); await removeAll();
  for (const a of me.actors) {
    await api("/devices/pair", { device_id: a.id, token: a.token, name: `Sim ${a.name.toLowerCase()}`, fw: "1.0.0", hw: "sim" });
    await api("/sacks", { name: `Sim: ${a.name.toLowerCase()}`, feed: "pellets", supplier: "Demo supplier", batch: TAG, place: "Simulated store", device: a.id });
  }
  if (me.stop) return;
  $("#play").hidden = false; build(); label(); say("Playing. The servers work out every state you see here.");
  for (let t = start + 4 * 3600; !me.stop; t += 4 * 3600) {
    while (!me.playing && !me.stop) await sleep(150);
    const began = Date.now(); me.t = Math.min(t, start + DAYS * DAY);
    for (const a of me.actors) {                     // one after the other, as the server keeps one alert list per account
      for (; a.i < a.all.length && a.all[a.i][0] < me.t; a.i++) {
        const r = a.all[a.i]; step(a, r, true); a.wait.push(r);
        if (r[6] & F.NOLINK) { a.off = true; happened(a, r[0], "Wi-Fi lost. The probe keeps its readings and its light works.", 0, "wifi-off"); }
        if (r[6] & F.LINKUP) { a.off = false; happened(a, r[0], `Wi-Fi is back. ${a.wait.length} saved readings are sent.`, 0, "wifi"); }
        if (r[4] <= 15 && !a.low) { a.low = true; happened(a, r[0], "The battery is low. The app asks to charge the probe.", 0, "battery-low"); }
      }
      if (a.off || !a.wait.length || me.stop) continue;
      const rows = a.wait; a.wait = [];
      const j = await api("/ingest", { fw: "1.0.0", hw: "sim", bat: rows.at(-1)[4], rssi: -60, rows }, { "x-device-id": a.id, authorization: "Bearer " + a.token });
      if (rows.some(r => (r[6] & F.NEWSACK) && r[0] > start)) { const s = (await api("/home")).sacks.find(x => x.device?.id === a.id); if (s) await api("/sacks/" + s.id, { name: "Sim: second sack", feed: "maize", supplier: "Demo supplier", batch: TAG, place: "Simulated store" }); }
      if (j.sack) turned(a, rows.at(-1)[0], j.sack.state);
      if (j.alerts) happened(a, rows.at(-1)[0], "Alert sent to the phone and by email.", 0, "bell");
    }
    if (me.stop) return; paint();
    if (me.t >= start + DAYS * DAY) break;
    await sleep(Math.max(0, secPerDay / 6 * 1000 - (Date.now() - began)));
  }
  me.playing = false; label(); say("Finished. Open the app to see the sacks, the alerts and the log.");
}

/* ---------- controls ---------- */
function mode(m) {
  document.querySelectorAll("[data-m]").forEach(b => { b.classList.toggle("on", b.dataset.m === m); b.setAttribute("aria-pressed", b.dataset.m === m); });
  if (run?.mode === "live") run.stop = true;
  $("#live").hidden = m !== "live"; $("#play").hidden = m === "live"; $("#again").hidden = m === "live"; run = null;
  m === "live" ? livePanel() : watch();
}
document.addEventListener("click", e => {
  const m = e.target.closest("[data-m]"), s = e.target.closest("[data-s]"), k = e.target.closest("[data-k]");
  if (m) { history.replaceState(null, "", m.dataset.m === "live" ? "#live" : "#"); mode(m.dataset.m); }
  if (s) { secPerDay = +s.dataset.s; document.querySelectorAll("[data-s]").forEach(b => b.classList.toggle("on", b === s)); }
  if (k && run) { run.pick = +k.dataset.k; run.held = true; paint(); }
});
$("#again").onclick = () => watch();
$("#pp").onclick = () => { if (run.t >= run.start + DAYS * DAY) { if (run.mode === "watch") watch(); return; } run.playing = !run.playing; label(); };
document.addEventListener("keydown", e => { if (e.key === " " && e.target === document.body && run) { e.preventDefault(); $("#pp").click(); } });
window.addEventListener("resize", () => run && !$("#play").hidden && paint());
await window.fgI18n?.ready;
mode(location.hash === "#live" ? "live" : "watch"); requestAnimationFrame(frame);
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/app/sw.js", { scope: "/app/" }).catch(() => {});
