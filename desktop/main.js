/* FeedGuard for Windows and macOS.

   The window is a small local shell (ui/shell.html, works offline) with three sections:
     * Dashboard: the live farmer app (<site>/app/) in a <webview>, so a website deploy updates it at once;
     * Developer tools: local pages that talk to a probe over Bluetooth or USB, and to the API;
     * Help: getting started and the setup video.

   The installer updates itself too: on start and every 6 hours the app asks /api/app/latest. A newer
   installer is downloaded, checked against the published SHA-256, and only then run.

   Web Bluetooth and Web Serial come from Chromium. Electron has no built-in device picker, so the
   pickers below are attached to every page. Only our own pages can use them. */
const { app, BrowserWindow, ipcMain, dialog, shell, Menu, session, net, nativeTheme } = require("electron");
const path = require("path"), fs = require("fs"), os = require("os"), crypto = require("crypto"), { fileURLToPath } = require("url");

const BASE = (process.env.FEEDGUARD_URL || "https://feedguard-khetlabs.netlify.app").replace(/\/+$/, "");
const ORIGIN = new URL(BASE).origin, VERSION = app.getVersion(), IS_MAC = process.platform === "darwin";
const PRELOAD = path.join(__dirname, "preload.js"), SHELL_FILE = path.join(__dirname, "ui", "shell.html");
let win = null, words = {};
const L = s => words[s] || s;      // the shell sends these sentences back translated (see "fg:words")

if (!app.requestSingleInstanceLock()) app.quit();
app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

