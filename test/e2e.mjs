// End-to-end API checks against test/server.mjs (fake Blobs, fake Brevo, fake Expo push).
import fs from "node:fs";
import { story } from "../site/assets/story.js";
const B = (process.env.BASE || "http://localhost:8888") + "/api";
const mail = () => JSON.parse(fs.readFileSync("/tmp/fg-mail.json")), push = () => JSON.parse(fs.readFileSync("/tmp/fg-push.json"));
const codeIn = () => mail().filter(m => /^\d{6}/.test(m.subject)).at(-1).subject.match(/\d{6}/)[0];
let n = 0, bad = 0; const ok = (c, m) => { n++; if (!c) bad++; console.log(c ? "✅" : "❌", m); };
async function call(p, body, tok, extra = {}) {
  const r = await fetch(B + p, { method: body ? "POST" : "GET", headers: { "content-type": "application/json", ...(tok ? { authorization: "Bearer " + tok } : {}), ...extra }, body: body ? JSON.stringify(body) : undefined, redirect: "manual" });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = { text: t }; } j.status_ = r.status; j.type_ = r.headers.get("content-type"); return j;
}
const signin = async (email, profile) => { await call("/auth/request", { email }); return (await call("/auth/verify", { email, code: codeIn(), profile })).session; };
const now = Math.floor(Date.now() / 1000), D = { a: "aabbccddeeff", b: "112233445566", v: "f00d00000001" }, T = { a: "a".repeat(40), b: "b".repeat(40), v: "v".repeat(40) };
const ingest = (k, rows, more = {}) => call("/ingest", { fw: "1.0.0", hw: "fg-c3", bat: 88, rows, ...more }, T[k], { "x-device-id": D[k] });

