/* Tools that talk to a probe over Bluetooth. Each function draws into `v` and may return a clean-up function. */
import { $, $$, esc, icon, btn, head, time, now, sleep, toast, ask, onClick, save, stamp, csv, flagNames, api, acct, probe, needProbe, connect, onChange, onBle, ble, chart, stateChip } from "./lib.js";
import { RISK_DEFAULT } from "./risk.mjs";

const mine = async () => acct.session && probe.info ? (await api("/devices")).devices.find(d => d.id === probe.info.id) : null;
const val = (x, unit = "") => x == null ? "—" : `${x}${unit}`;

/* ---------- devices ---------- */
export function devices(v) {
  v.innerHTML = head("Devices", "Find a probe near you and look inside it.");
  if (needProbe(v)) return;
  v.insertAdjacentHTML("beforeend", `<div class="card"><div class="row"><h3 class="grow" style="margin:0" data-no-tr>${esc(probe.name)}</h3>${btn("refresh", "refresh", "Refresh", "ghost")}${btn("bye", "x", "Disconnect", "ghost")}</div><div class="row" id="st"></div></div>
    <div class="two"><div class="card"><h3>Status</h3><div class="kv" id="kv"></div></div>
    <div><div class="card"><h3>Actions</h3><div class="row">${btn("identify", "zap", "Blink its light")}${btn("clock", "clock", "Set its clock", "ghost")}${btn("upload", "wifi", "Send over Wi-Fi now", "ghost")}${btn("snooze", "bell", "Quiet for 12 hours", "ghost")}${btn("reboot", "refresh", "Restart", "ghost")}</div></div>
    <div class="card"><h3>Add to my account</h3><p>Hold the probe's button for 2 seconds first, then press Add.</p><div class="row"><input id="name" aria-label="Probe name" placeholder="Name, for example Probe 1" maxlength="40" style="max-width:260px">${btn("pair", "plus", "Add")}</div></div>
    <div class="card"><h3>Erase</h3><div class="row">${btn("clear", "trash", "Erase its log", "danger")}${btn("forget", "logout", "Forget account and Wi-Fi", "danger")}</div></div></div></div>`);
  const draw = () => {
    const i = probe.info || {}; $("#st", v).innerHTML = stateChip(i.state ?? null) + (i.pair_mode ? `<span class="pill info">Pairing is on</span>` : "") + (i.low_bat ? `<span class="pill warn">Battery is low</span>` : "");
    $("#kv", v).innerHTML = [["Number", i.id], ["Firmware", i.fw], ["Hardware", i.hw], ["Battery", val(i.bat, " %")], ["Sensor", i.sensor], ["CO₂", val(i.co2, " ppm")], ["Humidity", val(i.rh, " %")], ["Temperature", val(i.temp, " °C")], ["Normal CO₂", val(i.baseline || null, " ppm")], ["Above normal", val(i.rise, " ppm")],
      ["Learning until", time(i.learn_until)], ["Rows kept", i.rows], ["Rows not sent", i.unsent], ["Clock", i.time_ok ? time(i.t) : "not set"], ["Saved Wi-Fi", i.wifi], ["Connection", i.link], ["Last sent", time(i.last_sync)], ["In an account", i.paired ? "yes" : "no"], ["Settings version", i.cfg_ver]]
      .map(([k, x]) => `<b>${k}</b><span data-no-tr>${esc(x ?? "—")}</span>`).join("");
  };
  draw();
  onClick(v, "refresh", () => probe.refreshInfo().then(draw)); onClick(v, "bye", () => probe.disconnect());
  onClick(v, "identify", () => probe.identify()); onClick(v, "clock", () => probe.cmd({ cmd: "time", t: now() }).then(() => toast("The clock is set")));
  onClick(v, "upload", () => probe.cmd({ cmd: "upload" }).then(() => toast("The probe is sending its readings"))); onClick(v, "snooze", () => probe.snooze(12).then(() => toast("The buzzer is quiet for 12 hours")));
  onClick(v, "reboot", () => probe.cmd({ cmd: "reboot" }));
  onClick(v, "pair", async () => {
    if (!acct.session) throw new Error("Sign in first, under Cloud account");
    const p = await probe.pairInfo(); await api("/devices/pair", { device_id: p.id || probe.info.id, token: p.token, name: $("#name", v).value, fw: probe.info.fw, hw: probe.info.hw }); toast("The probe is in your account");
  });
  onClick(v, "clear", async () => { if (await ask("Erase the log?", "All readings on the probe are deleted. This cannot be undone.", "Erase")) { await probe.cmd({ cmd: "clear", confirm: "ERASE" }); await probe.refreshInfo(); draw(); } });
  onClick(v, "forget", async () => { if (await ask("Forget account and Wi-Fi?", "The probe must be added and given its Wi-Fi again.", "Forget")) { await probe.cmd({ cmd: "forget" }); await probe.refreshInfo(); draw(); } });
  return onChange(draw);
}

