// The simulator's live run, driven in a browser against its own test server (PORT, default 9001):
// a virtual probe's sack must go amber, then red, and an alert must appear. Also checks that the
// simulator's copy of the alarm logic is the server's.
import fs from "node:fs"; import { spawn } from "node:child_process"; import { createRequire } from "node:module";
const ROOT = new URL("../", import.meta.url).pathname, PORT = process.env.PORT || "9001", BASE = `http://localhost:${PORT}`;
const { chromium } = createRequire(process.env.PLAYWRIGHT || "/home/claude/.npm-global/lib/node_modules/")("playwright");
let bad = 0; const ok = (c, m) => { console.log(c ? "✅" : "❌", m); if (!c) bad++; };
ok(fs.readFileSync(ROOT + "site/app/sim/risk.js", "utf8") === fs.readFileSync(ROOT + "netlify/functions-src/risk.mjs", "utf8"), "sim/risk.js is the same file as the server's risk.mjs");
const srv = spawn("node", ["test/server.mjs"], { cwd: ROOT, env: { ...process.env, PORT } });
let br;
try {
  await new Promise((res, rej) => { srv.stdout.on("data", d => String(d).includes("ready") && res()); srv.on("exit", () => rej(new Error("the test server did not start (is the port in use?)"))); });
  const call = async (p, body, tok) => (await fetch(BASE + "/api" + p, { method: body ? "POST" : "GET", headers: { "content-type": "application/json", ...(tok ? { authorization: "Bearer " + tok } : {}) }, body: body && JSON.stringify(body) })).json();
  const email = "judge@test.in"; await call("/auth/request", { email });
  const code = JSON.parse(fs.readFileSync(`/tmp/fg${PORT}-mail.json`)).map(m => /^\d{6}/.exec(m.subject)?.[0]).filter(Boolean).at(-1), { session } = await call("/auth/verify", { email, code, profile: { name: "Demo" } });
  br = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const p = await br.newPage({ viewport: { width: 1280, height: 800 } }), errs = []; p.on("pageerror", e => errs.push(e.message)); p.on("console", m => m.type() === "error" && errs.push(m.text()));
  // watch mode, no account
  await p.goto(BASE + "/app/sim/"); await p.click('[data-s="4"]'); await p.waitForFunction(() => document.querySelector("#clock").textContent.startsWith("Day 7"), null, { timeout: 60000 });
  await p.waitForFunction(() => document.querySelector("#pp").textContent === "Play again", null, { timeout: 30000 });
  ok(await p.$$eval(".sk", l => l.map(x => x.className.slice(-1)).join()) === "1,3,1,2", "watch: dry green, damp red, moved green, monsoon amber");
  await p.click("[data-m=live]"); ok(await p.locator("#live a[href='/app/']").count() === 1, "live run asks for a sign-in first");
  // live run
  await p.evaluate(s => localStorage.setItem("fg.session", JSON.stringify(s)), session); await p.goto(BASE + "/app/sim/#live"); await p.reload(); await p.click("#lgo"); await p.waitForSelector("#store .sk"); await p.click('[data-s="4"]');
  const seen = []; let amberAlert = false, done = false;
  while (!done) {
    done = await p.evaluate(() => /^Finished|bad-t/.test(document.querySelector("#lsay").textContent + document.querySelector("#lsay").className));
    const s = (await call("/home", null, session)).sacks.find(x => x.name === "Sim: damp sack"); if (s && s.state !== seen.at(-1)) seen.push(s.state);
    amberAlert ||= (await call("/alerts", null, session)).alerts.some(a => a.level === "amber"); await p.waitForTimeout(150);
  }
  ok((await p.textContent("#lsay")).startsWith("Finished"), "live run: " + await p.textContent("#lsay")); ok(seen.join() === "0,1,2,3", "the damp sack on the server went " + seen.join(" → "));
  const h = await call("/home", null, session), al = (await call("/alerts", null, session)).alerts; ok(amberAlert && al.some(a => a.level === "red"), `amber and red alerts on the account (${al.length})`);
  ok(h.devices.length === 4 && h.devices.every(d => d.virtual) && h.devices.some(d => d.low_battery), "4 simulated probes, one with a low battery"); ok(h.sacks.length === 5 && h.sacks.every(x => x.batch === "SIMULATION" && x.name.startsWith("Sim: ")), "5 sacks, all marked as simulation");
  ok(h.sacks.filter(x => x.device).every(x => Date.now() / 1000 - x.last[0] < 3600), "the readings end now"); const ev = await p.textContent("#ev"); ok(/Wi-Fi lost/.test(ev) && /\d+ saved readings are sent/.test(ev) && /battery is low/.test(ev) && /another sack/.test(ev), "Wi-Fi loss, low battery and moved probe told");
  const gap = (await call(`/sacks/${h.sacks.find(x => x.name === "Sim: no wi-fi").id}?days=8`, null, session)).rows; ok(gap.length === 672, `no reading lost in the Wi-Fi gap (${gap.length})`);
  await p.screenshot({ path: ROOT + "test/shots/sim-live-done.png", fullPage: true });
  await p.click("#lrm"); await p.waitForFunction(() => document.querySelector("#lsay").textContent.startsWith("All simulated")); const e = await call("/home", null, session); ok(!e.sacks.length && !e.devices.length, "simulated probes and sacks removed");
  ok(!errs.length, "no browser errors " + errs.join(" | "));
} catch (e) { ok(false, e.stack); } finally { await br?.close(); srv.removeAllListeners("exit"); srv.kill(); }
process.exit(bad ? 1 : 0);
