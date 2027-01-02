// Local test server: static site + /api via the bundled function, fake Blobs + fake Brevo.
import http from "node:http";
const PORT = +(process.env.PORT || 8888), TMP = PORT === 8888 ? "/tmp/fg" : "/tmp/fg" + PORT;   // PORT=9001 runs a second, separate copy
import fs from "node:fs"; import path from "node:path";
import { BlobsServer } from "@netlify/blobs/server";
import { rmSync } from "node:fs"; rmSync(TMP + "-blobs", { recursive: true, force: true });
const SITE = new URL("../site/", import.meta.url).pathname;
const blobs = new BlobsServer({ directory: TMP + "-blobs", port: PORT + 1000, token: "tok" });
await blobs.start();
process.env.NETLIFY_BLOBS_CONTEXT = Buffer.from(JSON.stringify({ edgeURL: "http://localhost:" + (PORT + 1000) + "", token: "tok", siteID: "site1", uncachedEdgeURL: "http://localhost:" + (PORT + 1000) + "" })).toString("base64");
Object.assign(process.env, { BREVO_API_KEY: "test", BREVO_SENDER_EMAIL: "noreply@feedguard.test", FEEDGUARD_SUPPORT_EMAIL: "owner@test.in", FEEDGUARD_ADMIN_EMAILS: "Fixed@test.in, other@test.in" });
globalThis.MAIL = []; const PUSH = []; fs.writeFileSync(TMP + "-push.json", "[]");
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, o) => {
  const s = String(u);
  if (s.startsWith("https://api.brevo.com")) {
    if (s.endsWith("/smtp/email")) { const b = JSON.parse(o.body); MAIL.push(b); fs.writeFileSync(TMP + "-mail.json", JSON.stringify(MAIL.slice(-20))); return new Response(JSON.stringify({ messageId: "m" + MAIL.length }), { status: 201 }); }
    if (s.endsWith("/account")) return new Response(JSON.stringify({ plan: [{ type: "free", credits: 300 }] }));
    if (s.endsWith("/senders")) return new Response(JSON.stringify({ senders: [{ email: "noreply@feedguard.test", active: true }] }));
  }
  if (s.startsWith("https://exp.host")) { const b = JSON.parse(o.body); PUSH.push(...b); fs.writeFileSync(TMP + "-push.json", JSON.stringify(PUSH)); return new Response(JSON.stringify({ data: b.map(() => ({ status: "ok" })) })); }
  if (s.includes("mymemory")) return new Response("{}", { status: 503 });
  if (s.startsWith("https://")) throw new Error("no outside network in tests: " + s);
  return realFetch(u, o);
};
process.env.FG_REMOTE_CODE = "off";
const { default: handler } = await import("../netlify/functions/api.mjs");
const SEEN = {};
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".mjs": "text/javascript", ".bin": "application/octet-stream", ".webmanifest": "application/manifest+json" };
http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://localhost:" + PORT + "");
  if (u.pathname.startsWith("/api/")) {
    const chunks = []; for await (const c of req) chunks.push(c);
    const r = await handler(new Request(u, { method: req.method, headers: req.headers, body: ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.concat(chunks), redirect: "manual" }), { ip: req.headers["x-test-ip"] || "127.0.0.1" });
    res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer())); return;
  }
  // COLLECT=1: every page reports the English sentences it shows (tools/i18n-harvest.py)
  if (process.env.COLLECT && u.pathname === "/__seen") { const b = []; for await (const c of req) b.push(c); const { page, seen } = JSON.parse(Buffer.concat(b)); SEEN[page] = [...new Set([...(SEEN[page] || []), ...seen])]; fs.writeFileSync("/tmp/fg-seen-" + PORT + ".json", JSON.stringify(SEEN)); res.writeHead(204); res.end(); return; }
  if (process.env.COLLECT && u.pathname === "/assets/i18n.js") { res.writeHead(200, { "content-type": "text/javascript" }); res.end("window.__fgI18nCollect = true;\n" + fs.readFileSync(path.join(SITE, "assets/i18n.js")) + `\n{ let n = 0; const go = () => { const s = fgI18n.seen(); if (s.length > n) { n = s.length; navigator.sendBeacon("/__seen", JSON.stringify({ page: location.pathname, seen: s })); } }; setInterval(go, 150); addEventListener("pagehide", go); }`); return; }
  let p = path.join(SITE, decodeURIComponent(u.pathname)); if (p.endsWith("/")) p += "index.html";
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) { res.writeHead(302, { location: u.pathname + "/" + u.search }); res.end(); return; }
  if (!fs.existsSync(p)) { res.writeHead(404); res.end("nf"); return; }
  res.writeHead(200, { "content-type": TYPES[path.extname(p)] || "application/octet-stream" }); fs.createReadStream(p).pipe(res);
}).listen(PORT, () => console.log("ready"));