/* ---------- what we trust: files inside this app, and the FeedGuard website ---------- */
function isOurFile(url) {
  try { return url.startsWith("file:") && !path.relative(__dirname, fileURLToPath(url.split(/[?#]/)[0])).startsWith(".."); } catch { return false; }
}
function isOurSite(url) { try { return new URL(url).origin === ORIGIN; } catch { return false; } }
const trusted = url => !!url && (isOurFile(url) || isOurSite(url));
const sender = e => e.senderFrame?.url || e.sender.getURL();
const localOnly = e => { if (!isOurFile(sender(e))) throw new Error("not allowed"); };
const openOutside = url => { if (/^(https?|mailto|tel|whatsapp):/i.test(url)) shell.openExternal(url); };
const background = () => nativeTheme.shouldUseDarkColors ? "#0b1220" : "#f7f8f4";

function createWindow() {
  win = new BrowserWindow({
    width: 1360, height: 880, minWidth: 980, minHeight: 620, title: "FeedGuard", backgroundColor: background(), icon: path.join(__dirname, "build", "icon.png"),
    webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: true, webviewTag: true, backgroundThrottling: false }
  });
  // Windows shows no menu bar (the top bar has everything), but its keyboard shortcuts still work.
  if (!IS_MAC) win.setMenuBarVisibility(false);
  win.loadFile(SHELL_FILE);
  win.on("closed", () => { win = null; });
}

app.on("web-contents-created", (_e, wc) => {
  wc.on("will-attach-webview", (event, prefs, params) => {
    if (!isOurSite(params.src)) return event.preventDefault();
    Object.assign(prefs, { preload: PRELOAD, nodeIntegration: false, contextIsolation: true, sandbox: true });
  });
  const inside = url => wc.getType() === "webview" ? isOurSite(url) : isOurFile(url);
  wc.on("will-navigate", (e, url) => { if (!inside(url)) { e.preventDefault(); openOutside(url); } });
  wc.setWindowOpenHandler(({ url }) => {
    if (wc.getType() === "webview" && isOurSite(url) && new URL(url).pathname.startsWith("/app/")) wc.loadURL(url);
    else openOutside(url);
    return { action: "deny" };
  });
  bluetoothChooser(wc);
});

/* ---------- device pickers ---------- */
const box = (message, detail = "", type = "info") => win && dialog.showMessageBox(win, { type, message, detail });
async function choose(question, items, label) {
  if (items.length === 1) return items[0];
  const r = await dialog.showMessageBox(win, { type: "question", message: question, buttons: [...items.map(label), L("Cancel")], cancelId: items.length });
  return items[r.response];
}
/* Chromium calls this again and again while scanning: collect for 4 seconds, then ask. */
function bluetoothChooser(wc) {
  let found = new Map(), done = null, timer = null;
  wc.on("select-bluetooth-device", (event, devices, callback) => {
    event.preventDefault(); done = callback;
    for (const d of devices) found.set(d.deviceId, d);
    timer ||= setTimeout(async () => {
      const list = [...found.values()], cb = done; found = new Map(); timer = null;
      if (!list.length) { cb(""); return box(L("No probe found"), L("Press the probe's button to turn its Bluetooth on, and keep it within 2 metres. To add a new probe, hold the button for 2 seconds.") + (IS_MAC ? "\n\n" + L("On a Mac, allow Bluetooth for FeedGuard in System Settings, Privacy & Security.") : "")); }
      cb((await choose(L("Which probe?"), list, d => d.deviceName || d.deviceId))?.deviceId || "");
    }, 4000);
  });
}
function serialChooser() {
  session.defaultSession.on("select-serial-port", async (event, ports, _wc, callback) => {
    event.preventDefault();
    if (!ports.length) { callback(""); return box(L("No USB device found"), L("Connect the probe with a USB-C data cable. Some cables only charge.")); }
    const esp = ports.filter(p => String(p.vendorId) === "12346" || /esp|jtag|usb serial|cp210|ch34/i.test(p.displayName || ""));      // 0x303A = Espressif
    callback((await choose(L("Which USB port?"), esp.length ? esp : ports, p => p.displayName || p.portName))?.portId || "");
  });
}

/* Only our own pages get Bluetooth, serial, location, notifications and the clipboard. */
function permissions() {
  const s = session.defaultSession, local = o => !o || o === "null" || o.startsWith("file:");
  const ok = (wc, origin) => local(origin) ? isOurFile(wc?.getURL() || "") : isOurSite(origin);
  s.setPermissionCheckHandler((wc, perm, origin) => ok(wc, origin) && ["serial", "bluetooth", "geolocation", "notifications", "clipboard-sanitized-write"].includes(perm));
  s.setPermissionRequestHandler((wc, perm, cb) => cb(trusted(wc.getURL()) && ["geolocation", "notifications", "clipboard-sanitized-write"].includes(perm)));
  s.setDevicePermissionHandler(d => (d.origin.startsWith("file:") || isOurSite(d.origin)) && ["serial", "bluetooth"].includes(d.deviceType));
  s.setBluetoothPairingHandler((_d, cb) => cb({ confirmed: true }));
}

/* ---------- network for the local pages: they are file://, so calls go through here, to our site only ---------- */
function request({ method = "GET", url, headers = {}, body = null, binary = false }) {
  return new Promise((res, rej) => {
    const full = new URL(url, BASE);
    if (full.origin !== ORIGIN) return rej(new Error("Only " + ORIGIN + " can be reached from the developer tools"));
    const t0 = Date.now(), r = net.request({ method, url: full.toString(), redirect: "follow" }), chunks = [];
    for (const [k, v] of Object.entries(headers)) r.setHeader(k, v);
    r.on("error", rej);
    r.on("response", resp => {
      resp.on("error", rej); resp.on("data", c => chunks.push(c));
      resp.on("end", () => {
        const buf = Buffer.concat(chunks), out = { status: resp.statusCode, ms: Date.now() - t0, type: String(resp.headers["content-type"] || "") };
        if (binary) out.data = new Uint8Array(buf); else { out.text = buf.toString("utf8"); try { out.json = JSON.parse(out.text); } catch {} }
        res(out);
      });
    });
    if (body != null) r.write(body);
    r.end();
  });
}
ipcMain.handle("fg:request", (e, opts) => { localOnly(e); return request(opts); });
ipcMain.handle("fg:saveFile", async (e, name, data) => {
  localOnly(e);
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath("downloads"), String(name).replace(/[\\/:*?"<>|]/g, "_")) });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, data); return r.filePath;
});
ipcMain.handle("fg:openExternal", (e, url) => { if (trusted(sender(e))) openOutside(String(url)); });
ipcMain.on("fg:info", e => { e.returnValue = { version: VERSION, platform: process.platform, arch: process.arch, base: BASE, electron: process.versions.electron }; });
ipcMain.on("fg:theme", (e, mode) => { if (!trusted(sender(e))) return; nativeTheme.themeSource = mode === "light" || mode === "dark" ? mode : "system"; win?.setBackgroundColor(background()); });
ipcMain.on("fg:words", (e, w) => { localOnly(e); words = Object.fromEntries(Object.entries(w || {}).filter(([, v]) => typeof v === "string")); menu(); });

/* ---------- installer updates ---------- */
let updating = false;
async function latest() {
  const r = await request({ url: `/api/app/latest?platform=${IS_MAC ? "mac" : "desktop"}&v=${VERSION}` });
  if (!r.json || r.status !== 200) throw new Error("HTTP " + r.status);
  return r.json.update && /^https:\/\//.test(r.json.url) && (IS_MAC ? /\.(dmg|zip)(\?|$)/i : /\.exe(\?|$)/i).test(r.json.url) ? r.json : null;
}
async function checkUpdate(manual = false) {
  try {
    const j = await latest();
    if (!j) { if (manual) box(L("You have the latest version"), "FeedGuard " + VERSION); return; }
    const r = await dialog.showMessageBox(win, { type: "info", message: L("A new version of FeedGuard is ready"), detail: `${VERSION} → ${j.latest}\n\n${j.notes || ""}`,
      buttons: j.required ? [L("Update now")] : [L("Update now"), L("Later")], cancelId: 1 });
    if (r.response === 0) await installUpdate(j);
  } catch (e) { if (manual) box(L("Could not check for updates"), String(e.message || e), "warning"); }
}
/* j always comes from our own server, never from the page that asked. */
async function installUpdate(j) {
  if (!j || updating) return;
  updating = true;
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "feedguard-")), `FeedGuard-${String(j.latest).replace(/[^0-9.]/g, "")}.${j.url.match(/\.(exe|dmg|zip)(\?|$)/i)[1].toLowerCase()}`);
  try {
    const hash = crypto.createHash("sha256");
    await new Promise((res, rej) => {
      const req = net.request({ url: j.url, redirect: "follow" });
      req.on("error", rej);
      req.on("response", resp => {
        if (resp.statusCode !== 200) return rej(new Error("HTTP " + resp.statusCode));
        const total = +resp.headers["content-length"] || 0, out = fs.createWriteStream(file); let got = 0;
        out.on("error", rej); resp.on("error", rej); resp.on("aborted", () => rej(new Error("The download was cut off")));
        resp.on("data", c => { out.write(c); hash.update(c); got += c.length; if (total) win?.setProgressBar(got / total); });
        resp.on("end", () => out.end(res));
      });
      req.end();
    });
    if (!j.sha256 || hash.digest("hex") !== String(j.sha256).toLowerCase()) {
      fs.unlinkSync(file);
      return box(L("Update not installed"), L("The downloaded file did not match its published checksum, so it was deleted. Your current version keeps working."), "error");
    }
    if (IS_MAC) { shell.showItemInFolder(file); return box(L("Update downloaded"), L("Open the file and drag FeedGuard into Applications, replacing the old one. Then open it again.")); }
    const err = await shell.openPath(file);
    if (err) throw new Error(err);
    setTimeout(() => app.quit(), 1500);
  } catch (e) { box(L("Update failed"), String(e.message || e), "error"); }
  finally { updating = false; win?.setProgressBar(-1); }
}
ipcMain.handle("fg:installUpdate", async e => { if (trusted(sender(e))) await installUpdate(await latest().catch(() => null)); });
ipcMain.handle("fg:checkUpdate", e => { if (trusted(sender(e))) return checkUpdate(true); });

/* ---------- menu ---------- */
const TOOLS = [["devices", "Devices"], ["console", "Bluetooth console"], ["live", "Live readings"], ["config", "Settings editor"], ["wifi", "Wi-Fi setup"], ["log", "Log"], ["care", "Calibrate and new sack"],
  ["firmware", "Firmware update"], ["usb", "USB flasher"], ["serial", "Serial monitor"], ["simulator", "Probe simulator"], ["api", "API tester"], ["account", "Cloud account"]];
const nav = (what, arg) => win?.webContents.send("fg:nav", what, arg);
function menu() {
  const quit = { role: "quit", label: L("Quit") }, item = (label, click, accelerator) => ({ label: L(label), click, accelerator }), line = { type: "separator" };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: "FeedGuard", submenu: [
      item("Dashboard", () => nav("dashboard"), "CmdOrCtrl+1"), item("Developer tools", () => nav("tools"), "CmdOrCtrl+2"), item("Help", () => nav("help"), "CmdOrCtrl+3"), line,
      item("Reload", () => nav("reload"), "F5"), item("Check for updates", () => checkUpdate(true)), line, quit] },
    { label: L("Edit"), submenu: ["undo", "redo", "cut", "copy", "paste", "selectAll"].map(role => ({ role })) },
    { label: L("View"), submenu: [{ role: "zoomIn" }, { role: "zoomOut" }, { role: "resetZoom" }, { role: "togglefullscreen" }, line,
      { label: "Inspect this window", accelerator: IS_MAC ? "Alt+Cmd+I" : "Ctrl+Shift+I", click: () => win?.webContents.toggleDevTools() }, { label: "Inspect the dashboard", click: () => nav("inspect") }] },
    { label: L("Developer tools"), submenu: TOOLS.map(([k, l]) => ({ label: l, click: () => nav("tool", k) })) }
  ]));
}

app.whenReady().then(() => {
  permissions(); serialChooser(); menu(); createWindow();
  setTimeout(checkUpdate, 8000, false); setInterval(checkUpdate, 6 * 3600e3, false);
});
app.on("window-all-closed", () => app.quit());
