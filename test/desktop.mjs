// The desktop app, for real: starts test/server.mjs and Electron, uses every tool with a fake probe, and compares the shared files.
//   PORT=9004 xvfb-run -a node test/desktop.mjs        screenshots go to $SHOTS (default /tmp/fg-desktop)
import fs from "node:fs"; import path from "node:path"; import { spawn } from "node:child_process"; import { createRequire } from "node:module";
import { stale } from "../desktop/sync-ui.mjs"; import { story } from "../site/assets/story.js";
const require = createRequire(import.meta.url), { _electron } = require(process.env.PLAYWRIGHT || "/home/claude/.npm-global/lib/node_modules/playwright");
const ROOT = path.resolve(import.meta.dirname, ".."), PORT = process.env.PORT || "9004", URL_ = "http://localhost:" + PORT, SHOTS = process.env.SHOTS || "/tmp/fg-desktop";
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? "✅" : "❌", m); };
fs.rmSync(SHOTS, { recursive: true, force: true }); fs.mkdirSync(SHOTS, { recursive: true });
ok(!stale().length, "desktop/ui copies are in step with the website " + stale().join(", "));
const words = fs.readFileSync(path.join(ROOT, "desktop/ui/shell.html"), "utf8").replaceAll("&amp;", "&"), used = [...fs.readFileSync(path.join(ROOT, "desktop/main.js"), "utf8").matchAll(/\b(?:L|item)\("(.*?)"/g)].map(m => m[1]);
ok(used.length > 15 && used.every(w => words.includes(`data-w="${w}"`)), "every menu and message sentence can be translated");
ok(fs.statSync(path.join(ROOT, "desktop/build/icon.ico")).size > 5000, "icons are made");

const server = spawn(process.execPath, ["test/server.mjs"], { cwd: ROOT, env: { ...process.env, PORT }, stdio: ["ignore", "pipe", "inherit"] });
await new Promise(r => server.stdout.on("data", d => String(d).includes("ready") && r()));
const mail = () => JSON.parse(fs.readFileSync(`/tmp/fg${PORT}-mail.json`)), api = async (p, body, tok) => (await fetch(URL_ + "/api" + p, { method: body ? "POST" : "GET", headers: { "content-type": "application/json", ...(tok ? { authorization: "Bearer " + tok } : {}) }, body: body && JSON.stringify(body) })).json();
const code = () => mail().filter(m => /^\d{6}/.test(m.subject)).at(-1).subject.slice(0, 6);
const profile = fs.mkdtempSync("/tmp/fg-electron-");
const app = await _electron.launch({ executablePath: path.join(ROOT, "desktop/node_modules/electron/dist/electron"), args: [path.join(ROOT, "desktop"), "--no-sandbox", "--user-data-dir=" + profile], env: { ...process.env, FEEDGUARD_URL: URL_ } });
try {
  const p = await app.firstWindow(), errors = []; p.on("pageerror", e => errors.push(e.message)); p.on("console", m => m.type() === "error" && !/Failed to load resource|i18n/.test(m.text()) && errors.push(m.text()));
  await p.setViewportSize({ width: 1280, height: 800 });
  const shot = n => p.screenshot({ path: `${SHOTS}/${n}.png` }), txt = s => p.locator(s).innerText(), go = async t => { await p.evaluate(h => { location.hash = h; }, "#/" + t); await p.waitForTimeout(350); };
  const until = (s, re, ms = 20000) => p.waitForFunction(([s, re]) => new RegExp(re).test(document.querySelector(s)?.innerText || ""), [s, re], { timeout: ms }).then(() => true, () => false);
  await p.waitForSelector(".sections"); await p.waitForTimeout(2500);
  ok(await app.evaluate(({ webContents }, u) => webContents.getAllWebContents().some(w => w.getType() === "webview" && w.getURL().startsWith(u + "/app/")), URL_), "the dashboard opens the live app in a webview"); await shot("dashboard");
  const views = () => app.evaluate(({ webContents }) => webContents.getAllWebContents().filter(w => w.getType() === "webview").length);
  const add = src => p.evaluate(s => { const w = document.createElement("webview"); w.className = "extra"; w.src = s; document.body.append(w); return new Promise(r => setTimeout(r, 900)); }, src);
  await add(URL_ + "@evil.test/app/"); const evil = await views(); await add(URL_ + "/app/"); ok(evil === 1 && await views() === 2, "a webview for another site is refused, even one whose address starts the same"); await p.evaluate(() => document.querySelectorAll(".extra").forEach(x => x.remove()));
  ok(await p.evaluate(() => fgDev.request({ url: "https://example.com/" }).then(() => false, () => true)), "the tools can reach only our own server");
  await p.click("[data-sec=help]"); await p.waitForTimeout(400); await shot("help");
  await p.click("[data-sec=tools]"); await go("devices"); await shot("devices-none");

  // account
  await go("account"); await p.fill("#email", "dev@test.in"); await p.click("#next"); await p.waitForSelector("#cf:not(.hide)"); await p.fill("#code", code()); await shot("account-signin"); await p.click("#next");
  ok(await until("#acctPill", "dev@test\\.in"), "cloud account: signed in with the emailed code");

  // a fake probe with the firmware's Bluetooth protocol
  const rows = story("damp", { start: Math.floor(Date.now() / 1000) - 5 * 86400, days: 5 });
  await api("/admin/auth/request", { email: "owner@test.in" }); const adm = (await api("/admin/auth/verify", { email: "owner@test.in", code: code() })).session, kit = (await api("/admin/kits", { count: 1, slots: 2, label: "T" }, adm)).codes[0];
  const sess = await p.evaluate(() => JSON.parse(localStorage["fgdev.session"])); await api("/kit/activate", { code: kit }, sess);
  await p.evaluate(async rows => {
    const { wrap, connect } = await import(new URL("lib.js", location.href)), cb = {}, st = window.mock = { cmds: [], sent: 0, wifi: 0, paired: false, cfg: { read_interval_s: 900, sync_interval_s: 14400, learn_h: 24, amber_rise_ppm: 250, red_rise_ppm: 900, amber_rate_pph: 40, amber_abs_ppm: 1200, red_abs_ppm: 2500, damp_rh: 70, damp_temp_c: 25, damp_h: 2, red_sustain_h: 36, clear_h: 3, confirm: 2, buzz_repeat_h: 6, bat_low_pct: 15, led: true, buzzer: true }, ver: 1, co2: 640 };
    const say = o => setTimeout(() => cb.resp(JSON.stringify(o)), 5), info = f => ({ ...(f ? { hw: "fg-c3", sensor: "SCD41", cfg_ver: st.ver, rise: 110, baseline: 530, learn_until: 0, cal_s: 0 } : { cmd: "info" }), id: "aabbccddeeff", fw: "1.0.0", bat: 84, rows: rows.length, unsent: rows.length - st.sent, time_ok: true, t: Math.floor(Date.now() / 1000), wifi: st.wifi, paired: st.paired, pair_mode: true, link: "ok", last_sync: 0, co2: st.co2, rh: 61.2, temp: 28.4, state: 1 });
    let ota = null;
    wrap({ connect: async () => "FeedGuard-EEFF", disconnect() { this.onDisconnect(); }, subscribe: async (k, f) => { cb[k] = f; }, read: async () => JSON.stringify(info(true)), write: async (k, d) => {
      if (k === "otad") { ota.got += d.length; if (ota.got % 4096 < d.length || ota.got === ota.size) { const got = ota.got; setTimeout(() => cb.otac(JSON.stringify({ ok: true, got })), 0); } return; }
      const c = JSON.parse(d); if (k === "otac") { if (c.cmd === "begin") { ota = { size: c.size, got: 0, sha: c.sha256 }; st.ota = ota; setTimeout(() => cb.otac('{"ok":true,"state":"ready","mtu":247}'), 5); } else setTimeout(() => cb.otac(JSON.stringify({ ok: ota.got === ota.size, state: "done", reboot: true })), 5); return; }
      st.cmds.push(c); const yes = (x = {}) => say({ ok: true, cmd: c.cmd, ...x });
      if (c.cmd === "info") say(info()); else if (c.cmd === "pairinfo") yes({ id: "aabbccddeeff", token: "t".repeat(40), fw: "1.0.0", hw: "fg-c3" }); else if (c.cmd === "wifi") { st.wifi++; yes(); } else if (c.cmd === "wifitest") yes({ ip: "192.168.1.20" });
      else if (c.cmd === "getconfig") { const e = Object.entries(st.cfg); for (let i = 0; i < e.length; i += 4) say({ cmd: "cfg", config: Object.fromEntries(e.slice(i, i + 4)) }); yes({ cfg_ver: st.ver }); } else if (c.cmd === "config") { Object.assign(st.cfg, c.config); st.ver = c.cfg_ver; yes(); }
      else if (c.cmd === "dump") { const l = rows.slice(c.from ?? st.sent); for (let i = 0; i < l.length; i += 5) say({ cmd: "rows", rows: l.slice(i, i + 5) }); yes({ done: true, count: l.length, upto: rows.length }); } else if (c.cmd === "ack") { st.sent = c.upto; yes(); }
      else if (c.cmd === "calibrate") { yes(); if (!c.cancel) setTimeout(() => say({ ok: true, cmd: "caldone", ppm: -12 }), 2500); } else if (c.cmd === "read") { st.co2 += 7; yes(); } else yes();
    } });
    await connect();
  }, rows);
  const cmds = n => p.evaluate(n => mock.cmds.filter(c => c.cmd === n), n);
  await go("devices"); await p.waitForTimeout(300); ok((await txt("#kv")).includes("aabbccddeeff"), "devices: status of the connected probe"); await p.fill("#name", "Probe 1"); await p.click("#pair"); await p.waitForTimeout(800); await shot("devices");
  ok((await api("/devices", null, sess)).devices[0]?.name === "Probe 1", "devices: probe added to the account");
  await go("console"); await p.click("#cmds button:has-text('getconfig')"); await p.click("#f button:has-text('Send')"); await p.waitForTimeout(400); await shot("console");
  ok(/amber_rise_ppm/.test(await txt("#term")) && !/t{40}/.test(await txt("#term")), "console: command answered, token hidden"); ok(await p.locator("#cmds button").count() === 20, "console: all commands are there");
  await go("live"); for (let i = 0; i < 3; i++) { await p.click("#read"); await p.waitForTimeout(1100); } ok(/661/.test(await txt("#big")), "live: Read now shows the new reading"); await shot("live");
  await go("config"); await p.waitForTimeout(400); await p.fill("#amber_rise_ppm", "300"); await p.click("#write"); await p.waitForTimeout(900); await shot("config");
  const d = (await api("/devices", null, sess)).devices[0]; ok(d.config.amber_rise_ppm === 300 && await p.evaluate(v => mock.cfg.amber_rise_ppm === 300 && mock.ver === v, d.cfg_ver), "config: saved on the probe and in the account, same version");
  await p.fill("#red_rise_ppm", "200"); await p.click("#write"); await p.waitForTimeout(300); ok(/higher/.test(await txt(".toast")), "config: red below amber is refused");
  await go("wifi"); await p.fill("#s2", "Shed"); await p.fill("#p2", "password1"); await p.click("[data-slot='2'] button"); await p.waitForTimeout(300); await p.click("#test"); await p.waitForTimeout(500); await shot("wifi"); ok((await cmds("wifi"))[0].slot === 2 && /192\.168/.test(await txt("#res")), "wifi: saved in place 3 and tested");
  await go("log"); await p.click("#all"); await until("#msg", "done"); await p.waitForTimeout(200); await shot("log"); ok((await txt("#msg")).startsWith(String(rows.length)), `log: ${rows.length} rows read`);
  const file = `${SHOTS}/log.csv`; await app.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: f }); dialog.showMessageBox = async () => ({ response: 1 }); }, file); await p.click("#csv"); await p.waitForTimeout(400); ok(fs.readFileSync(file, "utf8").split("\n").length === rows.length + 2, "log: CSV file saved");
  await p.click("#sync"); ok(await until("#msg", "rows sent") && (await cmds("ack"))[0]?.upto === rows.length && (await api("/devices", null, sess)).devices[0].rows === rows.length, "log: sent to the account, then marked as sent: " + await txt("#msg"));
  await go("care"); await p.click("#go"); await p.waitForTimeout(1300); ok(/^4:5/.test(await txt("#t")), "calibration counts down: " + await txt("#t")); await shot("care"); ok(await until("#res", "corrected by -12"), "calibration result shown"); await p.click("#sack"); await p.click(".modal [data-a='1']"); await p.waitForTimeout(300); ok((await cmds("newsack")).length === 1, "new sack sent after a question");
  await go("firmware"); await p.click("#cloud"); ok(await until("#pick", "[0-9a-f]{64}"), "firmware: newest downloaded, SHA-256 checked"); await p.click("#go"); ok(await until("#term", "Done", 60000) && await p.evaluate(() => mock.ota.got === mock.ota.size), "firmware: every byte sent over Bluetooth"); await shot("firmware");
  await p.setInputFiles("#file", path.join(ROOT, "site/firmware/feedguard-1.0.0.bin")); await p.waitForTimeout(400); ok(/feedguard-1\.0\.0\.bin/.test(await txt("#pick")), "firmware: local .bin file");
  await go("usb"); await p.click("#get"); ok(await until("#term", "is ready") && await p.evaluate(async () => !!(await import(new URL("vendor/esptool.js", location.href))).ESPLoader), "usb: all parts downloaded and checked, flasher loads"); await shot("usb"); await go("serial"); await shot("serial");
  await go("api"); await p.selectOption("#pre", "2"); await p.click("#f button:has-text('Send')"); await p.waitForTimeout(700); ok(/"sacks"/.test(await txt("#out")) && /200/.test(await txt("#st")), "api tester: GET /home"); await shot("api");

  // simulator
  await go("simulator"); await p.selectOption("#speed", "0");
  const play = async kind => { await p.selectOption("#kind", kind); await p.click("#go"); await until("#msg", "played|agree|Not sent", 60000); await p.waitForTimeout(200); return [await txt("#big"), await txt("#ev"), await txt("#msg")]; };
  let r = await play("dry"); ok(/Fine/.test(r[0]) && !/Use first|Do not feed/.test(r[1]), "simulator: dry stays fine");
  r = await play("moved"); ok(/new sack/.test(r[1]) && (r[1].match(/Learning/g) || []).length === 2, "simulator: moved starts learning again"); await shot("sim-moved");
  r = await play("wifi"); ok(/Wi-Fi lost/.test(r[1]) && /Wi-Fi is back/.test(r[1]), "simulator: Wi-Fi lost and back"); r = await play("lowbat"); ok(/Battery is low/.test(r[1]), "simulator: low battery");
  await p.check("#cloud"); await p.selectOption("#speed", "2"); await p.selectOption("#kind", "damp"); await p.click("#go"); await p.waitForTimeout(8000); await shot("sim-playing"); await until("#msg", "agree|Not sent", 60000); r = [await txt("#big"), await txt("#ev"), await txt("#msg")];
  ok(/Do not feed/.test(r[0]) && /Use first/.test(r[1]) && /The server agrees/.test(r[2]), "simulator: damp goes amber, red, and the server agrees: " + r[2]); await shot("sim-damp");
  const all = (await api("/devices", null, sess)).devices, sim = all.find(x => x.id.startsWith("f00d")); ok(sim?.virtual && sim.rows === 672, "simulator: virtual probe in the account with 672 rows"); ok((await api("/alerts", null, sess)).alerts.some(a => a.level === "red"), "simulator: the account got a red alert");
  await p.selectOption("#speed", "0"); for (const k of ["moved", "wifi"]) { r = await play(k); ok(/The server agrees/.test(r[2]), `simulator: ${k} sent, ${r[2]}`); }
  ok((await api("/devices", null, sess)).devices.filter(x => x.id.startsWith("f00d")).length === 1, "simulator: a new run replaces the old simulated probe");
  await p.click("#csv"); await p.waitForTimeout(300); ok(fs.readFileSync(file, "utf8").split("\n").length === 674, "simulator: CSV file saved"); await p.click("#drop"); await p.waitForTimeout(900); ok(!(await api("/devices", null, sess)).devices.some(x => x.virtual) && (await api("/sacks?status=all", null, sess)).sacks.length === 1, "simulator: probe and its sacks removed");
  await go("account"); await p.waitForTimeout(500); await shot("account"); await p.click("#out"); await p.waitForTimeout(500); ok(await until("#acctPill", "Signed out"), "signed out");
  await p.evaluate(() => fgTheme.set("dark")); await go("simulator"); await shot("dark"); await p.click("[data-sec=help]"); await p.waitForTimeout(300); await shot("dark-help");
  await p.evaluate(() => { localStorage["fg-i18n:hi"] = JSON.stringify({ v: fgI18n.version, d: { Dashboard: "डैशबोर्ड", Help: "मदद" } }); localStorage["fg-lang"] = "hi"; location.reload(); }); await p.waitForTimeout(2500);
  ok(/मदद/.test(await txt(".sections")) && await app.evaluate(({ Menu }) => Menu.getApplicationMenu().items[0].submenu.items[0].label) === "डैशबोर्ड", "another language: top bar and app menu are translated");
  ok(!errors.length, "no errors in the window " + errors.slice(0, 5).join(" | "));
} catch (e) { ok(false, e.stack); }
await app.close().catch(() => {}); server.kill(); fs.rmSync(profile, { recursive: true, force: true });
console.log(bad ? `${bad} failed` : "all passed"); process.exit(bad ? 1 : 0);