/* ---------- console ---------- */
const COMMANDS = () => [{ cmd: "info" }, { cmd: "time", t: now() }, { cmd: "pairinfo" }, { cmd: "wifi", ssid: "", pass: "", slot: 0 }, { cmd: "wifitest" }, { cmd: "getconfig" }, { cmd: "config", config: { buzzer: true } }, { cmd: "calibrate" }, { cmd: "calibrate", cancel: true },
  { cmd: "newsack" }, { cmd: "snooze", hours: 12 }, { cmd: "read" }, { cmd: "dump" }, { cmd: "dump", from: 0 }, { cmd: "ack", upto: 0 }, { cmd: "upload" }, { cmd: "identify" }, { cmd: "clear", confirm: "ERASE" }, { cmd: "forget" }, { cmd: "reboot" }];
export function console_(v) {
  v.innerHTML = head("Bluetooth console", "Send any command and see everything that goes over the air. Passwords and tokens are hidden.");
  const list = COMMANDS();
  v.insertAdjacentHTML("beforeend", `<div class="card"><div class="row" id="cmds">${list.map((c, i) => `<button class="btn ghost sm mono" data-i="${i}">${c.cmd}${c.cancel ? " cancel" : c.from === 0 ? " all" : ""}</button>`).join("")}</div>
    <form class="row" id="f"><input id="line" class="mono grow" aria-label="Command" spellcheck="false" autocomplete="off" value='{"cmd":"info"}'><button class="btn">${icon("send", 18)}<span>Send</span></button></form></div>
    <pre class="term" id="term"></pre><div class="row">${btn("save", "download", "Save", "ghost")}${btn("wipe", "trash", "Clear the screen", "ghost")}${probe.connected ? "" : btn("connect", "bluetooth", "Connect a probe")}</div>`);
  const term = $("#term", v), line = $("#line", v), text = e => `${new Date(e.t).toTimeString().slice(0, 8)} ${e.dir === "out" ? "→" : "←"} ${e.k}  ${e.s}`;
  const add = e => { const d = document.createElement("div"); d.className = e.dir; d.textContent = text(e); term.append(d); term.scrollTop = 1e9; };
  ble.slice(-400).forEach(add);
  $("#cmds", v).onclick = e => { const b = e.target.closest("[data-i]"); if (b) { line.value = JSON.stringify(list[b.dataset.i]); line.focus(); } };
  $("#f", v).onsubmit = async e => {
    e.preventDefault();
    try {
      if (!probe.connected) throw new Error("Connect a probe first");
      const c = JSON.parse(line.value);
      if (["clear", "forget"].includes(c.cmd) && !await ask("Are you sure?", "This erases data on the probe and cannot be undone.", "Send it")) return;
      await probe.t.write("cmd", JSON.stringify(c));
    } catch (x) { add({ t: Date.now(), dir: "err", k: "error", s: x.message }); }
  };
  onClick(v, "connect", connect); onClick(v, "save", () => save(`feedguard-bluetooth-${stamp()}.txt`, ble.map(text).join("\n"))); onClick(v, "wipe", () => { ble.length = 0; term.textContent = ""; });
  return onBle(add);
}
export { console_ as console };

