#!/usr/bin/env python3
"""Screens of the farmer app and the simulator, phone and desktop, into test/shots/.
   python3 test/ui-app.py [language code] [--dark]
Starts its own test server (PORT, default 9001), adds demo data through the API, and fails on a
console error or anything wider than the screen."""
import json, os, re, subprocess, sys, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
PORT = os.environ.get("PORT", "9001"); BASE = f"http://localhost:{PORT}"
args = [a for a in sys.argv[1:] if not a.startswith("--")]; LANG = args[0] if args else "en"; DARK = "--dark" in sys.argv
SHOTS = ROOT / "test/shots"; SHOTS.mkdir(exist_ok=True)
bad = []

def api(path, body=None, tok=None, **headers):
    h = {"content-type": "application/json", **({"authorization": "Bearer " + tok} if tok else {}), **{k.replace("_", "-"): v for k, v in headers.items()}}
    r = urllib.request.Request(BASE + "/api" + path, json.dumps(body).encode() if body is not None else None, h)
    return json.load(urllib.request.urlopen(r))
def code(): return [m["subject"][:6] for m in json.load(open(f"/tmp/fg{PORT}-mail.json")) if re.match(r"\d{6}", m["subject"])][-1]
def signin(email, name="", org=""):
    api("/auth/request", {"email": email}); return api("/auth/verify", {"email": email, "code": code(), "lang": LANG, "profile": {"name": name, "org": org}})["session"]
def rows(kind, days, seed):
    js = f"import('{ROOT}/site/assets/story.js').then(m=>console.log(JSON.stringify(m.story('{kind}',{{start:Math.floor(Date.now()/1000)-{days}*86400,days:{days},seed:{seed}}}))))"
    return json.loads(subprocess.check_output(["node", "-e", js]))
def probe(s, n, name, story, days, sack, bat=84):
    d, t = f"{n:012x}", f"{n:040x}"; api("/devices/pair", {"device_id": d, "token": t, "name": name, "fw": "0.9.0"}, s)
    x = api("/sacks", {**sack, "device": d}, s)["sack"]
    api("/ingest", {"fw": "0.9.0", "hw": "fg-c3", "bat": bat, "rows": rows(story, days, n % 97)}, t, x_device_id=d); return x["id"], d

def seed():
    api("/admin/auth/request", {"email": "owner@test.in"}); adm = api("/admin/auth/verify", {"email": "owner@test.in", "code": code()})["session"]
    kits = api("/admin/kits", {"count": 4, "slots": 6, "label": "ui"}, adm)["codes"]
    for i in range(2):
        o = signin(f"demo{i}@test.in", "Demo", "Demo farm"); api("/kit/activate", {"code": kits[i]}, o)
        probe(o, 0xb0 + i, "Probe", "hotdamp", 4, {"name": "Sack", "feed": "maize", "supplier": "Demo Feeds"})
        api("/me", {"village": "Demo village", "geo": [22.55, 72.95], "map_opt_in": True}, o)
    s = signin("farmer@test.in", "Demo Farmer", "Demo farm"); api("/kit/activate", {"code": kits[2]}, s)
    red, d = probe(s, 0xa1, "Probe 1", "damp", 6, {"name": "Sack <4> & co", "feed": "cottonseed_cake", "supplier": "Demo Feeds", "batch": "B12", "opened": "2026-12-20", "place": "Back wall"})
    amber, _ = probe(s, 0xa2, "Probe 2", "hotdamp", 5, {"name": "Sack 7", "feed": "maize", "supplier": "Demo Feeds", "place": "Near the door"})
    probe(s, 0xa3, "Probe 3", "lowbat", 6, {"name": "Sack 2", "feed": "pellets", "place": "Shelf"}, 9)
    probe(s, 0xa4, "Probe 4", "dry", 0.4, {"name": "New sack", "feed": "mixed"})
    api("/me", {"village": "Demo village", "geo": [22.56, 72.96], "map_opt_in": True}, s)
    api("/sacks", {"name": "Spare sack", "feed": "chaff"}, s)
    old = api("/sacks", {"name": "Old sack", "feed": "pellets"}, s)["sack"]["id"]; api(f"/sacks/{old}/action", {"action": "discarded", "reason": "Mould seen"}, s)
    api(f"/sacks/{red}/action", {"action": "note", "text": "Smells sour"}, s)
    api("/log/links", {"label": "Demo dairy"}, s); sh = api("/shares", {"devices": [d], "label": "Demo dairy"}, s)
    dairy = signin("staff@test.in", "Demo staff"); api("/dairy/join", {"code": sh["code"]}, dairy); api(f"/dairy/farms/{sh['code']}/visit", {"text": "Store is dry"}, dairy)
    return s, red, amber, d, kits[3]

