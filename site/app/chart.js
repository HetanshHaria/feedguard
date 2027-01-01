/* Small hand-written line chart (inline SVG) with a touch readout.
   dayName(t) replaces the dates on the time axis (simulator); quiet = no readout.
   drawChart(el, { rows, col, unit, digits, from, to, band: t => [lo, hi] | null, lines: [{ at: number | t => number, cls, text }], marks: [t], gap }) */
const LOC = () => window.fgI18n?.locale || "en-IN";
const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
export const hm = t => new Date(t * 1000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
export const dayText = t => new Date(t * 1000).toLocaleDateString(LOC(), { day: "numeric", month: "short" });
const nice = span => { const p = 10 ** Math.floor(Math.log10(span / 4)), n = span / 4 / p; return p * (n < 1.5 ? 1 : n < 3.5 ? 2.5 : n < 7 ? 5 : 10); };

export function drawChart(el, o) {
  const W = Math.max(260, el.clientWidth), H = o.height || 210, L = 46, R = 8, T = 10, B = 28, c = o.col, dig = o.digits || 0, gap = o.gap || 7200;
  const rows = o.rows.filter(r => r[0] >= o.from && r[0] <= o.to), good = rows.filter(r => r[c] != null);
  if (!good.length) { el.innerHTML = `<p class="muted nodata">No readings in this time.</p>`; return; }
  const val = (l, t) => typeof l.at === "function" ? l.at(t) : l.at, lines = (o.lines || []).filter(l => val(l, o.to) != null);
  let lo = Infinity, hi = -Infinity;
  for (const r of good) { lo = Math.min(lo, r[c]); hi = Math.max(hi, r[c]); }
  for (const l of lines) if (!l.ifNear || val(l, o.to) < hi * l.ifNear) { for (let k = 0; k < 8; k++) { const v = val(l, o.to - k * 10800); lo = Math.min(lo, v); hi = Math.max(hi, v); } l.show = true; }
  const step = nice(Math.max(hi - lo, o.min || 1)); lo = Math.floor(lo / step) * step; hi = Math.ceil((hi + step * .15) / step) * step;
  const x = t => L + (t - o.from) / (o.to - o.from) * (W - L - R), y = v => T + (hi - v) / (hi - lo) * (H - T - B), f = n => n.toFixed(1);
  let d = "", prev = 0;
  for (const r of rows) { if (r[c] == null) { prev = 0; continue; } d += `${prev && r[0] - prev < gap ? "L" : "M"}${f(x(r[0]))} ${f(y(r[c]))}`; prev = r[0]; }
  // guide lines and band, sampled every hour
  const ts = []; for (let t = Math.max(o.from, o.start || 0); t < o.to; t += Math.max(3600, (o.to - o.from) / 300)) ts.push(t); ts.push(o.to);
  const path = fn => ts.map((t, i) => `${i ? "L" : "M"}${f(x(t))} ${f(y(Math.min(hi, Math.max(lo, fn(t)))))}`).join("");
  let s = "";
  if (o.band) s += `<path class="c-band" d="${path(t => o.band(t)[1])}${ts.slice().reverse().map(t => `L${f(x(t))} ${f(y(Math.max(lo, o.band(t)[0])))}`).join("")}Z"/>`;
  for (let v = lo; v <= hi + 1e-6; v += step) s += `<path class="c-grid" d="M${L} ${f(y(v))}H${W - R}"/><text class="c-ax" x="${L - 6}" y="${f(y(v) + 4)}" text-anchor="end">${+v.toFixed(1)}</text>`;
  const span = o.to - o.from, fit = Math.floor((W - L - R) / 62), hours = [3, 6, 12, 24, 48, 120, 168, 360].find(h => (!o.dayName || h >= 24) && span / 3600 / h <= fit) || 720;
  const t0 = new Date(o.from * 1000); t0.setHours(0, 0, 0, 0);
  for (let t = t0 / 1000; t <= o.to; t += hours * 3600) if (x(t) >= L + 14 && x(t) <= W - R - 18)
    s += `<path class="c-tick" d="M${f(x(t))} ${H - B}v5"/><text class="c-ax" x="${f(x(t))}" y="${H - 7}" text-anchor="middle">${esc(o.dayName ? o.dayName(t) : hours < 24 ? hm(t) : dayText(t))}</text>`;
  for (const m of o.marks || []) if (m > o.from && m < o.to) s += `<path class="c-mark" d="M${f(x(m))} ${T}V${H - B}"/>`;
  s += `<path class="c-line" d="${d}"/>`;
  for (const l of lines) if (l.show) s += `<path class="c-lim ${l.cls}" d="${path(t => val(l, t))}"/>`;
  const last = good.at(-1);
  s += `<circle class="c-dot" cx="${f(x(last[0]))}" cy="${f(y(last[c]))}" r="4.5"/><g class="c-cur" hidden><path d="M0 ${T}V${H - B}"/><circle r="6"/></g>`;
  const lab = lines.filter(l => l.show).map(l => `<text class="c-lab ${l.cls}" x="${L + 6}" y="${f(Math.max(T + 11, y(val(l, ts[0])) - 6))}">${esc(window.fgI18n ? fgI18n.t(l.text) : l.text)}</text>`).join("");
  el.innerHTML = `<div class="c-read" data-no-tr aria-live="off"></div><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" tabindex="0" aria-label="${esc(o.title || "")}"><g data-no-tr>${s}</g>${lab}</svg>`;
  if (o.quiet) { el.firstChild.remove(); return; }
  const svg = el.querySelector("svg"), cur = el.querySelector(".c-cur"), out = el.firstChild;
  let i = good.length - 1;
  const show = (k, on) => { i = Math.min(good.length - 1, Math.max(0, k)); const r = good[i]; out.innerHTML = `<b>${r[c].toFixed(dig)}${o.unit === "%" ? "" : " "}${o.unit}</b> <span>${esc(dayText(r[0]))}, ${hm(r[0])}</span>`;
    cur.toggleAttribute("hidden", !on); cur.firstChild.setAttribute("transform", `translate(${f(x(r[0]))} 0)`); cur.lastChild.setAttribute("cx", x(r[0])); cur.lastChild.setAttribute("cy", y(r[c])); };
  const at = e => { const b = svg.getBoundingClientRect(), t = o.from + ((e.clientX - b.left) * W / b.width - L) / (W - L - R) * span;
    let a = 0, z = good.length - 1; while (a < z) { const m = (a + z) >> 1; good[m][0] < t ? a = m + 1 : z = m; } show(a && t - good[a - 1][0] < good[a][0] - t ? a - 1 : a, true); };
  svg.onpointerdown = svg.onpointermove = at; svg.onpointerleave = () => show(good.length - 1, false);
  svg.onkeydown = e => { const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (k) { e.preventDefault(); show(i + k * (e.shiftKey ? 24 : 1), true); } };
  show(i, false);
}

/* Normal level of the sack at time t, between the eight 3-hour slots the server learned. */
export function slotAt(slots, t) {
  const p = ((t % 86400) / 10800) - .5 + 8, a = Math.floor(p), k = p - a;
  return slots[a % 8] * (1 - k) + slots[(a + 1) % 8] * k;
}
/* Options for the CO₂ chart from the API's `baseline` and `limits`. Readings up to half-way to amber count as normal. */
export function co2Options(baseline, lim) {
  if (!baseline) return { lines: [{ at: lim.red_abs_ppm, cls: "red", text: "Red line", ifNear: 1.3 }] };
  const n = t => slotAt(baseline.slots, t);
  return { band: t => [n(t) - baseline.amber / 2, n(t) + baseline.amber / 2],
    lines: [{ at: t => Math.min(lim.amber_abs_ppm, n(t) + baseline.amber), cls: "amber", text: "Amber line" },
      { at: t => Math.min(lim.red_abs_ppm, n(t) + baseline.red), cls: "red", text: "Red line", ifNear: 1.7 }] };
}