/* ---------- live readings ---------- */
const live_ = { id: "", pts: [] };
export function live(v) {
  v.innerHTML = head("Live readings", "The newest reading from the probe. The screen asks every 5 seconds; the probe measures when its time comes or when you press Read now.");
  if (needProbe(v)) return;
  if (live_.id !== probe.info.id) Object.assign(live_, { id: probe.info.id, pts: [] });
  v.insertAdjacentHTML("beforeend", `<div class="big4" id="big"></div><div class="card"><div class="row">${btn("read", "gauge", "Read now")}<label class="check"><input type="checkbox" id="auto"> Read again and again</label><span class="muted" id="msg"></span></div></div><div class="card"><h3>CO₂</h3><div id="c1"></div></div><div class="card"><h3>Humidity and temperature</h3><div id="c2"></div></div>`);
  let on = true, reading = false;
  const draw = () => {
    const i = probe.info, last = live_.pts.at(-1);
    if (i.co2 != null && (!last || last[1] !== i.co2 || last[2] !== i.rh || last[3] !== i.temp)) live_.pts.push([now(), i.co2, i.rh, i.temp]);
    $("#big", v).innerHTML = [["CO₂, ppm", val(i.co2)], ["Humidity, %", val(i.rh)], ["Temperature, °C", val(i.temp)]].map(([l, x]) => `<div>${l}<b data-no-tr>${x}</b></div>`).join("") + `<div>State<b>${stateChip(i.state ?? null)}</b></div>`;
    const p = live_.pts, range = { from: p[0]?.[0] ?? now(), to: Math.max((p[0]?.[0] ?? now()) + 60, p.at(-1)?.[0] ?? 0) }, col = k => p.map(r => [r[0], r[k]]);
    chart($("#c1", v), { ...range, unit: "ppm", series: [{ name: "CO₂", color: "var(--acc)", pts: col(1) }] });
    chart($("#c2", v), { ...range, unit: "", series: [{ name: "Humidity", unit: "%", color: "var(--s0)", pts: col(2) }, { name: "Temperature", unit: "°C", color: "var(--s3)", pts: col(3) }] });
  };
  const read = async () => { if (reading) return; reading = true; $("#msg", v).textContent = "Measuring…"; try { await probe.readNow(); draw(); } finally { reading = false; $("#msg", v).textContent = ""; } };
  onClick(v, "read", read); draw();
  (async () => { while (on) { await sleep(5000); if (!on || reading || !probe.connected) continue; try { if ($("#auto", v).checked) await read(); else { await probe.cmd({ cmd: "info" }).then(i => { probe.info = { ...probe.info, ...i }; }); if (on) draw(); } } catch {} } })();
  return () => { on = false; };
}

/* ---------- settings ---------- */
const F = { read_interval_s: ["Measure every", "s", 60, 3600], sync_interval_s: ["Send over Wi-Fi every", "s", 900, 86400], learn_h: ["Learning time", "h", 1, 96], amber_rise_ppm: ["Amber: CO₂ above normal", "ppm", 50, 5000], red_rise_ppm: ["Red: CO₂ above normal", "ppm", 100, 20000],
  amber_rate_pph: ["Amber: CO₂ rising", "ppm per hour", 5, 2000], amber_abs_ppm: ["Amber: CO₂ at any time", "ppm", 500, 20000], red_abs_ppm: ["Red: CO₂ at any time", "ppm", 800, 40000], damp_rh: ["Damp air from", "% humidity", 40, 99], damp_temp_c: ["Warm air from", "°C", 0, 50], damp_h: ["Amber after damp and warm for", "h", 0, 48],
  red_sustain_h: ["Red after high CO₂ for", "h", 2, 240], clear_h: ["Back to fine after", "h", 0, 48], confirm: ["Readings in a row", "", 1, 8], buzz_repeat_h: ["Repeat the buzzer every", "h", 1, 48], bat_low_pct: ["Battery is low at", "%", 5, 50] };