WIDE = """() => { const w = innerWidth, o = []; if (document.documentElement.scrollWidth > w) o.push('page ' + document.documentElement.scrollWidth);
  for (const e of document.querySelectorAll('.page *, dialog *, .sim *, .box *, .rail *')) { const r = e.getBoundingClientRect();
    if (r.width && (r.right > w + 1 || r.left < -1) && !e.closest('.scroll, .leaflet-container, .bar, .btn, .trk')) { o.push(e.tagName + '.' + (e.className.baseVal ?? e.className) + ' ' + Math.round(r.right)); break; } } return o; }"""
TILE = '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#dfe8d8" stroke="#c5d1bb"/></svg>'

# A pretend probe behind navigator.bluetooth, speaking the protocol in docs/CONTRACT.md.
FAKE_BLE = """(rows) => { const enc = new TextEncoder(), log = window.__ble = []; const ch = () => { const l = []; return { l, addEventListener: (_, f) => l.push(f), startNotifications: async () => {}, say: o => l.forEach(f => f({ target: { value: enc.encode(JSON.stringify(o)) } })) }; };
  const c = { info: ch(), cmd: ch(), resp: ch(), otac: ch(), otad: ch() }, id = '0000000000c1', info = { cmd: 'info', id, fw: '0.9.0', bat: 77, rows: rows.length, cfg_ver: 1 }; let got = 0;
  c.info.readValue = async () => enc.encode(JSON.stringify({ hw: 'fg-c3', cfg_ver: 1 }));
  c.cmd.writeValueWithResponse = async b => { const m = JSON.parse(new TextDecoder().decode(b)); log.push(m.cmd); const say = o => setTimeout(() => c.resp.say(o), 5);
    if (m.cmd === 'info') say(info); else if (m.cmd === 'pairinfo') say({ ok: true, cmd: 'pairinfo', id, token: 'c'.repeat(40), fw: '0.9.0', hw: 'fg-c3' });
    else if (m.cmd === 'dump') { for (let i = 0; i < rows.length; i += 5) say({ cmd: 'rows', rows: rows.slice(i, i + 5) }); say({ ok: true, cmd: 'dump', done: true, count: rows.length, upto: rows.length }); }
    else if (m.cmd === 'calibrate' && !m.cancel) { say({ ok: true, cmd: 'calibrate', seconds: 300 }); setTimeout(() => c.resp.say({ ok: true, cmd: 'caldone', ppm: -12 }), 1500); } else say({ ok: true, cmd: m.cmd }); };
  c.otac.writeValueWithResponse = async b => { const m = JSON.parse(new TextDecoder().decode(b)); log.push('ota ' + m.cmd); setTimeout(() => c.otac.say(m.cmd === 'begin' ? { ok: true, state: 'ready', mtu: 247 } : { ok: true, state: 'done', reboot: true }), 5); };
  c.otad.writeValueWithoutResponse = async b => { const was = got; got += b.byteLength; if ((was >> 12) !== (got >> 12) || b.byteLength < 242) c.otac.say({ ok: true, got }); };
  const svc = { getCharacteristic: async u => c[{ 2: 'info', 3: 'cmd', 4: 'resp', 5: 'otac', 6: 'otad' }[u[7]]] };
  Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: { requestDevice: async () => ({ name: 'FeedGuard-00C1', addEventListener() {}, gatt: { connect: async () => ({ getPrimaryService: async () => svc }), disconnect() {} } }) } }); }"""

