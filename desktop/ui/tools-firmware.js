/* Firmware over Bluetooth, first install over USB, and the serial monitor. */
import { $, esc, icon, btn, head, sleep, toast, ask, onClick, save, stamp, sha256, api, acct, download, probe, needProbe, DEV } from "./lib.js";

const kb = n => Math.round(n / 1024) + " KB";
function logger(el) { return (s, cls = "") => { const d = document.createElement("div"); d.className = cls; d.textContent = s; el.append(d); el.scrollTop = 1e9; }; }

/* ---------- update over Bluetooth ---------- */
export function firmware(v) {
  v.innerHTML = head("Firmware update", "Update a probe over Bluetooth. The probe checks the SHA-256 itself; if the transfer breaks, the old firmware keeps running.");
  if (needProbe(v)) return;
  v.insertAdjacentHTML("beforeend", `<div class="card"><p>This probe has <b data-no-tr>${esc(probe.info.fw)}</b>.</p><div class="row"><select id="ch" aria-label="Channel" style="width:auto"><option value="stable">Stable</option><option value="beta">Beta</option></select>${btn("cloud", "download", "Get the newest from the website")}<label class="btn ghost">${icon("file", 18)}<span>Use a .bin file</span><input type="file" id="file" accept=".bin" hidden></label></div>
    <div id="pick"></div><div class="row">${btn("go", "upload", "Update the probe")}<span id="pc"></span></div><div class="bar"><i id="bar" style="width:0"></i></div><p class="muted" style="margin:12px 0 0">Keep the probe within 2 metres and the battery above 30 %. This takes a few minutes.</p></div><pre class="term" id="term" style="height:180px"></pre>`);
  const say = logger($("#term", v)); let image = null; $("#go", v).disabled = true;
  const use = (data, sha, version, from) => {
    if (data[0] !== 0xE9) throw new Error("This is not an ESP32 firmware file");
    image = { data, sha, version }; $("#go", v).disabled = false;
    $("#pick", v).innerHTML = `<div class="kv" style="margin:14px 0"><b>File</b><span data-no-tr>${esc(from)}</span><b>Size</b><span>${kb(data.length)}</span><b>SHA-256</b><span class="mono">${sha}</span></div>`;
  };
  onClick(v, "cloud", async () => {
    const f = (await api("/firmware/latest?channel=" + $("#ch", v).value, null, { token: null })).firmware; if (!f) throw new Error("No firmware is published");
    const { data, sha } = await download(f.url, f.sha256); use(data, sha, f.version, `FeedGuard ${f.version} (${f.channel})`); say(`Downloaded ${f.version}, ${data.length} bytes, SHA-256 is right`, "in");
  });
  $("#file", v).onchange = async e => { const f = e.target.files[0]; if (!f) return; try { const d = new Uint8Array(await f.arrayBuffer()); use(d, await sha256(d), "", f.name); } catch (x) { toast(x.message); } };
  onClick(v, "go", async () => {
    if (probe.info.bat != null && probe.info.bat < 30 && !await ask("The battery is low", "Charge the probe first if you can.", "Update anyway")) return;
    say("Sending…", "out");
    try {
      await probe.ota(image.data, image.sha, (p, bps) => { $("#bar", v).style.width = p * 100 + "%"; $("#pc", v).textContent = `${Math.round(p * 100)} %, ${kb(bps)}/s`; });
      say("Done. The probe restarts with the new firmware.", "in"); toast("The probe is updated");
      if (image.version && acct.session) await api(`/devices/${probe.info.id}/firmware-done`, { version: image.version }).catch(() => {});
    } catch (e) { say(e.message, "err"); throw e; }
  });
}