const CFG0 = { read_interval_s: 900, sync_interval_s: 14400, ...RISK_DEFAULT, buzz_repeat_h: 6, bat_low_pct: 15, led: true, buzzer: true };
export function config(v) {
  v.innerHTML = head("Settings editor", "Every setting on the probe. The alarm limits are starting guesses.");
  if (needProbe(v)) return;
  v.insertAdjacentHTML("beforeend", `<form class="card" id="f"><div class="form">${Object.entries(F).map(([k, [l, u, lo, hi]]) => `<div><label for="${k}">${l}</label><input id="${k}" type="number" min="${lo}" max="${hi}" step="any" required><small>${u ? u + ", " : ""}${lo} to ${hi}</small></div>`).join("")}</div>
    <div class="row"><label class="check"><input type="checkbox" id="led"> Light on</label><label class="check"><input type="checkbox" id="buzzer"> Buzzer on</label></div>
    <div class="row">${btn("write", "check", "Save to the probe")}${btn("load", "refresh", "Read from the probe", "ghost")}${btn("def", "settings", "Fill in the defaults", "ghost")}<span class="muted" id="msg"></span></div></form>`);
  let ver = 1;
  const fill = c => { for (const k in F) $("#" + k, v).value = c[k] ?? ""; for (const k of ["led", "buzzer"]) $("#" + k, v).checked = !!c[k]; };
  const load = async () => { const c = await probe.getConfig(); ver = c.cfg_ver; fill(c.config); $("#msg", v).textContent = "Read from the probe, version " + ver; };
  onClick(v, "load", load); onClick(v, "def", () => fill(CFG0)); $("#f", v).onsubmit = e => e.preventDefault();
  onClick(v, "write", async () => {
    if (!$("#f", v).reportValidity()) return;
    let c = { led: $("#led", v).checked, buzzer: $("#buzzer", v).checked }; for (const k in F) c[k] = +$("#" + k, v).value;
    if (c.red_rise_ppm <= c.amber_rise_ppm || c.red_abs_ppm <= c.amber_abs_ppm) throw new Error("Red limits must be higher than amber limits");
    const d = await mine().catch(() => null);      // in the account too, or the next sync would bring the old settings back
    if (d) { const r = (await api(`/devices/${d.id}/config`, { config: c })).device; c = r.config; ver = r.cfg_ver; }
    await probe.setConfig(c, ver); await load(); toast(d ? "Saved on the probe and in your account" : "Saved on the probe only. If it is in an account, the account's settings replace these at the next sync.");
  });
  load().catch(e => toast(e.message));
}

/* ---------- Wi-Fi ---------- */
export function wifi(v) {
  v.innerHTML = head("Wi-Fi setup", "The probe remembers up to 4 networks and uses the one it can reach. It needs 2.4 GHz Wi-Fi.");
  if (needProbe(v)) return;
  v.insertAdjacentHTML("beforeend", `<div class="two">${[0, 1, 2, 3].map(i => `<form class="card" data-slot="${i}"><h3>Network ${i + 1}</h3><div class="field"><label for="s${i}">Name</label><input id="s${i}" maxlength="32" autocomplete="off"></div><div class="field"><label for="p${i}">Password</label><input id="p${i}" type="password" maxlength="63" autocomplete="off"></div><div class="row"><button class="btn">${icon("check", 18)}<span>Save</span></button></div></form>`).join("")}</div>
    <div class="card"><h3>Test</h3><p>Networks saved on the probe: <b id="n">${probe.info.wifi ?? 0}</b></p><div class="row">${btn("test", "wifi", "Test the connection")}<span id="res"></span></div><p class="muted">Saving an empty name clears that place. The probe does not tell which names it has saved.</p></div>`);
  $$("form", v).forEach(f => f.onsubmit = async e => {
    e.preventDefault(); const i = +f.dataset.slot, ssid = $("#s" + i, v).value, pass = $("#p" + i, v).value, b = $("button", f);
    if (!ssid && !await ask("Clear this network?", "The probe forgets the network in this place.", "Clear")) return;
    if (pass && pass.length < 8) return toast("A Wi-Fi password has at least 8 characters");
    b.disabled = true; try { await probe.setWifi(ssid, pass, i); $("#n", v).textContent = (await probe.refreshInfo()).wifi; $("#p" + i, v).value = ""; toast("Saved on the probe"); } catch (x) { toast(x.message); } b.disabled = false;
  });
  onClick(v, "test", async () => { const r = $("#res", v); r.textContent = "Connecting… this can take 15 seconds"; try { r.innerHTML = `<span class="pill ok">Connected</span> <span data-no-tr>${esc((await probe.testWifi()).ip || "")}</span>`; } catch (e) { r.innerHTML = `<span class="pill bad">${esc(e.message)}</span>`; } });
}

