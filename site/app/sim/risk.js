/* FeedGuard risk logic: port of firmware/FeedGuard/risk.h, so the apps show the same state as
   the probe. Change both together; test/risk.mjs fails if they ever disagree. */
export const ST = { LEARN: 0, GREEN: 1, AMBER: 2, RED: 3 };
export const F = { BOOT: 1, NEWSACK: 2, BUTTON: 4, NOLINK: 8, LINKUP: 16, CAL: 32, SENSOR: 64 };
export const WHY = { RISE: 1, RATE: 2, DAMP: 4, ABS: 8, LONG: 16 };
export const RISK_DEFAULT = { learn_h: 24, amber_rise_ppm: 250, red_rise_ppm: 900, amber_rate_pph: 40, amber_abs_ppm: 1200,
  red_abs_ppm: 2500, damp_rh: 70, damp_temp_c: 25, damp_h: 2, red_sustain_h: 36, clear_h: 3, confirm: 2 };
const z = n => Array(n).fill(0), clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
export function riskNew(t = 0) {
  return { start_t: t, last_t: 0, damp_t: 0, high_t: 0, clear_t: 0, med: [], med_i: 0, lsum: z(8), ln: z(8), qsum: z(2), qn: z(2),
    mean: 0, var: 0, anchor: 0, cyc: z(8), hist: z(7), hist_t: 0, hist_n: 0, rise: 0, rate: 0, state: 0, why: 0, amber_n: 0, red_n: 0 };
}
function median(s, v) {
  s.med[s.med_i] = v; s.med_i = (s.med_i + 1) % 5;
  const a = [...s.med].sort((x, y) => x - y); return a[(a.length - 1) >> 1];
}
function finishLearning(s) {
  const n = s.ln.reduce((a, b) => a + b, 0); s.mean = n ? s.lsum.reduce((a, b) => a + b, 0) / n : 420;
  const q0 = s.qn[0] ? s.qsum[0] / s.qn[0] : s.mean, q1 = s.qn[1] ? s.qsum[1] / s.qn[1] : s.mean;
  if (q1 - q0 > 120) s.mean = q0;
  else for (let i = 0; i < 8; i++) s.cyc[i] = s.ln[i] >= 4 ? clamp(s.lsum[i] / s.ln[i] - s.mean, -100, 100) : 0;
  s.anchor = s.mean; s.var = 900;
}
/* What "normal" is for this sack at time t: the band the charts draw. */
export function baselineAt(s, c, t) {
  if (!s || s.state === ST.LEARN || !s.mean) return null;
  return { mean: s.mean + s.cyc[Math.floor((t % 86400) / 10800)], amber: Math.max(c.amber_rise_ppm, 4 * Math.sqrt(s.var)) };
}
/* row = [t, co2|null, rh|null, temp|null, battery|null, state, flags]; changes s, returns the state */
export function riskStep(s, c, row) {
  const [t, co2, rh, temp, , , flags] = row;
  if (!s.start_t || (flags & F.NEWSACK)) Object.assign(s, riskNew(t));
  if (co2 == null || rh == null || temp == null || (flags & F.SENSOR) || t <= s.last_t) return s.state;
  let dt = s.last_t ? (t - s.last_t) / 3600 : 0.25; if (dt > 6) dt = 6;
  s.last_t = t;
  const v = median(s, co2), slot = Math.floor((t % 86400) / 10800), age = (t - s.start_t) / 3600;
  let damp = false;
  if (rh >= c.damp_rh && temp >= c.damp_temp_c) { if (!s.damp_t) s.damp_t = t; damp = t - s.damp_t >= c.damp_h * 3600; }
  else if (rh < c.damp_rh - 3 || temp < c.damp_temp_c - 1) s.damp_t = 0;
  else damp = s.state === ST.AMBER && !!s.damp_t;
  if (s.state === ST.LEARN) {
    s.red_n = v >= c.red_abs_ppm && s.med.length >= 3 ? s.red_n + 1 : 0;
    if (s.red_n > c.confirm) { finishLearning(s); s.state = ST.RED; s.why = WHY.ABS; return s.state; }
    s.lsum[slot] += v; s.ln[slot]++;
    if (age < c.learn_h / 4) { s.qsum[0] += v; s.qn[0]++; } else if (age >= c.learn_h * 3 / 4) { s.qsum[1] += v; s.qn[1]++; }
    if (age < c.learn_h) return s.state;
    finishLearning(s); s.state = ST.GREEN;
  }
  const rise = s.rise = v - (s.mean + s.cyc[slot]);
  if (!s.hist_n || t - s.hist_t >= 3600) {
    s.hist = [rise, ...s.hist.slice(0, 6)]; s.hist_t = t; if (s.hist_n < 7) s.hist_n++;
    s.rate = s.hist_n === 7 ? (s.hist[0] - s.hist[6]) / 6 : 0;
  }
  const amberAt = Math.max(c.amber_rise_ppm, 4 * Math.sqrt(s.var)), redAt = Math.max(c.red_rise_ppm, amberAt * 2);
  let why = 0;
  if (rise >= amberAt) why |= WHY.RISE;
  if (s.rate >= c.amber_rate_pph && rise >= amberAt / 2) why |= WHY.RATE;
  if (v >= c.amber_abs_ppm) why |= WHY.ABS;
  if (damp) why |= WHY.DAMP;
  if (rise >= amberAt * 1.5) { if (!s.high_t) s.high_t = t; } else if (rise < amberAt) s.high_t = 0;
  const sustained = !!s.high_t && t - s.high_t >= c.red_sustain_h * 3600;
  s.red_n = rise >= redAt || v >= c.red_abs_ppm || sustained ? Math.min(250, s.red_n + 1) : 0;
  s.amber_n = why ? Math.min(250, s.amber_n + 1) : 0;
  if (s.state === ST.RED) return s.state;
  if (s.red_n > c.confirm) { s.state = ST.RED; s.why = why | (sustained ? WHY.LONG : 0); return s.state; }
  if (s.state === ST.GREEN && s.amber_n >= c.confirm) { s.state = ST.AMBER; s.why = why; s.clear_t = 0; }
  else if (s.state === ST.AMBER) {
    if (why) s.why = why;
    if (why || rise >= amberAt * 0.6) s.clear_t = 0; else if (!s.clear_t) s.clear_t = t;
    else if (t - s.clear_t >= c.clear_h * 3600) { s.state = ST.GREEN; s.why = 0; }
  }
  if (s.state === ST.GREEN && rise < amberAt * 0.5) {
    const a = dt / 120;
    s.mean = clamp(s.mean + a * rise, 300, s.anchor + 100);
    s.cyc[slot] = clamp(s.cyc[slot] + 4 * a * rise, -100, 100);
    s.var = clamp(s.var + a * (rise * rise - s.var), 100, 10000);
  }
  return s.state;
}
