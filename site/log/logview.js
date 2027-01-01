/* Shows one sack of a feed-safety log. Used by the dairy app and by the signed log links. */
import { icon, stateChip, STATE_ADVICE } from "/assets/icons.js";
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const U = s => `<span data-no-tr>${esc(s)}</span>`;            // user content: never translated
const loc = () => window.fgI18n?.locale || "en-IN";
export const when = s => s ? new Date(s * 1000).toLocaleString(loc(), { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "–";
export const day = d => new Date(d + "T12:00:00+05:30").toLocaleDateString(loc(), { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });
export const FEED = { pellets: "Cattle feed pellets", cottonseed_cake: "Cottonseed cake", maize: "Maize", groundnut_cake: "Groundnut cake", mixed: "Mixed ration", chaff: "Chaff", other: "Other feed" };
const WHY = [[1, "CO₂ is above normal"], [2, "CO₂ is rising fast"], [4, "The air is damp and warm"], [8, "CO₂ is very high"], [16, "High for a long time"]];
const STATUS = { used: "Used up", discarded: "Thrown away" };
const why = w => WHY.filter(x => w & x[0]).map(x => `<div>${x[1]}</div>`).join("");

export function stateBox(s) {
  return `<div class="d-state c${s.state ?? "n"}">${stateChip(s.state)}${s.status !== "open" ? `<p>${STATUS[s.status] || ""}</p>` : `<p>${STATE_ADVICE[s.state ?? "n"]}</p>${s.state >= 2 ? `<div style="margin-top:6px">${why(s.why)}</div>` : ""}`}</div>`;
}
export function facts(s) {
  const f = [["Feed", `<span>${FEED[s.feed] || FEED.other}</span>`], ["Supplier", s.supplier && U(s.supplier)], ["Batch", s.batch && U(s.batch)], ["Bought", s.bought && U(day(s.bought))], ["Opened", s.opened && U(day(s.opened))], ["Weight", s.kg && U(s.kg + " kg")], ["Place", s.place && U(s.place)],
    ["CO₂ now", s.last && U(s.last[1] + " ppm")], ["Humidity now", s.last?.[2] != null && U(s.last[2] + "%")], ["Temperature now", s.last?.[3] != null && U(s.last[3] + " °C")], ["Last reading", s.last && U(when(s.last[0]))]];
  return `<dl class="d-facts">${f.filter(x => x[1]).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>`;
}
export function days(s) {
  if (!s.days.length) return `<p class="muted">No readings in this time.</p>`;
  const c = (l, v) => `<td><span class="lb">${l}</span>${U(v)}</td>`;
  return `<table class="d-days"><thead><tr><th>Day</th><th>State</th><th>Highest CO₂</th><th>Humidity</th><th>Temperature</th></tr></thead><tbody>${[...s.days].reverse().map(d => `<tr><td>${U(day(d.day))}</td><td>${stateChip(d.state)}</td>${c("Highest CO₂", d.co2_max + " ppm")}${c("Humidity", d.rh_max + "%")}${c("Temperature", d.t_max + " °C")}</tr>`).join("")}</tbody></table>`;
}
function event(a) {
  const q = t => t ? `<q data-no-tr>${esc(t)}</q>` : "";
  switch (a.kind) {
    case "state": return stateChip(a.state) + (a.state >= 2 ? why(a.why) : "") + (a.co2 ? `<div>${U("CO₂ " + a.co2 + " ppm")}</div>` : "");
    case "alert": return `<b>Alert sent to the farmer</b>${a.quiet ? "<div>Held until the end of quiet hours</div>" : ""}`;
    case "probe": return `<b>Probe put in this sack</b>${q(a.name)}`;
    case "visit": return `<b>Dairy visit</b>${q(a.text)}${a.name ? `<div class="muted">${U(a.name)}</div>` : ""}`;
    case "created": return "<b>Sack added</b>";
    case "used": return "<b>Used up</b>";
    case "dried": return "<b>Dried in the sun</b>";
    case "discarded": return `<b>Thrown away</b>${q(a.reason)}`;
    case "moved": return `<b>Moved to another place</b>${q(a.text)}`;
    default: return `<b>Note</b>${q(a.text)}`;
  }
}
export function timeline(s) {
  if (!s.timeline.length) return `<p class="muted">Nothing has happened in this time.</p>`;
  return `<ol class="d-time">${[...s.timeline].sort((a, b) => b.t - a.t).map(a => `<li><time data-no-tr>${esc(when(a.t))}</time>${event(a)}</li>`).join("")}</ol>`;
}
export const NOTE = `<p class="muted">FeedGuard is an early warning from CO₂, humidity and temperature. It does not measure aflatoxin. Only a lab test does.</p>`;
export const fileButtons = `<button class="btn ghost" data-file="pdf" type="button">${icon("file-down", 20)}<span>PDF</span></button><button class="btn ghost" data-file="csv" type="button">${icon("file-down", 20)}<span>Spreadsheet (CSV)</span></button>`;
