/* Simulated sack stories, shared by the simulator page, the desktop probe simulator and the tests.
   story(kind, {start, days, step, seed}) -> rows [t, co2, rh, temp, battery, 0, flags] */
export const STORIES = ["dry", "damp", "slow", "opened", "moved", "wifi", "lowbat", "hotdamp", "badstart"];
function rng(a) { return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function story(kind, { start, days = 7, step = 900, seed = 7 } = {}) {
  const r = rng(seed), g = () => (r() + r() + r() + r() - 2), rows = [], n = Math.round(days * 86400 / step);
  for (let i = 0; i < n; i++) {
    const t = start + i * step, d = i * step / 86400, sun = Math.sin(((t % 86400) / 86400) * 2 * Math.PI - 0.8);
    let co2 = 520 + 45 * sun + 14 * g(), rh = 56 - 3 * sun + 0.8 * g(), temp = 28 + 3 * sun + 0.3 * g(), bat = 92 - d * 0.5, flags = i === 0 ? 3 : 0;
    const grow = (from, k, max) => d > from ? Math.min(max, 60 * (Math.exp((d - from) * k) - 1)) : 0;
    if (kind === "damp") { co2 += grow(2, 1.25, 3200); rh += Math.min(24, Math.max(0, d - 1.5) * 7); temp += Math.min(5, Math.max(0, d - 3) * 1.4); }
    if (kind === "slow") { co2 += Math.max(0, d - 1.5) * 90; rh += Math.min(8, Math.max(0, d - 1.5) * 1.5); }
    if (kind === "opened" && Math.abs(d - 3) < step / 86400 * 1.01 && i * step / 86400 >= 3) co2 += 2600;
    if (kind === "opened" && d >= 5 && d < 5 + 2 * step / 86400) { co2 = 425; rh = 48; }
    if (kind === "moved") { if (d >= 3.5) { co2 += 260; rh += 4; } if (i === Math.round(3.5 * 86400 / step)) flags |= 2; }
    if (kind === "wifi") { if (i === Math.round(3 * 86400 / step)) flags |= 8; if (i === Math.round(4.2 * 86400 / step)) flags |= 16; }
    if (kind === "lowbat") bat = Math.max(4, 30 - d * 4);
    if (kind === "hotdamp") { rh += d > 2 ? 19 : 0; }
    if (kind === "badstart") co2 += 2500;
    rows.push([t, Math.round(co2), +Math.min(99, rh).toFixed(1), +temp.toFixed(1), Math.round(bat), 0, flags]);
  }
  return rows;
}
