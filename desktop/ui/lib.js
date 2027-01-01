/* Small helpers shared by the shell and every developer tool. */
import { icon, stateChip } from "./icons.js";
import { Probe } from "./ble.js";
export { icon, stateChip };

export const DEV = window.fgDev, BASE = DEV?.info.base || "https://feedguard-khetlabs.netlify.app", VER = DEV?.info.version || "dev";
export const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const now = () => Math.floor(Date.now() / 1000);
export const btn = (id, ic, text, cls = "") => `<button class="btn ${cls}" id="${id}">${icon(ic, 18)}<span>${text}</span></button>`;
export const head = (title, sub) => `<h1>${title}</h1><p class="sub">${sub}</p>`;
export const time = s => s ? new Date(s * 1000).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }) : "—";
export const store = {
  get(k, d = null) { try { return JSON.parse(localStorage.getItem("fgdev." + k)) ?? d; } catch { return d; } },
  set(k, v) { v == null ? localStorage.removeItem("fgdev." + k) : localStorage.setItem("fgdev." + k, JSON.stringify(v)); }
};

let toastTimer;
export function toast(msg) {
  let t = $(".toast"); if (!t) { t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); document.body.append(t); }
  t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => t.hidden = true, 4500);
}
/* Run an action from a button: the button waits, and a problem is shown instead of thrown. */
export function onClick(root, id, fn) {
  const b = $("#" + id, root); if (!b) return;
  b.onclick = async () => { b.disabled = true; try { await fn(b); } catch (e) { toast(e.message || String(e)); } finally { b.disabled = false; } };
}
export function ask(title, text, ok) {
  return new Promise(res => {
    const bg = document.createElement("div"); bg.className = "modal-bg";
    bg.innerHTML = `<div class="modal" role="alertdialog" aria-label="${esc(title)}"><h2>${esc(title)}</h2><p>${esc(text)}</p><div class="row" style="justify-content:flex-end"><button class="btn ghost" data-a="">Cancel</button><button class="btn" data-a="1">${esc(ok)}</button></div></div>`;
    const end = v => { bg.remove(); res(v); };
    bg.onclick = e => { const a = e.target.closest("[data-a]"); if (a) end(!!a.dataset.a); else if (e.target === bg) end(false); };
    bg.onkeydown = e => { if (e.key === "Escape") end(false); };
    document.body.append(bg); $("[data-a='1']", bg).focus();
  });
}

/* ---------- files ---------- */
export async function save(name, data) { const p = await DEV.saveFile(name, data); if (p) toast("Saved " + p); return p; }
export const stamp = () => new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
export const sha256 = async buf => [...new Uint8Array(await crypto.subtle.digest("SHA-256", buf))].map(b => b.toString(16).padStart(2, "0")).join("");
export const FLAGS = { 1: "power_on", 2: "new_sack", 4: "button", 8: "wifi_lost", 16: "wifi_back", 32: "calibrated", 64: "sensor_error" };
export const flagNames = f => Object.entries(FLAGS).filter(([b]) => f & b).map(([, n]) => n);
export const csv = rows => "time_iso,unix_s,co2_ppm,rh_pct,temp_c,battery_pct,state,flags,flag_names\n" +
  rows.map(r => [new Date(r[0] * 1000).toISOString(), ...r.map(x => x ?? ""), flagNames(r[6]).join("|")].join(",")).join("\n") + "\n";

/* ---------- the FeedGuard server ---------- */
export const acct = { get session() { return store.get("session"); }, get me() { return store.get("me"); },
  set(session, me) { store.set("session", session); store.set("me", me); changed(); } };
export async function call(path, { method, body, token = acct.session, headers = {} } = {}) {
  const r = await DEV.request({ method: method || (body ? "POST" : "GET"), url: "/api" + path, body: body ? JSON.stringify(body) : null,
    headers: { "x-fg-client": "desktop/" + VER, ...(token ? { authorization: "Bearer " + token } : {}), ...(body ? { "content-type": "application/json" } : {}), ...headers } });
  if (r.status === 401 && r.json?.signin && token === acct.session) acct.set(null, null);
  return r;
}
export async function api(path, body, opts = {}) {
  const r = await call(path, { body, ...opts });
  if (r.status >= 300) throw new Error(r.json?.error || "The server answered " + r.status);
  return r.json;
}
/* Download a file from our site and check it before use. */
export async function download(url, sha) {
  const r = await DEV.request({ url, binary: true });
  if (r.status !== 200) throw new Error(`Download failed (${r.status}): ${url}`);
  const got = await sha256(r.data);
  if (!sha || got !== sha.toLowerCase()) throw new Error("The file does not match its published SHA-256, so it is not used: " + url);
  return { data: r.data, sha: got };
}