// --- admin, sign-in
ok((await call("/admin/auth/request", { email: "stranger@x.in" })).status_ === 403, "stranger refused at the admin portal");
await call("/admin/auth/request", { email: "owner@test.in" }); const adm = (await call("/admin/auth/verify", { email: "owner@test.in", code: codeIn() })).session; ok(adm, "admin sign-in");
const kits = (await call("/admin/kits", { count: 4, slots: 2, label: "Test" }, adm)).codes; ok(/^FG-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(kits[0]), "kit code " + kits[0]);
await call("/auth/request", { email: "farmer@test.in" }); ok((await call("/auth/verify", { email: "farmer@test.in", code: "000000" })).status_ === 400, "wrong sign-in code refused");
const v = await call("/auth/verify", { email: "farmer@test.in", code: codeIn(), lang: "gu", profile: { name: "Ramesh Patel", org: "Patel Dairy Farm" } }), s = v.session;
ok(s && v.account.settings.lang === "gu", "farmer signed in, language kept");
ok((await call("/admin/status", null, s)).status_ === 401, "a farmer session cannot open the admin API"); ok((await call("/me", null, adm)).status_ === 401, "an admin session is not a farmer session");
// --- kits + pairing
ok((await call("/devices/pair", { device_id: D.a, token: T.a }, s)).needs_activation, "pairing refused before the kit is activated");
ok((await call("/kit/activate", { code: "FG-AAAA-BBBB-CCCC" }, s)).status_ === 404, "made-up kit code refused");
ok((await call("/kit/activate", { code: kits[0].toLowerCase() }, s)).slots === 2, "kit activated, 2 slots");
ok((await call("/devices/claim", { id: D.a, code: "482913", token: T.a, fw: "1.0.0", hw: "fg-c3" })).ok, "probe registers its Wi-Fi code");
ok((await call("/devices/pair-code", { code: "111111" }, s)).status_ === 404, "wrong Wi-Fi code refused");
ok((await call("/devices/pair-code", { code: "482913", name: "Probe 1" }, s)).device?.name === "Probe 1", "paired with the 6-digit code");
ok((await call("/devices/pair-code", { code: "482913" }, s)).status_ === 404, "the code works once");
await call("/devices/pair", { device_id: D.b, token: T.b, name: "Probe 2" }, s);
ok((await call("/devices/pair", { device_id: "999999999999", token: T.b }, s)).status_ === 403, "third probe refused on a 2-probe kit");
// --- sacks, ingest, risk
const s1 = (await call("/sacks", { name: "Sack A", feed: "pellets", supplier: "Shree Feeds", batch: "B12", opened: "2026-12-20", place: "Back wall", device: D.a }, s)).sack, s2 = (await call("/sacks", { name: "Sack B", feed: "maize", supplier: "Shree Feeds", device: D.b }, s)).sack;
ok(s1.state === 0 && s1.device.id === D.a, "sack added with a probe, learning");
ok((await ingest("a", [], {}, )).newsack > 0, "probe is told to start learning a new sack");
ok((await call("/ingest", { rows: [] }, "wrong".repeat(8), { "x-device-id": D.a })).status_ === 403, "bad probe token refused");
const dstart = now - 7 * 86400;
// Put the sacks' probes in place 7 days ago, as a real probe would have been.
const back = (k, rows) => ingest(k, rows.map((r, i) => i ? r : [...r.slice(0, 6), 2]));
await call(`/push`, { token: "ExponentPushToken[abc123]", platform: "android" }, s);
const damp = story("damp", { start: now - 6 * 86400, days: 6, seed: 3 }), dry = story("dry", { start: now - 6 * 86400, days: 6, seed: 4 });
// the simulated story starts at the probe's own "new sack" (long press), so the server makes a sack for it
await ingest("a", []); let h;
const half = Math.round(damp.length * 0.6); let r1 = await ingest("a", damp.slice(0, half)); ok(r1.accepted === half && r1.cfg_ver === 1 && r1.time >= now, `rows accepted ${r1.accepted}, settings and time returned`);
ok((await ingest("a", damp.slice(0, half))).accepted === 0, "the same rows twice are not stored twice");
let r2 = await ingest("a", damp.slice(half)); await ingest("b", dry);
h = await call("/home", null, s); const A = h.sacks.find(x => x.device?.id === D.a), Bk = h.sacks.find(x => x.device?.id === D.b);
ok(A?.state === 3 && Bk?.state === 1, `risk from rows: damp sack ${A?.state} (red), dry sack ${Bk?.state} (green)`); ok(h.sacks[0].id === A?.id, "use-first queue puts the risky sack on top");
ok(r1.alerts + r2.alerts >= 1 && (await call("/alerts", null, s)).unread >= 1, "alert raised"); const am = mail().filter(m => m.subject.startsWith("FeedGuard:"));
ok(am.some(m => m.subject.includes("લાલ")), "red alert email in Gujarati"); ok(push().some(p => p.to === "ExponentPushToken[abc123]" && p.data.state === 3), "red alert push sent");
const pg = await call(`/sacks/${A.id}?days=7`, null, s); ok(pg.rows.length > 500 && pg.baseline?.slots.length === 8 && pg.timeline.some(x => x.kind === "state" && x.state === 2) && pg.share_text.includes("ગૂણી"), `sack page: ${pg.rows.length} rows, baseline ${pg.baseline?.slots[0]} ppm, WhatsApp text ready`);
// out-of-order upload over Bluetooth
ok((await call(`/devices/${D.b}/upload`, { rows: [[dry[100][0] + 60, 530, 55, 28, 90, 1, 0]], fw: "1.0.0", bat: 80 }, s)).accepted === 1 && (await call("/home", null, s)).sacks.find(x => x.id === Bk.id).state === 1, "late Bluetooth row replays the sack correctly");
// quiet hours
await call("/devices/pair", { device_id: D.v, token: T.v, name: "Virtual" }, s); ok((await call("/devices", null, s)).devices.length === 3, "simulator probe needs no kit slot");
const ist = new Date(Date.now() + 19800e3), hh = x => String((x + 24) % 24).padStart(2, "0") + ":00", q = { on: true, from: hh(ist.getUTCHours() - 1), to: hh(ist.getUTCHours() + 2) };
await call("/me", { settings: { quiet: q } }, s); const sv = (await call("/sacks", { name: "Quiet sack" }, s)).sack; await call(`/sacks/${sv.id}/probe`, { device: D.v }, s);
const m0 = mail().length, p0 = push().length, hd = story("hotdamp", { start: now - 3 * 86400, days: 3, seed: 2 });
await ingest("v", hd); h = await call("/home", null, s); ok(h.sacks.find(x => x.device?.id === D.v)?.state === 2 && mail().length === m0 && push().length === p0, "amber in quiet hours: recorded, no email or push");
await call("/me", { settings: { quiet: { on: false } } }, s); await ingest("v", [[now - 30, 700, 76, 29, 80, 2, 0]]); ok(push().length === p0 + 1, "the held amber alert is sent after quiet hours");
await call("/me", { settings: { quiet: q } }, s); await ingest("v", [0, 1, 2, 3, 4, 5, 6].map(i => [now - 20 + i, 5000, 76, 29, 80, 3, 0])); ok(push().at(-1).data.state === 3, "red ignores quiet hours");
// actions
ok((await call(`/sacks/${A.id}/action`, { action: "discarded" }, s)).status_ === 400, "discarding needs a reason"); ok((await call(`/sacks/${A.id}/action`, { action: "moved", place: "Shed 2" }, s)).sack.place === "Shed 2", "sack moved");
ok((await call(`/sacks/${A.id}/action`, { action: "dried" }, s)).status_ === 400, "a red sack cannot be marked dried"); ok((await call(`/sacks/${Bk.id}/action`, { action: "dried" }, s)).sack.state === 0, "a dried sack starts learning again");
// config
ok((await call(`/devices/${D.a}/config`, { config: { amber_rise_ppm: 300, junk: 5 } }, s)).device.cfg_ver === 2, "settings saved"); ok((await call(`/devices/${D.a}/config`, { config: { amber_rise_ppm: 950 } }, s)).status_ === 400, "amber above red refused"); ok((await ingest("a", [])).config.amber_rise_ppm === 300, "probe receives the new settings");
// --- sharing with a dairy
const d1 = await signin("staff@amul.test", { name: "Meena" }), d2 = await signin("other@dairy.test");
ok((await call("/admin/orgs", { name: "Anand Milk Union", staff: ["staff@amul.test", "second@amul.test"] }, adm)).org.staff.length === 2, "admin makes a co-op with staff");
const sh = await call("/shares", { devices: [D.b] }, s); ok(/^[A-Z2-9]{6}$/.test(sh.code), "share code " + sh.code);
ok((await call("/dairy/farms", null, d1)).farms.length === 0, "dairy sees no farm before joining"); ok((await call("/dairy/join", { code: sh.code.toLowerCase() }, d1)).farm.farm === "Patel Dairy Farm", "dairy joined");
const df = await call(`/dairy/farms/${sh.code}`, null, d1); ok(df.farm.sacks.length === 1 && df.farm.sacks[0].id === Bk.id, "dairy sees only the shared probe's sack"); ok(!JSON.stringify(df).includes("farmer@test.in"), "dairy never sees the farmer's email");
ok((await call(`/dairy/farms/${sh.code}/log?sack=${A.id}`, null, d1)).status_ === 404, "unshared sack's log refused"); ok((await call(`/dairy/farms/${sh.code}`, null, d2)).status_ === 404, "another dairy cannot open an unjoined farm"); ok((await call(`/sacks/${Bk.id}`, null, d1)).status_ === 404, "dairy cannot use the farmer API on it");
const d3 = await signin("second@amul.test"); ok((await call("/dairy/farms", null, d3)).farms.length === 1, "co-op colleague sees the joined farm");
ok((await call(`/dairy/farms/${sh.code}/visit`, { text: "Store is dry", sack: Bk.id }, d1)).visit && (await call("/alerts", null, s)).alerts[0].kind === "visit", "visit note reaches the farmer"); ok((await call(`/dairy/farms/${sh.code}/visit`, { text: "x", sack: A.id }, d1)).status_ === 404, "no note on an unshared sack");
ok((await call("/shares/revoke", { code: sh.code }, d1)).status_ === 404, "dairy cannot revoke the farmer's code"); await call("/shares/revoke", { code: sh.code }, s); ok((await call(`/dairy/farms/${sh.code}`, null, d1)).status_ === 404 && (await call("/dairy/farms", null, d1)).farms.length === 0, "revoking removes access at once");
// --- log export
const csv = await call("/log?format=csv", null, s); ok(csv.text.includes("Sack") && csv.type_.startsWith("text/csv"), "CSV export"); const pdf = await call("/log?format=pdf", null, s); ok(pdf.text.startsWith("%PDF-1.4") && pdf.text.trimEnd().endsWith("%%EOF"), "PDF export"); fs.writeFileSync("/tmp/fg-log.pdf", Buffer.from(await (await fetch(B + "/log?format=pdf", { headers: { authorization: "Bearer " + s } })).arrayBuffer()));
const L = await call("/log/links", { valid_days: 7 }, s), k = L.link.split("k=")[1]; const open = await call("/log/" + k); ok(open.log?.sacks.length >= 2 && !JSON.stringify(open).includes("@"), "signed link opens without an account and shows no email");
const [i1, e1, g1] = k.split("."); ok((await call(`/log/${i1}.${+e1 + 9999}.${g1}`)).status_ === 404, "changing the expiry breaks the signature"); ok((await call("/log/links/revoke", { id: L.id }, d1)).status_ === 404, "only the farmer can revoke"); await call("/log/links/revoke", { id: L.id }, s); ok((await call("/log/" + k)).revoked, "revoked link is closed");
const sl = await call("/log/links", { valid_days: 0 , sack: Bk.id }, s); ok(sl.expires > Date.now(), "short link made"); const real = (await call("/log/links", { valid_days: 1 / 1440 }, s)); await new Promise(r => setTimeout(r, process.env.SLOW ? 61500 : 0)); if (process.env.SLOW) ok((await call("/log/" + real.link.split("k=")[1])).expired, "expired link is closed");
// --- village map: 3-farm rule
const farm = async (i, village, supplier) => { const t = await signin(`f${i}@test.in`, { name: "F" + i }); await call("/kit/activate", { code: kits[i] }, t); const id = "ab00000000" + String(i).padStart(2, "0"), tk = String(i).repeat(40).slice(0, 40); await call("/devices/pair", { device_id: id, token: tk }, t); await call("/me", { village, map_opt_in: true, geo: [22.5612 + i / 1000, 72.9287] }, t); await call("/sacks", { name: "S", supplier, device: id }, t); await call("/ingest", { rows: story("damp", { start: now - 6 * 86400, days: 6, seed: i }) }, tk, { "x-device-id": id }); return t; };
await farm(1, "Bakrol", "Shree Feeds"); const f2 = await farm(2, "bakrol ", "Shree Feeds"); ok((await call("/map", null, s)).areas.length === 0, "two farms: the area stays hidden"); const f3 = await farm(3, "Bakrol", "Other Co"); let mp = await call("/map", null, s);
ok(mp.areas.length === 1 && mp.areas[0].farms === 3 && mp.areas[0].red >= 3 - 0, `three farms: ${mp.areas[0]?.name} shown with ${mp.areas[0]?.red} red`); ok(mp.suppliers.length === 0, "supplier with fewer than 3 farms hidden"); ok(JSON.stringify(mp.areas[0]?.pos) === "[22.55,72.95]" && !JSON.stringify(mp).includes("@"), "map position is rounded, no farm details");
await call("/me", { map_opt_in: false }, f3); ok((await call("/map", null, s)).areas.length === 0, "opting out hides the area again"); await call("/me", { map_opt_in: true }, f3); ok((await call("/admin/map", { hide: ["Bakrol"] }, adm)).map.areas.length === 0, "admin can hide an area"); await call("/admin/map", { hide: [] }, adm);
// --- firmware OTA
const img = new Uint8Array(60000); img[0] = 0xE9; const up = (ver, ch) => fetch(`${B}/admin/firmware/upload?version=${ver}&channel=${ch}`, { method: "POST", headers: { authorization: "Bearer " + adm, "content-type": "application/octet-stream" }, body: img }).then(r => r.json());
ok((await up("9.0.0", "stable")).sha256 && (await up("9.1.0", "beta")).ok, "firmware uploaded: stable and beta"); ok((await up("9.0.0", "stable")).error, "a version number cannot be reused"); ok((await call("/firmware/latest")).firmware.version === "9.0.0" && (await call("/firmware/latest?channel=beta")).firmware.version === "9.1.0", "channels respected");
await call(`/devices/${D.a}/ota-wifi`, {}, s); const o = (await ingest("a", [])).ota; ok(o?.version === "9.0.0" && (await (await fetch(B.replace("/api", "") + o.url)).arrayBuffer()).byteLength === o.size, "probe is offered the update and can download it"); ok(!(await ingest("a", [], { fw: "9.0.0" })).ota, "offer ends once installed");
// --- app releases, support, mail, admins
await call("/admin/releases", { android: { version: "1.2.0", min: "1.1.0", url: "https://x/y.apk" }, notice: { text: "Hello", level: "info" } }, adm); const la = await call("/app/latest?platform=android&v=1.0.0"); ok(la.required && la.notice.text === "Hello", "old app version is told to update");
const tk = await call("/support", { name: "T", email: "farmer@test.in", message: "Light is blue" }); ok(tk.ticket && tk.forwarded, "support message " + tk.ticket); ok((await call("/admin/mailcheck", { send: true }, adm)).test.ok, "admin email test");
ok((await call("/admin/alerts", null, adm)).alerts.length > 2 && (await call("/admin/devices", null, adm)).devices.some(d => d.state === 3), "admin sees alerts and probe states");
await call("/admin/admins", { email: "second@test.in" }, adm); await call("/admin/auth/request", { email: "second@test.in" }); const a2 = (await call("/admin/auth/verify", { email: "second@test.in", code: codeIn() })).session; ok(a2 && (await call("/admin/admins", { email: "x@y.in" }, a2)).status_ === 403, "second admin works but cannot change admins"); await call("/admin/admins", { email: "second@test.in", remove: true }, adm); ok((await call("/admin/status", null, a2)).status_ === 403, "removed admin is locked out at once");
await call("/admin/auth/request", { email: "fixed@test.in" }); const a3 = (await call("/admin/auth/verify", { email: "fixed@test.in", code: codeIn() })).session; ok(a3 && (await call("/admin/status", null, a3)).ok && (await call("/admin/admins", { email: "x@y.in" }, a3)).status_ === 403, "an admin set in Netlify can sign in, but cannot change admins");
ok(!JSON.stringify(await call("/health")).includes("@") , "health shows no addresses"); const st = await call("/admin/status", null, adm); ok(st.code && st.sacks > 3, "status: server code " + st.code);
// --- rate limits
let last; for (let i = 0; i < 5; i++) last = await call("/auth/request", { email: "spam@test.in" }); ok(last.status_ === 429, "sign-in codes limited"); for (let i = 0; i < 11; i++) last = await call("/dairy/join", { code: "ZZZZZZ" }, d2); ok(last.status_ === 429, "share-code guessing limited");
ok((await call("/me/delete", {}, f2)).status_ === 400 && (await call("/me/delete", { confirm: "DELETE" }, f2)).ok && (await call("/me", null, f2)).status_ === 401 && !(await call("/admin/users", null, adm)).users.some(u => u.email === "f2@test.in") && !(await call("/admin/devices", null, adm)).devices.some(d => d.id === "ab0000000002"), "a person can delete their account and data");
await call("/admin/users/revoke", { email: "farmer@test.in" }, adm); ok((await call("/me", null, s)).signin, "suspended user is signed out");
console.log(`${n - bad}/${n} checks passed`); process.exit(bad ? 1 : 0);
