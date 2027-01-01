"""Makes site/media/feedguard-setup.mp4 and its poster feedguard-setup.jpg. Every picture is drawn below as SVG.
   python3 tools/setup-video.py            the video (about 75 s, 1280x720, no sound)
   python3 tools/setup-video.py --check    one sheet of stills, /tmp/fg-video.png, to look at first
The logo comes from site/assets/logo-1024.png and the state icons from site/assets/icons.js: replace those and run again.
Needs playwright, Google Chrome and ffmpeg (set CHROME if it is somewhere else)."""
import base64, io, os, re, subprocess, sys
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright
ROOT, FPS = Path(__file__).resolve().parent.parent, 25
logo = io.BytesIO(); Image.open(ROOT / "site/assets/logo-1024.png").convert("RGBA").resize((640, 640), Image.LANCZOS).save(logo, "PNG")
icons = re.sub(r"^export ", "", (ROOT / "site/assets/icons.js").read_text(), flags=re.M)

SCENES = r"""
const LOGO = "data:image/png;base64,@LOGO@";
const NAVY = "#182D42", GREEN = "#135235", AMBER = "#E19319", PAPER = "#F7F8F4", MIST = "#E4ECE5", STEEL = "#B9C5CE", CLOTH = "#FBF6EA", SKIN = "#B97A4E";
const BLUE = "#1565C0", S = ["#1565C0", "#2E7D32", "#F57F17", "#C62828"], ST = ["#1565C0", "#2E7D32", "#A84C00", "#C62828"];
const cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), ease = x => x * x * (3 - 2 * x), seg = (t, a, b) => ease(cl((t - a) / (b - a))), mix = (a, b, k) => a + (b - a) * k;
const g = (x, y, s, body, more = "") => `<g transform="translate(${x} ${y}) scale(${s})" ${more}>${body}</g>`, fade = (k, body, dy = 18) => k <= 0 ? "" : `<g opacity="${k}" transform="translate(0 ${(1 - k) * dy})">${body}</g>`;
const txt = (x, y, size, s, { w = 700, c = NAVY, a = "start" } = {}) => `<text x="${x}" y="${y}" font-size="${size}" font-weight="${w}" fill="${c}" text-anchor="${a}">${s}</text>`;
const st = (s, x, y, size) => `<g transform="translate(${x - size / 2} ${y - size / 2})" color="${S[s]}">${stateIcon(s, size)}</g>`;
const tick = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${S[1]}"/><path d="M${x - r * .45} ${y + r * .05}l${r * .32} ${r * .32} ${r * .6} ${-r * .66}" fill="none" stroke="#fff" stroke-width="${r * .22}" stroke-linecap="round" stroke-linejoin="round"/>`;
const ring = (x, y, r, k, c = AMBER) => `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#fff" stroke-width="12"/><circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${c}" stroke-width="12" stroke-linecap="round" stroke-dasharray="${2 * Math.PI * r * k} 9999" transform="rotate(-90 ${x} ${y})" opacity="${k > 0 ? 1 : 0}"/>`;

/* The probe: (0,0) is the middle of its head; its tip is at y = 292. */
const probe = (x, y, s, { light = BLUE, on = 1, press = 0 } = {}) => g(x, y, s, `<path d="M-9 80H9V236L2 292H-2L-9 236Z" fill="${STEEL}" stroke="${NAVY}" stroke-width="4" stroke-linejoin="round"/><path d="M0 84V232" stroke="#fff" stroke-width="4" opacity=".7"/>
  <rect x="-21" y="58" width="42" height="26" rx="6" fill="${STEEL}" stroke="${NAVY}" stroke-width="4"/><rect x="-38" y="-68" width="76" height="134" rx="38" fill="${NAVY}" stroke="${STEEL}" stroke-width="6"/>
  <circle cy="-28" r="34" fill="${light}" opacity="${.32 * on}"/><circle cy="-28" r="16" fill="#31485e"/><circle cy="-28" r="16" fill="${light}" opacity="${on}"/><circle cy="-28" r="8" fill="#fff" opacity="${.55 * on}"/><circle cy="24" r="${13 - press * 2}" fill="${press ? "#8fa0ad" : STEEL}" stroke="#fff" stroke-width="2"/>`);
/* A sack: the middle of its rim is (0,0), 260 high. Anything in "inside" stands in the feed. */
const sack = (x, y, s, { inside = "", name = "", edge = GREEN } = {}) => g(x, y, s, `<ellipse cy="262" rx="140" ry="13" fill="${NAVY}" opacity=".12"/><ellipse rx="112" ry="26" fill="#d9c9a6" stroke="${edge}" stroke-width="6"/><path d="M-98 4C-70 -46 -28 -60 4 -58C44 -56 76 -38 98 4L90 26H-90Z" fill="#DDA455"/><g fill="#F3CE8E"><circle cx="-52" cy="-20" r="5"/><circle cx="50" cy="-24" r="5"/><circle cx="-22" cy="-38" r="4"/><circle cx="74" cy="-8" r="4"/></g>
  ${inside}<path d="M-46 0C-34 -24 -14 -32 2 -32C22 -32 38 -20 46 0V30H-46Z" fill="#DDA455"/><path d="M-112 14C-128 96 -130 176 -124 236C-122 254 -112 260 -96 260H96C112 260 122 254 124 236C130 176 128 96 112 14Z" fill="${CLOTH}" stroke="${edge}" stroke-width="6"/>
  <path d="M-116 -4C-60 24 60 24 116 -4C122 10 122 24 116 36C60 62 -60 62 -116 36C-122 24 -122 10 -116 -4Z" fill="#fff" stroke="${edge}" stroke-width="6" stroke-linejoin="round"/>
  ${name ? txt(0, 176, 72, name, { a: "middle", w: 800 }) : [-38, 0, 38].map(i => `<g transform="translate(${i} ${i ? 150 : 142}) rotate(${i / 2})" fill="${AMBER}"><path d="M-2 -30H2V60H-2Z"/>${[0, 1, 2].map(k => `<ellipse cx="-9" cy="${k * 20 - 14}" rx="6" ry="11" transform="rotate(-28 -9 ${k * 20 - 14})"/><ellipse cx="9" cy="${k * 20 - 14}" rx="6" ry="11" transform="rotate(28 9 ${k * 20 - 14})"/>`).join("")}<ellipse cy="-34" rx="6" ry="12"/></g>`).join("")}`);
/* A hand whose fingertip is at (x, y), coming from the right. */
const hand = (x, y) => g(x, y, 1, `<path d="M14 -17H112C150 -30 176 -30 210 -24V74C170 84 132 80 112 58L96 17H14A17 17 0 0 1 14 -17Z" fill="${SKIN}"/><path d="M104 20C128 22 140 32 142 46" fill="none" stroke="#8d5835" stroke-width="4" stroke-linecap="round"/><path d="M0 -9H14V9H0Z" fill="#E9C5A6" opacity=".7"/><rect x="200" y="-42" width="150" height="134" rx="14" fill="${GREEN}"/>`);
const phone = (x, y, s, body) => g(x, y, s, `<rect x="-132" y="-236" width="264" height="472" rx="38" fill="${NAVY}"/><rect x="-118" y="-220" width="236" height="440" rx="25" fill="#fff"/><image href="${LOGO}" x="-102" y="-206" width="42" height="42"/>${txt(-52, -176, 25, "FeedGuard", { w: 800, c: GREEN })}<path d="M-118 -152H118" stroke="${MIST}" stroke-width="3"/>${body}`);
const button = (y, s, c = NAVY) => `<rect x="-98" y="${y}" width="196" height="58" rx="14" fill="${c}"/>${txt(0, y + 38, 25, s, { a: "middle", c: "#fff" })}`;
const bt = (x, y, s, c = "#fff") => g(x, y, s, `<path d="m-5 -5 10 10-5 5V-10l5 5L-5 5" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`);
const blink = (t, period = 1.1) => cl(1.35 - Math.abs(((t / period) % 1) - .5) * 4.2);

const CX = 920, FLOOR = 560;
const floor = (sky = MIST, ground = "#CBD8CC") => `<rect x="640" width="640" height="720" fill="${sky}"/><rect x="640" y="${FLOOR}" width="640" height="160" fill="${ground}"/>`;
/* Words on the left: a step number, a big title, smaller lines that come one by one. */
const words = (t, n, title, lines = []) => `${n ? fade(seg(t, .1, .6), `<circle cx="112" cy="${172}" r="36" fill="${AMBER}"/>${txt(112, 187, 42, n, { a: "middle", w: 800 })}`) : ""}${title.map((l, i) => fade(seg(t, .2 + i * .15, .8 + i * .15), txt(76, 290 + i * 72, 64, l, { w: 800, c: GREEN }))).join("")}
  ${lines.map(([at, s, c], i) => fade(seg(t, at, at + .6), txt(76, 290 + title.length * 72 + 10 + i * 52, 36, s, { w: 600, c: c || NAVY }))).join("")}`;

const ALL = [
  [6, "intro", t => `<rect width="1280" height="720" fill="${PAPER}"/><g transform="translate(350 350) scale(${mix(.9, 1, seg(t, 0, 1))})" opacity="${seg(t, 0, .7)}"><image href="${LOGO}" x="-250" y="-250" width="500" height="500"/></g>${fade(seg(t, .5, 1.2), txt(660, 270, 92, `<tspan>Feed</tspan><tspan fill="${NAVY}">Guard</tspan>`, { w: 800, c: GREEN }))}${fade(seg(t, 1.3, 2), txt(662, 360, 42, "Know which feed sack", { w: 700 }) + txt(662, 414, 42, "to use first.", { w: 700 }))}${fade(seg(t, 2.6, 3.3), txt(662, 486, 32, "An early warning for cattle feed", { w: 500 }))}`],
  [6.5, "on", t => { const plug = seg(t, .8, 1.9), full = seg(t, 2, 3.6), on = seg(t, 4, 4.5);
    return floor() + `<path d="M1290 470C1180 480 1130 ${mix(470, 190, plug)} ${mix(1130, 990, plug)} ${mix(470, 282, plug)}" fill="none" stroke="${NAVY}" stroke-width="12"/><rect x="${mix(1092, 952, plug)}" y="${mix(456, 268, plug)}" width="46" height="28" rx="6" fill="${NAVY}"/>` + probe(CX, 268, 1.15, { on }) +
      `<rect x="1040" y="506" width="150" height="74" rx="14" fill="#fff" stroke="${NAVY}" stroke-width="7"/><rect x="1190" y="528" width="14" height="30" rx="4" fill="${NAVY}"/><rect x="1052" y="518" width="${126 * mix(.15, 1, full)}" height="50" rx="6" fill="${S[1]}"/>` + words(t, 1, ["Charge it.", "Switch it on."], [[4, "A blue light comes on.", BLUE]]); }],
  [7, "pair", t => { const press = t > 1.5 && t < 4.3, k = cl((t - 1.5) / 2), x = mix(1120, 952, seg(t, .7, 1.5) - seg(t, 4.3, 5)), on = t < 3.5 ? 1 : blink(t, .7);
    return floor() + probe(CX, 300, 1.25, { on, press }) + (t > 1.3 && t < 5 ? ring(CX, 330, 40, k) : "") + (t > .5 ? hand(x, 330) : "") + fade(seg(t, 1.5, 1.8) - seg(t, 4.3, 4.7), txt(780, 350, 64, Math.min(2, 1 + Math.floor(Math.max(0, t - 1.5))) + " s", { a: "middle", w: 800 }), 0) +
      words(t, 2, ["Hold the button", "2 seconds"], [[3.7, "The light blinks blue.", BLUE], [4.5, "Now it can be added."]]); }],
  [9.5, "add", t => { const two = seg(t, 5, 5.5), ok1 = seg(t, 3.3, 3.7), typed = Math.floor(cl((t - 5.8) / 1.8) * 6), ok2 = seg(t, 8, 8.4), D = "482913";
    const a = `${fade(1 - ok1, `<circle cy="-20" r="62" fill="${BLUE}"/>` + bt(0, -20, 4.2), 0)}${ok1 > 0 ? g(0, -20, ok1, tick(0, 0, 62)) : ""}${txt(0, 90, 27, ok1 > .5 ? "Probe added" : "Looking…", { a: "middle" })}${button(132, "Bluetooth", BLUE)}`;
    const b = `${txt(0, -102, 26, "6-digit code", { a: "middle" })}${[...D].map((d, i) => `<rect x="${i * 35 - 104}" y="-76" width="31" height="50" rx="7" fill="${MIST}"/>${i < typed ? txt(i * 35 - 88.5, -40, 30, d, { a: "middle", w: 800 }) : ""}`).join("")}${ok2 > 0 ? g(0, 50, ok2, tick(0, 0, 46)) : ""}${button(132, "Add probe")}`;
    return floor() + probe(770, 310, .95, { on: blink(t, .7) }) + (two < 1 ? [0, 1, 2].map(i => { const k = (t * .9 + i / 3) % 1; return `<path d="M${826 + k * 70} ${250 - k * 24}a${40 + k * 30} ${40 + k * 30} 0 0 1 0 ${66 + k * 48}" fill="none" stroke="${BLUE}" stroke-width="7" stroke-linecap="round" opacity="${(1 - k) * (1 - ok1) * (1 - two)}"/>`; }).join("") : "") +
      phone(1070, 360, 1.12, `<g opacity="${1 - two}">${a}</g><g opacity="${two}">${b}</g>`) + words(t, 3, ["Add it in", "the app"], [[1.2, "With Bluetooth,", BLUE], [5.2, "or type the 6-digit"], [5.2, "Wi-Fi code."]]); }],
  [8, "air", t => { const k = cl((t - 1.5) / 4.5), s = Math.round(300 * (1 - ease(k))), done = seg(t, 6.1, 6.6), a = t * 8;
    return floor("#D6E8F5", "#B9D2A8") + `<g transform="translate(1160 130) rotate(${a})"><circle r="48" fill="${AMBER}"/>${Array.from({ length: 8 }, (_, i) => `<rect x="-5" y="-82" width="10" height="22" rx="5" fill="${AMBER}" transform="rotate(${i * 45})"/>`).join("")}</g>` +
      [[700, 120, 1], [900, 70, .8]].map(([x, y, z]) => g(x + t * 7, y, z, `<path d="M0 30a22 22 0 0 1 6-43 34 34 0 0 1 64-8 26 26 0 0 1 32 51Z" fill="#fff"/>`)).join("") + `<rect x="1142" y="420" width="26" height="150" fill="#7a5a3a"/><circle cx="1155" cy="370" r="82" fill="${GREEN}"/><circle cx="1105" cy="410" r="50" fill="${GREEN}"/><circle cx="1205" cy="414" r="46" fill="${GREEN}"/>` +
      probe(790, 300, 1, { on: blink(t) }) + `<path d="M690 592H890" stroke="#8aa977" stroke-width="10" stroke-linecap="round"/>` + `<rect x="862" y="208" width="212" height="104" rx="20" fill="#fff"/>` + (done < .5 ? txt(968, 282, 66, `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`, { a: "middle", w: 800 }) : g(968, 260, done, tick(0, 0, 36))) +
      words(t, 4, ["5 minutes", "outdoors"], [[1.3, "Put it in fresh air, away"], [1.3, "from people and animals."], [6.2, "Fresh air is measured.", ST[1]]]); }],
  [8, "sack", t => { const y = mix(-330, -226, seg(t, .8, 2.6)), p = seg(t, 3.3, 4), name = seg(t, 4.6, 5.2), ok = seg(t, 6.2, 6.6);
    return floor() + sack(mix(CX, 800, p), 340, mix(1.12, .95, p), { inside: probe(0, y, .92, { on: 1 }) }) + (p > 0 ? phone(mix(1420, 1108, p), 372, .98, `${txt(0, -106, 28, "Add a sack", { a: "middle", w: 800 })}<rect x="-98" y="-78" width="196" height="56" rx="12" fill="${MIST}"/>${fade(name, txt(-80, -40, 27, "Sack 1"), 0)}<rect x="-98" y="-6" width="196" height="56" rx="12" fill="${MIST}"/>${fade(seg(t, 5.2, 5.7), txt(-80, 32, 27, "Pellets"), 0)}${ok < .5 ? button(132, "Save") : g(0, 150, ok, tick(0, 0, 42))}`) : "") +
      words(t, 5, ["Push it into", "the sack"], [[1.6, "Into the middle of the feed."], [3.8, "Then add the sack"], [3.8, "in the app."]]); }],
  [7, "learn", t => { const k = cl((t - .6) / 5.4), night = Math.sin(k * Math.PI) ** 2, h = Math.round(k * 24), a = k * 2 * Math.PI;
    const sky = `rgb(${[mix(228, 42, night), mix(236, 62, night), mix(229, 92, night)].map(Math.round)})`, sx = (b) => [CX - Math.cos(b) * 210, 330 - Math.sin(b) * 220];
    const [ux, uy] = sx(Math.PI / 2 + a), [mx, my] = sx(a - Math.PI / 2);
    return floor(sky, `rgb(${[mix(203, 60, night), mix(216, 82, night), mix(204, 96, night)].map(Math.round)})`) + `<g opacity="${(1 - night) * cl((470 - uy) / 70)}"><circle cx="${ux}" cy="${uy}" r="36" fill="${AMBER}"/></g><g opacity="${night * cl((470 - my) / 70)}"><circle cx="${mx}" cy="${my}" r="32" fill="#F3EFD8"/></g>` +
      sack(CX, 330, 1.02, { inside: probe(0, -226, .92, { on: blink(t) }), name: h + " h" }) + words(t, 6, ["It learns for", "24 hours"], [[1.2, "The light blinks blue.", BLUE], [2.2, "You do nothing."]]); }],
  [10.5, "states", t => `<rect width="1280" height="720" fill="${MIST}"/>${fade(seg(t, .1, .7), txt(640, 142, 60, "What the colours mean", { a: "middle", w: 800, c: GREEN }))}` +
      [[1, "Fine", ["Keep feeding."], .8], [2, "Use first", ["Feed it in", "2–3 days."], 3.2], [3, "Do not feed", ["Keep it away", "from animals."], 5.8]].map(([s, w, l, at], i) => fade(seg(t, at, at + .6), `<g transform="translate(${240 + i * 400} 0)"><rect x="-180" y="196" width="360" height="412" rx="26" fill="#fff"/><path d="M-180 222a26 26 0 0 1 26-26H154a26 26 0 0 1 26 26v8H-180Z" fill="${S[s]}"/>${st(s, 0, 330, 136)}${txt(0, 468, 50, w, { a: "middle", w: 800, c: ST[s] })}${l.map((x, j) => txt(0, 522 + j * 42, 32, x, { a: "middle", w: 600 })).join("")}</g>`, 40)).join("")],
  [7.5, "move", t => { const k = seg(t, .6, 2.4), lift = Math.sin(k * Math.PI), x = mix(790, 1080, k), on = t > 6.6 ? blink(t) : 1, hold = cl((t - 3.2) / 3), press = t > 3.2 && t < 6.4, in2 = k > .5;
    const Y = -210 - lift * 250, pr = (ox, white) => probe(0 + ox, Y, .92, { on, press, light: white ? "#fff" : BLUE }), white = t > 6.2 && t < 6.6;
    return floor() + sack(790, 400, .8, { inside: in2 ? "" : pr((x - 790) / .8), edge: "#8b9a8f" }) + sack(1080, 400, .8, { inside: in2 ? pr((x - 1080) / .8, white) : "", edge: GREEN }) +
      (t > 2.9 && t < 6.7 ? `${ring(1080, 400 + (-210 + 24 * .92) * .8, 30, hold)}${hand(mix(1230, 1098, seg(t, 2.6, 3.2) - seg(t, 6.4, 6.7)), 400 + (-210 + 24 * .92) * .8)}${txt(950, 262, 60, Math.min(6, 1 + Math.floor(hold * 6)) + " s", { a: "middle", w: 800 })}` : "") + words(t, 7, ["New sack?", "Hold 6 seconds"], [[1, "Move the probe first."], [6.5, "It learns the new sack.", BLUE]]); }],
  [4.5, "end", t => `<rect width="1280" height="720" fill="${GREEN}"/><rect x="100" y="180" width="330" height="330" rx="44" fill="#fff"/><image href="${LOGO}" x="115" y="195" width="300" height="300"/>${fade(seg(t, .2, .8), txt(490, 268, 54, "An early warning,", { w: 800, c: "#fff" }) + txt(490, 334, 54, "not an aflatoxin test.", { w: 800, c: "#fff" }))}${fade(seg(t, .8, 1.4), txt(490, 404, 30, "A student prototype, not yet proven in a real sack.", { w: 500, c: "#fff" }) + txt(490, 484, 34, "feedguard-khetlabs.netlify.app", { w: 700, c: "#FFD58A" }))}`]
];
const STARTS = ALL.reduce((a, s) => [...a, a.at(-1) + s[0]], [0]), TOTAL = STARTS.at(-1), X = .45;
/* The picture at time t. Scenes dissolve into each other for X seconds. */
function frame(t) {
  const i = Math.min(ALL.length - 1, STARTS.findIndex((s, j) => t < STARTS[j + 1])), l = t - STARTS[i], steps = i > 0 && i < ALL.length - 1;
  const layer = (j, u) => `<rect width="1280" height="720" fill="${PAPER}"/>${ALL[j][2](u)}`;
  document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720" font-family="Inter">${i && l < X ? layer(i - 1, ALL[i - 1][0]) : ""}<g opacity="${i ? seg(l, 0, X) : 1}">${layer(i, l)}</g>
    ${steps ? `<g>${ALL.slice(1, -1).map((_, j) => `<rect x="${76 + j * 61}" y="648" width="52" height="8" rx="4" fill="${NAVY}" opacity=".18"/><rect x="${76 + j * 61}" y="648" width="${52 * cl(j < i - 1 ? 1 : j === i - 1 ? l / ALL[i][0] : 0)}" height="8" rx="4" fill="${GREEN}"/>`).join("")}</g>` : ""}</svg>`;
}
"""
HTML = f"<!doctype html><meta charset=utf-8><style>*{{margin:0}}body{{width:1280px;height:720px;overflow:hidden}}</style><body></body><script>{icons}\n{SCENES.replace('@LOGO@', base64.b64encode(logo.getvalue()).decode())}</script>"

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    page = b.new_page(viewport={"width": 1280, "height": 720}); page.on("pageerror", lambda e: sys.exit(f"drawing error: {e}")); page.set_content(HTML)
    starts, names = page.evaluate("[STARTS, ALL.map(s => s[1])]")
    def shot(t, **kw): page.evaluate("async t => { frame(t); await Promise.all([...document.querySelectorAll('image')].map(i => i.decode?.())); }", t); return page.screenshot(**kw)
    shot(0); page.wait_for_timeout(300)
    if "--check" in sys.argv:
        sheet = Image.new("RGB", (3 * 640, len(names) * 360))
        for i, n in enumerate(names):
            for j, k in enumerate((.35, .65, .97)): sheet.paste(Image.open(io.BytesIO(shot(starts[i] + (starts[i + 1] - starts[i]) * k))).convert("RGB").resize((640, 360), Image.LANCZOS), (j * 640, i * 360))
        sheet.save("/tmp/fg-video.png"); print("/tmp/fg-video.png", names)
    else:
        out = ROOT / "site/media"; out.mkdir(parents=True, exist_ok=True); mp4 = out / "feedguard-setup.mp4"
        ff = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", str(FPS), "-c:v", "mjpeg", "-i", "-", "-vf", "scale=in_range=pc:out_range=tv,format=yuv420p", "-c:v", "libx264", "-preset", "slow", "-crf", "21", "-color_range", "tv", "-an", "-movflags", "+faststart", str(mp4)], stdin=subprocess.PIPE)
        for i in range(round(starts[-1] * FPS)): ff.stdin.write(shot(i / FPS, type="jpeg", quality=95))
        ff.stdin.close()
        if ff.wait(): sys.exit("ffmpeg failed")
        Image.open(io.BytesIO(shot(4.5))).convert("RGB").save(out / "feedguard-setup.jpg", quality=86, optimize=True)
        print(f"{mp4} {mp4.stat().st_size / 1e6:.2f} MB, {starts[-1]:.1f} s")
    b.close()
