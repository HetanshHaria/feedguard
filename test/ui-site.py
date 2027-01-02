"""Screens of the website, dairy app, log page and admin portal, phone and desktop, into test/shots/.
   python3 test/ui-site.py [language, default en]      Starts its own test server (PORT, default 9002).
   Fails on console errors, page errors, sideways overflow, or a broken step."""
import base64, json, os, re, subprocess, sys, time, urllib.error, urllib.request
from playwright.sync_api import sync_playwright
LANG = sys.argv[1] if len(sys.argv) > 1 else "en"; PORT = os.environ.get("PORT", "9002"); TMP = "/tmp/fg" + ("" if PORT == "8888" else PORT)
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); SHOTS = ROOT + "/test/shots/"; os.makedirs(SHOTS, exist_ok=True)
H = f"http://localhost:{PORT}"; EN = LANG == "en"; bad = []; done = 0
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mM8ceLEfwAIAANnq0xMYAAAAABJRU5ErkJggg==")

# Text that is too faint to read in sunlight: contrast under 4.5 (3 for large text) against the nearest solid background.
FAINT = """()=>{const c=document.createElement('canvas').getContext('2d',{willReadFrequently:true}),px=v=>{c.clearRect(0,0,1,1);c.fillStyle=v;c.fillRect(0,0,1,1);return [...c.getImageData(0,0,1,1).data]},
 lum=p=>{const f=p.slice(0,3).map(v=>(v/=255)<=.03928?v/12.92:((v+.055)/1.055)**2.4);return .2126*f[0]+.7152*f[1]+.0722*f[2]},over=(a,b)=>[0,1,2].map(i=>a[i]*a[3]/255+b[i]*(1-a[3]/255)).concat(255),out=new Set();
 const bg=e=>{const l=[];for(;e;e=e.parentElement){const p=px(getComputedStyle(e).backgroundColor);if(p[3]){l.push(p);if(p[3]==255)break}}return l.reverse().reduce((b,a)=>over(a,b),[255,255,255,255])};
 const w=document.createTreeWalker(document.body,4);while(w.nextNode()){const e=w.currentNode.parentElement;if(!w.currentNode.nodeValue.trim()||e.closest('svg,script,style,option,:disabled,.leaflet-container,.sr,.toast')||!e.checkVisibility())continue;
  const s=getComputedStyle(e),b=bg(e),a=lum(over(px(s.color),b)),d=lum(b),r=(Math.max(a,d)+.05)/(Math.min(a,d)+.05),z=parseFloat(s.fontSize);if(r<(z>=24||z>=18.6&&s.fontWeight>=700?3:4.5))out.add(r.toFixed(1)+' '+w.currentNode.nodeValue.trim().slice(0,30))}return [...out]}"""

def check(c, m):
    global done; done += 1; print("ok  " if c else "FAIL", m)
    if not c: bad.append(m)
def call(p, body=None, tok=None, **h):
    r = urllib.request.Request(H + "/api" + p, data=None if body is None else json.dumps(body).encode(), headers={"content-type": "application/json", **({"authorization": "Bearer " + tok} if tok else {}), **h})
    try: return json.loads(urllib.request.urlopen(r).read())
    except urllib.error.HTTPError as e: raise SystemExit(f"{p}: {e.code} {e.read().decode()}")
def code(to): return [re.match(r"\d{6}", m["subject"]).group(0) for m in json.load(open(TMP + "-mail.json")) if to in json.dumps(m["to"]) and re.match(r"\d{6}", m["subject"])][-1]
def signin(email, **profile): call("/auth/request", {"email": email}); return call("/auth/verify", {"email": email, "code": code(email), "profile": profile})["session"]
def story(kind, start, days, seed):
    js = f'import("{ROOT}/site/assets/story.js").then(m=>console.log(JSON.stringify(m.story("{kind}",{{start:{start},days:{days},seed:{seed}}}))))'
    return json.loads(subprocess.check_output(["node", "-e", js]))