/* ---------- the probe, shared by every tool ---------- */
const subs = new Set(); export const onChange = f => { subs.add(f); return () => subs.delete(f); };
export const changed = () => subs.forEach(f => f());
export const ble = [];                                    // everything sent and received: {t, dir, k, s}
const taps = new Set(); export const onBle = f => { taps.add(f); return () => taps.delete(f); };
function tap(dir, k, data) {
  const s = typeof data === "string" ? data.replace(/("(?:pass|token)":")(?:[^"\\]|\\.)*/g, "$1•••") : `${data.length} bytes`;      // no secrets in the log
  const e = { t: Date.now(), dir, k, s }; ble.push(e); if (ble.length > 2000) ble.shift(); taps.forEach(f => f(e));
}
export const probe = new Probe();
export function wrap(t) {       // log what goes over the air, without changing ble.js
  const { write, subscribe, read } = t;
  t.write = (k, d, n) => { if (k !== "otad") tap("out", k, d); return write.call(t, k, d, n); };
  t.subscribe = (k, cb) => subscribe.call(t, k, s => { tap("in", k, s); cb(s); });
  t.read = async k => { const s = await read.call(t, k); tap("in", k, s); return s; };
  probe.t = t;
}
wrap(probe.t);
probe.onInfo = changed;
probe.onDisconnect = () => { toast("The probe is disconnected"); changed(); };
export async function connect() { await probe.connect(); toast("Connected to " + probe.name); changed(); }
/* A tool that needs a probe: show the connect card until there is one. */
export function needProbe(v) {
  if (probe.connected) return false;
  v.insertAdjacentHTML("beforeend", `<div class="card empty"><div class="big">${icon("bluetooth", 22)}</div><h3>No probe connected</h3><p>Press the button on the probe to turn its Bluetooth on for 90 seconds. Keep it within 2 metres.</p>${btn("connect", "bluetooth", "Connect a probe")}</div>`);
  onClick(v, "connect", connect); return true;
}

/* ---------- line chart (SVG): series [{name, color, pts:[[t, v|null]], dash}], marks [{t, text}] ---------- */
export function chart(el, { series, from, to, unit, marks = [], h = 230, min, max }) {
  const W = Math.max(320, el.clientWidth || 800), L = 52, R = 12, T = 20, B = 26, vals = series.flatMap(s => s.pts.map(p => p[1])).filter(v => v != null);
  const lo0 = Math.min(min ?? Infinity, ...vals), hi0 = Math.max(max ?? -Infinity, ...vals);
  if (!isFinite(lo0) || !isFinite(hi0)) { el.innerHTML = `<p class="muted">No readings yet.</p>`; return; }
  const raw = (hi0 - lo0 || 1) / 4, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].map(m => m * mag).find(s => s >= raw), lo = Math.floor(lo0 / step) * step, hi = Math.max(Math.ceil(hi0 / step) * step, lo + step);
  const X = t => L + (t - from) / (to - from || 1) * (W - L - R), Y = v => T + (hi - v) / (hi - lo) * (h - T - B), f = n => n.toFixed(1);
  let g = ""; for (let v = lo; v <= hi + step / 2; v += step) g += `<path d="M${L} ${f(Y(v))}H${W - R}" stroke="var(--line)"/><text x="${L - 8}" y="${f(Y(v) + 4)}" text-anchor="end">${+v.toFixed(2)}</text>`;
  const days = (to - from) / 86400, n = days > 1.5 ? Math.min(8, Math.round(days)) : 5;
  for (let i = 0; i <= n; i++) { const t = from + (to - from) * i / n; g += `<text x="${f(X(t))}" y="${h - 7}" text-anchor="${i === n ? "end" : i ? "middle" : "start"}">${days > 1.5 ? new Date(t * 1000).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : new Date(t * 1000).toTimeString().slice(0, 5)}</text>`; }
  for (const m of marks) g += `<path d="M${f(X(m.t))} ${T}V${h - B}" stroke="var(--muted)" stroke-dasharray="2 4"/><text x="${f(X(m.t) + (X(m.t) > W - 130 ? -5 : 5))}" y="13" ${X(m.t) > W - 130 ? 'text-anchor="end"' : ""}>${esc(m.text)}</text>`;
  for (const s of series) {
    let d = "", pen = false; for (const [t, v] of s.pts) { if (v == null) { pen = false; continue; } d += `${pen ? "L" : "M"}${f(X(t))} ${f(Y(v))}`; pen = true; }
    g += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2.2" stroke-linejoin="round" ${s.dash ? 'stroke-dasharray="7 5"' : ""}/>`;
  }
  el.innerHTML = `<svg width="${W}" height="${h}" style="display:block;font:13px var(--font);fill:var(--muted)" role="img" aria-label="${esc(series[0].name)}">${g}<path class="x" stroke="var(--ink)" d=""/></svg>
    <div class="legend">${series.map(s => `<span><i class="dash" style="border-color:${s.color};border-top-style:${s.dash ? "dashed" : "solid"}"></i>${esc(s.name)}</span>`).join("")}<span class="at grow" style="justify-content:flex-end" data-no-tr></span></div>`;
  const near = (pts, t) => pts.reduce((a, p) => !a || Math.abs(p[0] - t) < Math.abs(a[0] - t) ? p : a, null);
  el.firstChild.onmousemove = e => {
    const t = from + (e.offsetX - L) / (W - L - R) * (to - from), p = near(series[0].pts, t); if (!p) return;
    $(".x", el).setAttribute("d", `M${f(X(p[0]))} ${T}V${h - B}`);
    $(".at", el).textContent = time(p[0]) + "  " + series.filter(s => !s.dash).map(s => `${s.name} ${near(s.pts, p[0])?.[1] ?? "—"} ${s.unit || unit}`).join("  ");
  };
}
