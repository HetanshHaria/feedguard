/* The window: top bar, the three sections, and the router for the developer tools. */
import { $, $$, DEV, BASE, VER, icon, probe, acct, store, onChange, esc, toast } from "./lib.js";
import { stateIcon, STATE_WORD } from "./icons.js";
import * as probeTools from "./tools-probe.js";
import * as firmwareTools from "./tools-firmware.js";
import * as testTools from "./tools-test.js";
const TOOLS = { ...probeTools, ...firmwareTools, ...testTools };

$$("[data-ic]").forEach(e => { e.innerHTML = icon(e.dataset.ic, 20); });
$$("[data-st]").forEach(e => { e.innerHTML = `${stateIcon(+e.dataset.st)}<span>${STATE_WORD[e.dataset.st]}</span>`; });
$("#ver").textContent = `FeedGuard ${VER}`;
$("#foot").textContent = DEV ? `FeedGuard ${VER} · ${DEV.info.platform}-${DEV.info.arch} · Electron ${DEV.info.electron}` : "";

/* ---------- top bar ---------- */
function pill(id, ic, on, text, own) { const p = $(id); p.classList.toggle("on", on); p.innerHTML = `${icon(ic, 18)}<span ${own ? "data-no-tr" : ""}>${esc(text)}</span>`; }
function pills() {
  const i = probe.info; probe.connected ? pill("#probePill", "bluetooth", true, `${probe.name || "FeedGuard"}${i?.bat != null ? ` · ${i.bat}%` : ""}`, true) : pill("#probePill", "bluetooth", false, "No probe");
  acct.session ? pill("#acctPill", "user", true, acct.me?.email || "", true) : pill("#acctPill", "user", false, "Signed out");
}
$("#probePill").onclick = () => tool("devices"); $("#acctPill").onclick = () => tool("account");
/* Draw the tool again when a probe or an account comes or goes, except the tools that run on their own. */
let was = null; onChange(() => { pills(); const k = `${probe.connected}|${!!acct.session}`; if (was !== null && k !== was && section === "tools" && !/simulator|serial|usb|api/.test(location.hash)) route(); was = k; });

/* ---------- sections ---------- */
let section = "", wv = null, failed = false;
function show(s) {
  section = s; store.set("section", s);
  $$(".sections button").forEach(b => { b.classList.toggle("on", b.dataset.sec === s); b.setAttribute("aria-current", b.dataset.sec === s); });
  $$(".sec").forEach(x => x.classList.toggle("hide", x.id !== "sec-" + s));
  if (s === "dashboard") dash(); if (s === "tools") route(); if (s === "help") help(); else $("#video").pause();
}
const tool = name => { history.replaceState(null, "", "#/" + name); show("tools"); };
$$("[data-sec]").forEach(b => b.onclick = () => show(b.dataset.sec));
$$("[data-go]").forEach(b => b.onclick = () => show(b.dataset.go));

function offline(yes) { failed = yes; $("#dashOffline").classList.toggle("hide", !yes); $("#dashHost").classList.toggle("hide", yes); }
function dash(reload) {
  if (!DEV) return;
  if (!wv) {
    wv = document.createElement("webview"); wv.src = BASE + "/app/"; wv.setAttribute("allowpopups", "");
    wv.addEventListener("did-start-loading", () => { failed = false; });
    wv.addEventListener("did-fail-load", e => { if (e.isMainFrame && e.errorCode !== -3) offline(true); });
    wv.addEventListener("did-finish-load", () => { if (!failed) offline(false); });
    $("#dashHost").append(wv);
  } else if (reload) { offline(false); wv.loadURL(BASE + "/app/").catch(() => {}); }
}
$("#dBack").onclick = () => wv?.canGoBack() && wv.goBack();
$("#dHome").onclick = $("#dRetry").onclick = () => dash(true);
$("#dReload").onclick = () => failed ? dash(true) : wv?.reload();
addEventListener("online", () => { if (failed) dash(true); });

/* ---------- help ---------- */
function help() {
  const v = $("#video"); if (v.src) return;
  v.poster = BASE + "/media/feedguard-setup.jpg"; v.src = BASE + "/media/feedguard-setup.mp4";
  v.onerror = () => { v.classList.add("hide"); $("#videoOff").classList.remove("hide"); v.removeAttribute("src"); };
  v.onloadedmetadata = () => $("#videoOff").classList.add("hide"); v.classList.remove("hide");
}
$("#hSupport").onclick = () => DEV?.openExternal(BASE + "/support/");
$("#hUpdate").onclick = () => DEV && window.fgDesktop.checkUpdate();

/* ---------- developer tools: each tool draws into <main> and may return a clean-up function ---------- */
let leave = null;
function route() {
  try { leave?.(); } catch (e) { console.error(e); } leave = null;
  const name = location.hash.slice(2), key = Object.hasOwn(TOOLS, name) ? name : "devices";
  $$("#toolNav a").forEach(a => a.classList.toggle("on", a.hash === "#/" + key));
  const v = $("#view").cloneNode(false); $("#view").replaceWith(v);
  try { leave = TOOLS[key](v); } catch (e) { console.error(e); toast(e.message); }
}
addEventListener("hashchange", () => section === "tools" ? route() : show("tools"));

DEV?.onNav((what, arg) => {
  if (what === "tool") tool(arg);
  else if (what === "reload") section === "dashboard" ? $("#dReload").click() : location.reload();
  else if (what === "inspect") { show("dashboard"); wv.openDevTools(); }
  else show(what);
});
/* The app menu speaks the chosen language too: send the translated words to main.js. */
window.fgI18n?.ready.then(() => DEV?.setWords(Object.fromEntries($$("#words li").map(li => [li.dataset.w, window.fgI18n.t(li.dataset.w)]))));
pills(); was = `${probe.connected}|${!!acct.session}`;
show(location.hash.length > 2 ? "tools" : ["dashboard", "tools", "help"].find(s => s === store.get("section")) || "dashboard");
