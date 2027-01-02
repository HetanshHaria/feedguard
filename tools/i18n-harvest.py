"""Makes site/assets/i18n/en.json: every English sentence farmers and dairies see, numbers as {n0}, {n1}…
1. COLLECT=1 python3 test/ui-app.py en ; COLLECT=1 python3 test/ui-site.py en   (pages report what they show)
2. python3 tools/i18n-harvest.py
Left in English on purpose: the admin portal, the desktop developer tools and the legal texts."""
import json, os, re
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."); out = {}
NUM = re.compile(r"(?<![\w{</])-?\d[\d.,:]*(?<![.,:])|(?<=CO₂ )\d+"); KEEP = re.compile(r"^[\W\d_]*$|^(FeedGuard|CO₂|ppm|CSV|PDF|Wi-Fi|Bluetooth|km|OK|[A-Z0-9]{6}|FeedGuard-XXXX)$")
TECH = re.compile(r"^(bad |device auth|not paired|too many claims|ok$|Body is not|Not an Expo|Unknown action|No such firm)|^(Probe|Sack) A\b|administrator")
def add(s):
    s = re.sub(r"\s+", " ", s).strip(); i = iter(range(99)); k = NUM.sub(lambda m: "{n%d}" % next(i), s)
    if re.search(r"[A-Za-z]{2}", k) and not KEEP.match(s) and "@" not in s and not TECH.search(s) and not re.search(r"\bDemo\b|<\d> & co|…$^", s): out[k] = k
for port in (9001, 9002):
    for page, seen in json.load(open(f"/tmp/fg-seen-{port}.json")).items():
        if not page.startswith(("/admin", "/legal")): [add(s) for s in seen]
# sentences that appear only after something happens: messages, confirmations, server errors
src = lambda f: open(R + "/" + f).read()
STR = r'"((?:[^"\\]|\\.)*)"'
for f in ("site/app/app.js", "site/app/ble.js", "site/app/sim/sim.js", "site/app/chart.js", "site/dairy/dairy.js", "site/log/logview.js", "site/support/site.js"):
    t = src(f)
    for m in re.finditer(r"(?:toast|confirm|Error|alert|say|fail|err)\(\s*" + STR, t): add(m[1].replace('\\"', '"'))
    for m in re.finditer(STR, t):
        if re.match(r"^[A-Z][^<>{}=;]*[a-z.?!)]$", m[1]) and " " in m[1]: add(m[1].replace('\\"', '"'))
core = src("netlify/functions-src/core.mjs").split("async function adminRoute")[0]
for m in re.finditer(r"error: " + STR, core): add(m[1].replace('\\"', '"'))
for m in re.finditer(r"error: `([^`]*)`", core): add(re.sub(r"\$\{[^}]*\}", "9", m[1]))
for f in ("desktop/ui/shell.html",):
    for m in re.finditer(r">([^<>{}]*[A-Za-z]{2}[^<>{}]*)<", src(f).split("</style>")[-1]): add(m[1])
add("A red light does not clear by itself, even if the numbers fall. In the app, mark the sack as thrown away, then put the probe in a new sack. Drying does not make a red sack safe.")
out.pop("A red light does not clear by itself, even if the numbers fall. In the app, mark the sack as dried or discarded.", None)
for s in ("Red line", "Amber line", "Damp above 70%", "Around"): add(s)      # drawn inside charts
for m in ("auto", "light", "dark"): add(f"Theme: {m}"); add(f"Theme: {m} (click to change)"); add(m.capitalize())   # assets/theme.js, whichever the test saw
out.pop("About", None)
json.dump(dict(sorted(out.items())), open(R + "/site/assets/i18n/en.json", "w"), ensure_ascii=False, indent=0); print(len(out), "sentences,", sum(map(len, out)), "characters")