def flows(br, kit):
    """What a farmer does: sign in, add a probe by Bluetooth, sync, use it offline, sign out. Runs as the phone app would (native messages are recorded)."""
    def ok(c, m): print("✅" if c else "❌", m); c or bad.append(m)
    c = br.new_context(viewport={"width": 390, "height": 844}, locale="en-IN", accept_downloads=True); p = c.new_page(); p.on("pageerror", lambda e: bad.append(f"flows: page error: {e}"))
    p.goto(f"{BASE}/app/"); p.fill("[name=email]", "flow@test.in"); p.click("#si .btn"); p.wait_for_selector("[name=code]"); p.fill("[name=code]", "000000"); p.fill("[name=name]", "Demo"); p.click("#si .btn"); p.wait_for_selector(".say:not(:empty)")
    ok(True, "wrong sign-in code refused: " + p.inner_text("#si .say")); p.fill("[name=code]", code()); p.click("#si .btn"); p.wait_for_selector("dialog .step-art"); ok(True, "signed in by code, 5 steps shown on the first run")
    for _ in range(5): p.click("dialog [data-n]")
    ok(p.locator(".page h1").inner_text() == "My sacks", "home opens")
    p.evaluate(FAKE_BLE, rows("damp", 6, 5)); p.click(".rail a[href='#/probes']"); p.click("[data-a=addProbe]"); p.click("[data-x=ble]"); p.fill("dialog [name=name]", "Probe A"); p.click("dialog summary"); p.fill("dialog [name=ssid]", "Farm"); p.fill("dialog [name=pass]", "secret123"); p.click("dialog form>button")
    p.wait_for_selector("[name=code]"); p.fill("[name=code]", kit); p.locator("dialog").last.locator("form>button").click(); p.wait_for_function("[...document.querySelectorAll('.say')].some(x => x.textContent === 'Your probe is added.')")
    ok({"pairinfo", "wifi", "wifitest"} <= set(p.evaluate("__ble")), "paired by Bluetooth, kit code asked for, Wi-Fi set"); p.click("dialog form>button:text('OK')"); p.click("dialog [data-y]"); p.fill("dialog [name=name]", "Sack A"); p.click("dialog form>button")
    p.click("dialog [data-y]"); p.click("dialog form>button"); p.wait_for_function("[...document.querySelectorAll('.say')].some(x => x.textContent.startsWith('Done.'))"); ok(p.evaluate("__ble").count("ack") == 1, "Bluetooth sync: " + p.inner_text("dialog .say")); p.click("dialog form>button"); p.wait_for_selector(".now.s3"); ok(True, "the sack page turns red after the sync")
    ok(p.locator("a.wa").get_attribute("href").startswith("https://wa.me/?text="), "WhatsApp button"); p.locator("#c1 svg").hover(position={"x": 120, "y": 60}); ok(p.locator("#c1 .c-cur:not([hidden])").count() == 1, "chart readout: " + p.inner_text("#c1 .c-read"))
    p.goto(f"{BASE}/app/#/probe/0000000000c1"); p.wait_for_selector("[data-a=calibrate]"); p.click("[data-a=calibrate]"); p.click("dialog form>button"); p.wait_for_selector(".count:not(:empty)"); t = p.inner_text(".count"); p.wait_for_function("document.querySelector('dialog .say').textContent.startsWith('Calibration done')"); ok(t in ("5:00", "4:59"), f"calibration countdown from {t}"); p.click("dialog form>button")
    p.click("[data-a=otaBle]"); p.click("dialog form>button"); p.wait_for_function("document.querySelector('dialog .say').textContent.startsWith('Updated')", timeout=120000); p.click("dialog form>button"); p.wait_for_function("document.body.textContent.includes('This probe has the newest version.')"); ok("ota end" in p.evaluate("__ble"), "firmware update over Bluetooth")
    p.goto(f"{BASE}/app/#/log"); p.wait_for_selector("[data-f=csv]")
    for f in ("csv", "pdf"):
        with p.expect_download() as dl: p.click(f"[data-f={f}]")
        ok(Path(dl.value.path()).stat().st_size > 300, "download " + dl.value.suggested_filename)
    p.goto(f"{BASE}/app/#/"); p.wait_for_selector(".sack"); p.evaluate("navigator.serviceWorker.ready.then(() => 1)"); p.reload(); p.wait_for_selector(".sack"); c.set_offline(True); p.reload(); p.wait_for_selector(".sack.s3"); ok("Offline, showing what was saved at" in p.inner_text(".page"), "without internet: app opens with the saved sacks"); p.screenshot(path=str(SHOTS / "offline.png"))
    p.click(".sack"); p.wait_for_selector(".now.s3"); ok(p.locator("#c1 svg").count() == 1, "saved sack page opens offline"); c.set_offline(False)
    p.goto(f"{BASE}/app/#/settings"); p.wait_for_selector("[data-a=signout]"); p.click("[data-a=signout]"); p.wait_for_selector("#si form"); ok(p.evaluate("Object.keys(localStorage).filter(k => k.startsWith('fg.saved') || k === 'fg.session').length") == 0, "sign-out clears everything saved")
    n = c.new_page(); n.add_init_script("window.__fgNativeInfo = { platform: 'android', version: '1.0.0' }; window.__msgs = []; window.ReactNativeWebView = { postMessage: m => __msgs.push(JSON.parse(m)) };")
    n.goto(f"{BASE}/app/"); n.evaluate("s => localStorage.setItem('fg.session', JSON.stringify(s))", signin("flow@test.in")); n.goto(f"{BASE}/app/#/log"); n.reload(); n.click("[data-f=pdf]"); n.wait_for_function("__msgs.some(m => m.type === 'download')"); m = n.evaluate("__msgs"); d = m[-1]
    ok(m[0]["type"] == "session" and m[0]["session"], "phone app is given the session"); ok(d["base64"].startswith("JVBERi") and d["mime"] == "application/pdf", "phone app is given the PDF: " + d["name"])
    n.goto(f"{BASE}/app/#/settings"); n.click("[data-a=signout]"); n.wait_for_function("__msgs.some(m => m.type === 'signout')"); ok(True, "phone app is told about the sign-out"); c.close()