/* ---------- log ---------- */
let rows = [], rowsOf = "";
export function log(v) {
  v.innerHTML = head("Log", "Copy the readings from the probe, save them as a file, or send them to your account.");
  if (needProbe(v)) return;
  if (rowsOf !== probe.info.id) { rows = []; rowsOf = probe.info.id; }
  v.insertAdjacentHTML("beforeend", `<div class="card"><p>Kept on the probe: <b id="n">${probe.info.rows}</b>. Not sent yet: <b id="u">${probe.info.unsent}</b>.</p><div class="row">${btn("all", "download", "Get all readings")}${btn("unsent", "download", "Get the unsent ones", "ghost")}${btn("csv", "file-down", "Save as CSV", "ghost")}${btn("sync", "upload", "Send to my account", "ghost")}<span class="muted" id="msg"></span></div><p class="muted">Readings are marked as sent only after your account has them.</p></div><div id="out"></div>`);
  const msg = t => $("#msg", v).textContent = t;
  const draw = () => {
    $("#csv", v).disabled = !rows.length; if (!rows.length) return;
    $("#out", v).innerHTML = `<div class="card"><h3>CO₂</h3><div id="c"></div></div><div class="scroll"><table class="t"><thead><tr><th>Time</th><th>CO₂, ppm</th><th>Humidity, %</th><th>Temperature, °C</th><th>Battery, %</th><th>State</th><th>Notes</th></tr></thead><tbody data-no-tr>${rows.slice(-500).reverse().map(r => `<tr><td>${time(r[0])}</td>${r.slice(1, 6).map(x => `<td>${x ?? "—"}</td>`).join("")}<td>${flagNames(r[6]).join(", ")}</td></tr>`).join("")}</tbody></table></div>${rows.length > 500 ? `<p class="muted">The table shows the newest 500. The CSV file has all of them.</p>` : ""}`;
    chart($("#c", v), { from: rows[0][0], to: rows.at(-1)[0] + 1, unit: "ppm", series: [{ name: "CO₂", color: "var(--acc)", pts: rows.map(r => [r[0], r[1]]) }] });
  };
  const get = all => async () => { rows = []; const d = await probe.dump(all, n => msg(`${n} rows`)); rows = d.rows; msg(`${rows.length} rows, done`); draw(); };
  onClick(v, "all", get(true)); onClick(v, "unsent", get(false)); onClick(v, "csv", () => save(`feedguard-${probe.info.id}-${stamp()}.csv`, csv(rows)));
  onClick(v, "sync", async () => {
    if (!acct.session) throw new Error("Sign in first, under Cloud account");
    const r = await probe.sync(api, n => msg(`${n} rows`)), i = await probe.refreshInfo(); $("#n", v).textContent = i.rows; $("#u", v).textContent = i.unsent; msg(`${r.rows} rows sent, ${r.accepted} were new`);
  });
  draw();
}

/* ---------- calibration and new sack ---------- */
export function care(v) {
  v.innerHTML = head("Calibrate and new sack", "Fresh air is the zero point of the CO₂ sensor. Do this once when the probe is new, and again if its numbers look wrong.");
  if (needProbe(v)) return;
  v.insertAdjacentHTML("beforeend", `<div class="two"><div class="card"><h3>Fresh-air calibration</h3><p>Take the probe outdoors, away from people, animals and smoke. Leave it there for 5 minutes.</p><div class="count" id="t" role="timer">5:00</div><div class="bar"><i id="bar" style="width:0"></i></div><div class="row">${btn("go", "play", "Start")}${btn("stop", "x", "Cancel", "ghost")}<span id="res"></span></div></div>
    <div class="card"><h3>New sack</h3><p>Push the probe into the new sack first. The probe then forgets the old sack and learns for about 24 hours.</p>${btn("sack", "package", "Start a new sack")}</div></div>`);
  let end = 0;
  const tick = () => { const s = end ? Math.max(0, Math.round((end - Date.now()) / 1000)) : 300; $("#t", v).textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; $("#bar", v).style.width = (300 - s) / 3 + "%"; $("#go", v).disabled = !!end; $("#stop", v).disabled = !end; };
  const res = (cls, t) => $("#res", v).innerHTML = `<span class="pill ${cls}">${esc(t)}</span>`, iv = setInterval(tick, 500);
  if (probe.info.cal_s > 0) end = Date.now() + probe.info.cal_s * 1000; tick();
  probe.onCal = j => { end = 0; tick(); j.ok ? res("ok", `Done. The sensor was corrected by ${j.ppm} ppm.`) : res("bad", j.error || "It did not work. Try again outdoors."); };
  $("#go", v).onclick = async () => { try { await probe.calibrate(); end = Date.now() + 300e3; res("info", "Keep the probe outdoors"); } catch (e) { toast(e.message); } tick(); };
  $("#stop", v).onclick = async () => { try { await probe.calibrate(true); end = 0; res("warn", "Cancelled"); } catch (e) { toast(e.message); } tick(); };
  onClick(v, "sack", async () => { if (await ask("Start a new sack?", "The probe forgets what is normal for the old sack and learns again.", "Start")) { await probe.newSack(); await probe.refreshInfo(); toast("The probe is learning the new sack"); } });
  return () => { clearInterval(iv); probe.onCal = null; };
}