/* ---------- USB flasher ---------- */
const binStr = u8 => { let s = ""; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192)); return s; };
const serialOk = () => { if (!navigator.serial) throw new Error("USB is not available here"); if (mon.port) throw new Error("Stop the serial monitor first"); };
export function usb(v) {
  v.innerHTML = head("USB flasher", "Put FeedGuard on a new ESP32-C3 board, or rescue one that does not start. Use a USB-C data cable.");
  v.insertAdjacentHTML("beforeend", `<div class="card"><div class="row">${btn("get", "download", "1. Get the firmware")}${btn("go", "zap", "2. Connect and install")}${btn("chip", "cpu", "Only read the chip", "ghost")}</div><div class="row"><label class="check"><input type="checkbox" id="erase"> Erase everything first</label><label class="check">Speed <select id="baud" style="width:auto"><option>115200</option><option selected>460800</option><option>921600</option></select></label><span id="pc"></span></div><div class="bar"><i id="bar" style="width:0"></i></div><p class="muted" style="margin:12px 0 0">If the board does not answer: hold BOOT, press RESET, let go of BOOT, and try again.</p></div><pre class="term" id="term"></pre>`);
  const say = logger($("#term", v)); let parts = null; $("#go", v).disabled = true;
  const session = async work => {
    serialOk();
    const { ESPLoader, Transport } = await import("./vendor/esptool.js"), transport = new Transport(await navigator.serial.requestPort(), true);
    try {
      const loader = new ESPLoader({ transport, baudrate: +$("#baud", v).value, terminal: { clean() {}, writeLine: say, write: say } });
      say("Found " + await loader.main(), "in"); await work(loader);
      try { await loader.after("hard_reset"); } catch { await transport.setRTS(true); await sleep(100); await transport.setRTS(false); }
    } finally { await transport.disconnect().catch(() => {}); }
  };
  const guard = f => async () => { try { await f(); } catch (e) { say(e.message, "err"); throw e; } };
  onClick(v, "get", guard(async () => {
    const r = await DEV.request({ url: "/firmware/stable.json" }), m = r.json?.usb_flash; if (!m) throw new Error("Could not read the firmware list");
    const got = []; for (const p of m.parts) { const { data } = await download(p.file, p.sha256); got.push({ data, address: p.offset }); say(`0x${p.offset.toString(16).padStart(5, "0")}  ${p.file.split("/").pop()}  ${data.length} bytes, SHA-256 is right`, "in"); }
    parts = got; $("#go", v).disabled = false; say(`FeedGuard ${m.version} for ${m.chip} is ready`);
  }));
  onClick(v, "chip", guard(() => session(async l => say("MAC " + await l.chip.readMac(l)))));
  onClick(v, "go", guard(async () => {
    const eraseAll = $("#erase", v).checked;
    if (eraseAll && !await ask("Erase everything first?", "The log, Wi-Fi names and account on the board are deleted.", "Erase and install")) return;
    await session(l => l.writeFlash({ fileArray: parts.map(p => ({ data: binStr(p.data), address: p.address })), flashSize: "keep", flashMode: "keep", flashFreq: "keep", eraseAll, compress: true,
      reportProgress: (i, n, all) => { const p = Math.round((i + n / all) / parts.length * 100); $("#bar", v).style.width = p + "%"; $("#pc", v).textContent = p + " %"; } }));
    say("Done. The board restarts as a FeedGuard probe.", "in"); toast("Installed");
  }));
}

/* ---------- serial monitor: keeps running while other tools are open ---------- */
const mon = { port: null, reader: null, lines: [], show: null };
const line = (s, cls = "") => { const l = { t: new Date().toTimeString().slice(0, 8), s, cls }; mon.lines.push(l); if (mon.lines.length > 3000) mon.lines.shift(); mon.show?.(l); };
async function listen(baud) {
  const dec = new TextDecoder(); let buf = "", port = mon.port;
  try {
    await port.open({ baudRate: baud }); line("Connected", "in"); mon.reader = port.readable.getReader();
    for (;;) { const { value, done } = await mon.reader.read(); if (done) break; buf += dec.decode(value, { stream: true }); const a = buf.split(/\r?\n/); buf = a.pop(); a.forEach(s => line(s, /error|fail/i.test(s) ? "err" : "")); }
  } catch (e) { line(e.message, "err"); }
  try { mon.reader?.releaseLock(); await port.close(); } catch {}
  mon.port = mon.reader = null; line("Stopped", "out"); mon.state?.();
}
export function serial(v) {
  v.innerHTML = head("Serial monitor", "What the probe prints over USB, at 115200 baud.");
  v.insertAdjacentHTML("beforeend", `<div class="card"><div class="row">${btn("start", "play", "Start")}${btn("stop", "stop", "Stop", "ghost")}${btn("save", "download", "Save", "ghost")}${btn("wipe", "trash", "Clear the screen", "ghost")}</div></div><pre class="term" id="term" style="height:calc(100vh - 290px)"></pre>`);
  const term = $("#term", v), say = logger(term); mon.show = l => say(`${l.t}  ${l.s}`, l.cls); mon.lines.slice(-500).forEach(mon.show);
  mon.state = () => { $("#start", v).disabled = !!mon.port; $("#stop", v).disabled = !mon.port; }; mon.state();
  $("#start", v).onclick = async () => { try { serialOk(); mon.port = await navigator.serial.requestPort(); mon.state(); listen(115200); } catch (e) { if (e.name !== "NotFoundError") toast(e.message); } };
  $("#stop", v).onclick = () => mon.reader?.cancel();
  onClick(v, "save", () => save(`feedguard-serial-${stamp()}.txt`, mon.lines.map(l => `${l.t}  ${l.s}`).join("\n"))); onClick(v, "wipe", () => { mon.lines = []; term.textContent = ""; });
  return () => { mon.show = mon.state = null; };
}