def main():
    s, red, amber, dev, kit = seed()
    screens = [("home", "#/"), ("sack", f"#/sack/{red}"), ("sack-amber", f"#/sack/{amber}"), ("closed", "#/closed"), ("alerts", "#/alerts"), ("probes", "#/probes"), ("probe", f"#/probe/{dev}"),
               ("log", "#/log"), ("share", "#/share"), ("map", "#/map"), ("settings", "#/settings"), ("help", "#/help"), ("more", "#/more")]
    dialogs = {"home": [("add-sack", ["[data-a=addSack]"])], "probes": [("add-probe", ["[data-a=addProbe]"]), ("wifi-code", ["[data-a=addProbe]", "[data-x=code]"])],
               "probe": [("limits", ["[data-a=limits]"]), ("calibrate", ["[data-a=calibrate]"])], "share": [("make-code", ["[data-a=mkShare]"])], "help": [("walkthrough", ["[data-a=walk]", "[data-n]", "[data-n]"])]}
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        if LANG == "en" and not DARK: flows(br, kit)
        for size, w, h in (("phone", 390, 844), ("desktop", 1280, 800)):
            c = br.new_context(viewport={"width": w, "height": h}, has_touch=size == "phone", color_scheme="dark" if DARK else "light", service_workers="block", locale="en-IN")
            c.route("https://tile.openstreetmap.org/**", lambda r: r.fulfill(status=200, content_type="image/svg+xml", body=TILE))
            p = c.new_page(); where = [""]
            def console(m):
                url = (m.location or {}).get("url", "")
                if m.type == "error": bad.append(f"{where[0]}: console: {m.text} {url}")
            p.on("console", console); p.on("pageerror", lambda e: bad.append(f"{where[0]}: page error: {e}"))
            def shot(name, full=True):
                where[0] = f"{size} {name}"; p.wait_for_timeout(450); over = p.evaluate(WIDE)
                if over: bad.append(f"{where[0]}: too wide: {over}")
                p.screenshot(path=str(SHOTS / f"{LANG}{'-dark' if DARK else ''}-{size}-{name}.png"), full_page=full)
            p.goto(f"{BASE}/app/?lang={LANG}"); p.wait_for_selector("#si form"); shot("signin")
            p.evaluate("s => { localStorage.setItem('fg.session', JSON.stringify(s)); localStorage.setItem('fg.walked', '1'); }", s); p.reload()
            for name, route in screens:
                where[0] = f"{size} {name}"; p.goto(f"{BASE}/app/{route}"); p.wait_for_timeout(150)
                p.wait_for_function("!document.querySelector('.wait') && document.querySelector('.page h1')"); shot(name)
                for dlg, clicks in dialogs.get(name, []):
                    for k in clicks: p.click(k)
                    p.wait_for_selector("dialog[open]"); shot(dlg, False); p.keyboard.press("Escape")
            where[0] = f"{size} sim"; p.goto(f"{BASE}/app/sim/"); p.click('[data-s="4"]'); p.wait_for_selector(".sk.s3", timeout=60000); shot("sim")
            p.click("[data-m=live]"); shot("sim-live"); c.close()
        br.close()

srv = subprocess.Popen(["node", "test/server.mjs"], cwd=ROOT, env={**os.environ, "PORT": PORT}, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
try:
    while "ready" not in (line := srv.stdout.readline()):
        if not line: sys.exit("the test server did not start (is the port in use?)")
    main()
finally: srv.terminate()
print("\n".join(dict.fromkeys(bad)) or f"✅ all screens fine ({LANG}), see {SHOTS}"); sys.exit(bool(bad))