def seed():
    now = int(time.time()); call("/admin/auth/request", {"email": "owner@test.in"}); adm = call("/admin/auth/verify", {"email": "owner@test.in", "code": code("owner@test.in")})["session"]
    kits = call("/admin/kits", {"count": 4, "slots": 4, "label": "Demo"}, adm)["codes"]; d = {"adm": adm}
    def farm(i, name, village, kinds, supplier):
        s = signin(f"farm{i}@test.in", name=f"Demo farmer {i}", org=name, phone="00000 00000"); call("/kit/activate", {"code": kits[i]}, s)
        call("/me", {"village": village, "map_opt_in": True, "geo": [22.56 + i / 100, 72.93]}, s); ids = []
        for n, (kind, feed) in enumerate(kinds):
            dev, tok = f"ab{i:04d}{n:06d}", f"{i}{n}" * 20; call("/devices/pair", {"device_id": dev, "token": tok, "name": f"Probe {n + 1}"}, s)
            sack = call("/sacks", {"name": f"Sack {n + 1}", "feed": feed, "supplier": supplier, "batch": "D-12", "opened": time.strftime("%Y-%m-%d", time.gmtime(now - 7 * 86400)), "kg": 50, "place": "Back wall", "device": dev}, s)["sack"]; ids.append(sack["id"])
            days = 0.5 if kind == "new" else 6; rows = story("dry" if kind == "new" else kind, now - int(days * 86400), days, i * 10 + n); call("/ingest", {"fw": "1.0.0", "hw": "fg-c3", "bat": 12 if n == 1 else 86, "rows": rows}, tok, **{"x-device-id": dev})
        return s, ids
    s1, sacks = farm(1, "Demo Farm One", "Demo Village", [("damp", "pellets"), ("dry", "maize"), ("hotdamp", "cottonseed_cake"), ("new", "mixed")], "Demo Feeds")
    s2, _ = farm(2, "Demo Farm Two", "Demo Village", [("dry", "pellets")], "Demo Feeds"); s3, _ = farm(3, "Demo Farm Three", "Demo Village", [("damp", "chaff")], "Demo Feeds")
    d["codes"] = [call("/shares", {"devices": "all", "show_phone": True}, s)["code"] for s in (s1, s2)]; d["sacks"] = sacks
    lk = lambda **k: call("/log/links", {"days": 90, **k}, s1); k = lambda L: L["link"].split("k=")[1]
    a, r, e = lk(valid_days=7), lk(valid_days=7), lk(valid_days=1 / 1440); call("/log/links/revoke", {"id": r["id"]}, s1); d.update(log=k(a), revoked=k(r), expired=k(e), exp_at=e["expires"] / 1000)
    call("/support", {"name": "Demo person", "email": "demo@test.in", "topic": "Help", "message": "The light is blue. Is that right?"}); return d

