// Unit tests for the alarm logic: the firmware's C++ (compiled for the PC) and the server's JS on the same sack stories.
import { execFileSync } from "node:child_process";
import { riskNew, riskStep, RISK_DEFAULT as C } from "../netlify/functions-src/risk.mjs";
import { story } from "../site/assets/story.js";
let bad = 0; const ok = (c, m) => { console.log(c ? "✅" : "❌", m); if (!c) bad++; };
execFileSync("g++", ["-O1", "-Wall", "-o", "/tmp/fg-risk", new URL("risk_test.cpp", import.meta.url).pathname]);
const start = 1798700400, N = "learning green amber red".split(" ");
function run(kind, seed, days = 7) {
  const rows = story(kind, { start, days, seed }), s = riskNew();
  const js = rows.map(r => [riskStep(s, C, r), s.rise]);
  const cpp = execFileSync("/tmp/fg-risk", { input: rows.map(r => [r[0], r[1], r[2], r[3], r[6]].join(" ")).join("\n"), maxBuffer: 1e8 }).toString().trim().split("\n").map(l => l.split(" ").map(Number));
  const same = js.every((x, i) => x[0] === cpp[i][0] && Math.abs(x[1] - cpp[i][1]) < 1e-4);
  const ch = []; js.forEach((x, i) => { if (!i || x[0] !== js[i - 1][0]) ch.push([x[0], +((rows[i][0] - start) / 86400).toFixed(2)]); });
  return { same, ch, max: Math.max(...js.map(x => x[0])), last: js.at(-1)[0], rows, js };
}
const show = r => r.ch.map(c => `${N[c[0]]}@${c[1]}d`).join(" → ");
let agree = true;
for (const seed of [1, 2, 3, 4, 5]) {
  const R = Object.fromEntries(["dry", "damp", "slow", "opened", "moved", "hotdamp", "badstart", "wifi", "lowbat"].map(k => [k, run(k, seed, k === "slow" || k === "dry" ? 21 : 7)]));
  agree &&= Object.values(R).every(r => r.same);
  ok(R.dry.max === 1, `seed ${seed}: dry sack stays green for 21 days (${show(R.dry)})`);
  ok(R.damp.ch.map(c => c[0]).join() === "0,1,2,3", `seed ${seed}: damp sack goes amber, then red (${show(R.damp)})`);
  ok(R.slow.ch.some(c => c[0] === 2) && R.slow.last === 3, `seed ${seed}: slow rise is not learned as normal (${show(R.slow)})`);
  ok(R.opened.max === 1, `seed ${seed}: opening the sack (30-minute spike) gives no alarm (${show(R.opened)})`);
  ok(R.moved.ch.filter(c => c[0] === 0).length === 2 && R.moved.max === 1, `seed ${seed}: moved probe learns the new sack (${show(R.moved)})`);
  ok(R.hotdamp.max === 2, `seed ${seed}: damp warm air alone gives amber, not red (${show(R.hotdamp)})`);
  ok(R.badstart.ch[1]?.[0] === 3 && R.badstart.ch[1][1] < 0.1, `seed ${seed}: already-bad sack is red during learning (${show(R.badstart)})`);
}
ok(agree, "firmware C++ and server JS agree on every row");
process.exit(bad ? 1 : 0);