def main():
    d = seed()
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        def context(size):
            w, h = (390, 844) if size == "phone" else (1280, 800); c = b.new_context(viewport={"width": w, "height": h}, locale="en-IN", color_scheme="light", accept_downloads=True)
            c.add_init_script(f"if(!localStorage.getItem('fg-lang'))localStorage.setItem('fg-lang','{LANG}')"); c.route("https://tile.openstreetmap.org/**", lambda r: r.fulfill(body=PNG, content_type="image/png")); return c
        def page(c, ok=()):
            pg = c.new_page(); pg.allow = list(ok)
            pg.on("console", lambda m: m.type == "error" and not any(a in m.text for a in pg.allow) and check(False, f"console at {pg.url}: {m.text}")); pg.on("pageerror", lambda e: check(False, f"page error at {pg.url}: {e}")); return pg
        def shot(pg, name, size, full=True):
            pg.wait_for_timeout(450); w, v = pg.evaluate("[document.documentElement.scrollWidth, document.documentElement.clientWidth]"); check(w <= v, f"{size} {name}: fits ({w}/{v})")
            pg.add_style_tag(content="*{transition:none!important}")      # no half-changed colours in the pictures
            for theme in ("dark", "light"):
                pg.evaluate("t=>document.documentElement.dataset.theme=t", theme); pg.wait_for_timeout(250); faint = pg.evaluate(FAINT); check(not faint, f"{size} {name} {theme}: readable contrast {faint[:6] or ''}")
                pg.screenshot(path=f"{SHOTS}site-{name}-{size}-{LANG}{'-dark' if theme == 'dark' else ''}.png", full_page=full)
        for size in ("phone", "desktop"):
            c = context(size); pg = page(c)
            for path, name in [("/", "home"), ("/support/", "support"), ("/download/", "download"), ("/legal/privacy.html", "privacy"), ("/legal/terms.html", "terms"), ("/iphone/", "iphone"), ("/iphone/dairy/", "iphone-dairy"), ("/app/?gate=1", "gate-app"), ("/dairy/?gate=1&code=ABC123", "gate-dairy")]:
                pg.goto(H + path); pg.wait_for_load_state("networkidle"); shot(pg, name, size)
            pg.goto(H + "/"); seen = []
            for v in (0, 8, 15, 24): pg.eval_on_selector("#day", "(e,v)=>{e.value=v;e.oninput()}", str(v)); seen.append(pg.get_attribute("#tchip .st", "class"))
            check(seen == ["st st0", "st st1", "st st2", "st st3"], "home: slider shows all four states")
            if size == "phone": pg.click(".menu-btn"); shot(pg, "menu", size, False); pg.click(".menu-btn")
            f = pg.locator("form[data-support]"); f.locator("#sn").fill("Demo"); f.locator("#se").fill(f"{size}@test.in"); f.locator("#sm").fill("Please tell me about a kit."); f.locator("button").click(); f.locator(".notice.ok").wait_for(); check(True, "contact form sends")
            # log links
            pg.goto(f"{H}/log/?k={d['log']}"); pg.wait_for_selector(".d-sack"); shot(pg, "log", size); check(pg.locator(".d-sack").count() == 4, "log link: 4 sacks")
            if size == "desktop": pg.emulate_media(media="print"); check(not pg.locator(".d-acts").first.is_visible(), "log prints without buttons"); pg.pdf(path=SHOTS + f"site-log-print-{LANG}.pdf", format="A4"); pg.emulate_media(media="screen")
            bad_pg = page(c, ["Failed to load resource"])
            for name, key in [("invalid", d["log"][:-1] + ("0" if d["log"][-1] != "0" else "1")), ("revoked", d["revoked"]), ("missing", "")]: bad_pg.goto(f"{H}/log/?k={key}"); bad_pg.wait_for_selector("main h1"); shot(bad_pg, "log-" + name, size)
            # dairy app
            email = f"dairy-{size}@test.in"; pg.goto(f"{H}/dairy/?code={d['codes'][0].lower()}"); pg.wait_for_selector("#f1"); shot(pg, "dairy-signin", size)
            pg.fill("#em", email); pg.click("#f1 .btn"); pg.wait_for_selector("#f2:not(.hide)"); shot(pg, "dairy-code", size); pg.fill("#cd", code(email)); pg.fill("#nm", "Demo Visitor"); pg.click("#f2 .btn")
            pg.wait_for_selector("#jf"); check(pg.input_value("#jc") == d["codes"][0], "join code filled in from the link"); shot(pg, "dairy-join", size); pg.click("#jf .btn"); pg.wait_for_selector("#vf"); check(pg.locator(".d-item").count() == 4, "joined: 4 sacks")
            pg.goto(H + "/dairy/#/"); pg.wait_for_selector("a[href='#/join']"); pg.click("a[href='#/join']"); pg.fill("#jc", d["codes"][1]); pg.click("#jf .btn"); pg.wait_for_selector("#vf"); pg.click(".back"); pg.wait_for_selector(".d-item.c3")
            check(pg.locator(".d-item").first.get_attribute("class").endswith("c3"), "farms: worst first"); shot(pg, "dairy-farms", size)
            pg.locator(".d-item").first.click(); pg.wait_for_selector("#vf"); pg.fill("#vt", "Store is dry <b>now</b>"); pg.select_option("#vs", d["sacks"][0]); pg.click("#vf .btn"); pg.wait_for_selector("#vl li"); check("<b>now</b>" in pg.inner_text("#vl li q"), "visit note saved, shown as plain text"); shot(pg, "dairy-farm", size)
            pg.locator("[data-tr]").first.click(); pg.wait_for_selector(".toast"); check(True, "translate answers when the service is down")
            for kind, head in (("pdf", b"%PDF"), ("csv", b"\xef\xbb\xbf")):
                with pg.expect_download() as dl: pg.click(f"[data-file={kind}]")
                check(open(dl.value.path(), "rb").read(4).startswith(head) and dl.value.suggested_filename.endswith(kind), f"dairy {kind} download")
            pg.locator(".d-item").first.click(); pg.wait_for_selector(".d-days"); shot(pg, "dairy-sack", size); pg.select_option("#sp", "7"); pg.wait_for_timeout(400); check(pg.input_value("#sp") == "7" and pg.locator(".d-days tbody tr").count() >= 6, "sack log: time span changes")
            pg.goto(H + "/dairy/#/map"); pg.wait_for_selector(".d-pin"); shot(pg, "dairy-map", size); check("OpenStreetMap" in pg.inner_text(".leaflet-control-attribution"), "map credits OpenStreetMap")
            pg.goto(H + "/dairy/#/settings"); pg.wait_for_selector("#sf"); shot(pg, "dairy-settings", size); pg.fill("#nm", "New Name"); pg.click("#sf .btn"); pg.wait_for_selector(".toast")
            # offline copy
            pg.goto(H + "/dairy/#/"); pg.evaluate("navigator.serviceWorker.ready.then(()=>1)"); pg.reload(); pg.wait_for_selector(".d-item"); pg.allow = ["ERR_INTERNET_DISCONNECTED", "Failed to load resource"]; c.set_offline(True); pg.reload(); pg.wait_for_selector(".notice.warn"); check(pg.locator(".d-item").count() == 2, "offline: farms open from the saved copy"); shot(pg, "dairy-offline", size)
            pg.locator(".d-item").first.click(); pg.wait_for_selector("#vf"); check(True, "offline: farm opens"); c.set_offline(False); pg.reload(); pg.wait_for_selector("#vf"); pg.allow = []
            pg.on("dialog", lambda x: x.accept()); pg.click("#lv"); pg.wait_for_selector("a[href='#/join']"); pg.wait_for_timeout(300); check(pg.locator(".d-item").count() == 1, "left the farm")
            pg.goto(H + "/dairy/#/settings"); pg.wait_for_selector("#so"); pg.click("#so"); pg.wait_for_selector("#f1"); check(pg.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('fg-dairy-')).length") == 0, "sign out clears the saved copy")
            # admin portal
            if size == "phone":
                pg.goto(H + "/admin/"); pg.wait_for_selector("#f1"); shot(pg, "admin-signin", size); pg.fill("#em", "owner@test.in"); pg.click("#f1 button"); pg.wait_for_selector("#f2:not(.hide)"); pg.fill("#cd", code("owner@test.in")); pg.click("#f2 button"); pg.wait_for_selector(".kpi")
            else: pg.goto(H + "/admin/"); pg.evaluate("s=>sessionStorage.setItem('fg.admin',s)", d["adm"]); pg.reload(); pg.wait_for_selector(".kpi")
            go = lambda r: (pg.goto(f"{H}/admin/#/{r}"), pg.wait_for_load_state("networkidle"), pg.wait_for_timeout(200)); wait = lambda s: pg.wait_for_selector(s); toast = lambda: (pg.wait_for_selector(".toast"), pg.evaluate("document.querySelectorAll('.toast').forEach(t=>t.remove())"))
            go("coops"); pg.click("#nc"); pg.fill("[name=name]", "Demo Co-op " + size); pg.fill("[name=staff]", f"a-{size}@test.in\nb-{size}@test.in"); shot(pg, "admin-coop-new", size, False); pg.click(".modal .btn:not(.ghost)"); pg.locator("#view td", has_text=f"b-{size}@test.in").wait_for(); check(True, "admin: co-op made")
            go("probes"); pg.locator("[data-cf]").first.click(); pg.fill("[name=amber_rise_ppm]", "300"); shot(pg, "admin-probe-settings", size, False); pg.click(".modal .btn:not(.ghost)"); toast(); check(any(x["config"]["amber_rise_ppm"] == 300 for x in call("/admin/devices", tok=d["adm"])["devices"]), "admin: probe settings saved")
            go("kits"); pg.click("#mk"); pg.fill("#n", "2"); pg.click("#go"); wait("#pk"); check(len(re.findall(r"FG-\w{4}-\w{4}-\w{4}", pg.input_value(".modal textarea"))) == 2, "admin: kit codes shown once"); shot(pg, "admin-kits-new", size, False); pg.evaluate("window.print=()=>{window.cards=document.querySelectorAll('.kit-print div').length}"); pg.click("#pk"); check(pg.evaluate("window.cards") == 2, "admin: kit cards print"); pg.click("#cl"); pg.wait_for_timeout(300); pg.locator("[data-h]").first.click(); wait(".pill.bad"); check(True, "admin: kit revoked")
            go("firmware"); pg.fill("[name=version]", "1.0." + ("1" if size == "phone" else "2")); pg.set_input_files("[name=bin]", {"name": "f.bin", "mimeType": "application/octet-stream", "buffer": b"\xe9" + bytes(60000)}); pg.click("#up button"); toast(); pg.locator("[data-w]").first.click(); wait("[data-x='0']"); check(True, "admin: firmware uploaded and withdrawn")
            go("releases"); pg.fill("#nt", "Demo notice"); pg.fill("[data-p=android][data-f=url]", "https://example.com/a.apk"); pg.click("#sv"); toast(); check(call("/app/latest?platform=android")["url"].endswith("a.apk"), "admin: release saved"); pg.fill("#nt", ""); pg.fill("[data-p=android][data-f=url]", ""); pg.click("#sv"); toast()
            go("email"); pg.click("#mt"); wait("#mo .pill"); check(pg.locator("#mo .pill.ok").count() == 4, "admin: email check and test"); pg.fill("#bc [name=subject]", "Hello"); pg.fill("#bc [name=text]", "A test message"); pg.click("#bc [name=test]"); pg.wait_for_function("document.querySelector('#bo').textContent"); check("1" in pg.inner_text("#bo"), "admin: broadcast to me only")
            go("tickets"); pg.locator("textarea").first.fill("Blue means the probe is learning."); pg.locator("[data-send]").first.click(); toast(); wait(".notice.ok"); check(True, "admin: ticket answered")
            go("map"); pg.locator("[data-hide]").first.click(); wait("[data-show]"); shot(pg, "admin-map-hidden", size); pg.click("[data-show]"); pg.wait_for_selector("[data-show]", state="detached"); pg.fill("#mg [name=a]", "Dmo Village"); pg.fill("#mg [name=b]", "Demo Village"); pg.click("#mg .btn"); wait("[data-un]"); pg.click("[data-un]"); pg.wait_for_selector("[data-un]", state="detached"); check(True, "admin: map names hidden, shown, merged, undone")
            go("admins"); pg.fill("#add input", "second@test.in"); pg.click("#add button"); wait("[data-rm]"); pg.click("[data-rm]"); pg.wait_for_selector("[data-rm]", state="detached"); check(True, "admin: admin added and removed")
            go("invite"); pg.fill("#inv [name=email]", f"inv-{size}@test.in"); pg.click("#inv .btn"); pg.locator("#view td", has_text=f"inv-{size}@test.in").wait_for(); check(True, "admin: invite sent")
            go("users"); pg.locator("#ut button.danger").last.click(); wait("#ut [data-r='1']"); pg.locator("#ut [data-r='1']").first.click(); pg.wait_for_selector("#ut [data-r='1']", state="detached"); check(True, "admin: user suspended and restored")
            for r in ("", "users", "coops", "probes", "alerts", "kits", "firmware", "releases", "email", "invite", "tickets", "map", "audit", "admins"): go(r); check(pg.locator("#view>.notice:not(.warn)").count() == 0, f"admin {r or 'overview'} opens"); shot(pg, "admin-" + (r or "overview"), size)
            c.close()
        time.sleep(max(0, d["exp_at"] - time.time()) + 1); c = context("phone"); pg = page(c, ["Failed to load resource"]); pg.goto(f"{H}/log/?k={d['expired']}"); pg.wait_for_selector("main h1"); check(not EN or "expired" in pg.inner_text("h1"), "expired link explains itself"); shot(pg, "log-expired", "phone"); b.close()

srv = subprocess.Popen(["node", "test/server.mjs"], cwd=ROOT, env={**os.environ, "PORT": PORT}, stdout=subprocess.PIPE, text=True)
try: assert "ready" in srv.stdout.readline(); main()
finally: srv.terminate()
print(f"{done - len(bad)}/{done} checks passed"); sys.exit(bool(bad))
