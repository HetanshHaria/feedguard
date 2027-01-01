#!/usr/bin/env python3
"""Makes every icon and splash image of both phone apps from the logo files in site/assets.
Logo changed? Run `python3 mobile/make-icons.py` again (needs Pillow), then build new APKs.
  icon-square-1024.png      full square on white     -> icon.png
  icon-foreground-1024.png  the drawing, transparent -> Android adaptive icon (on BG below)
  logo-1024.png             the drawing, transparent -> splash
The notification icon is drawn here: Android shows only its shape, in one colour, at the size of a few
millimetres, so it is a plain shield with an upright probe instead of the full logo."""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SRC, N = ROOT / "site/assets", 1024
BG = {"mobile": "#FFFFFF", "dairy": "#BFDCCB"}       # give the dairy app its own background here, if wanted

def load(name): return Image.open(SRC / name).convert("RGBA")
def centred(img, share):
    """img cut to its drawing and centred on a clear square, its longer side `share` of it."""
    img = img.crop(img.getbbox()); k = share * N / max(img.size)
    img = img.resize((round(img.width * k), round(img.height * k)), Image.LANCZOS)
    out = Image.new("RGBA", (N, N)); out.alpha_composite(img, ((N - img.width) // 2, (N - img.height) // 2)); return out

def notification():
    img = Image.new("L", (960, 960)); d = ImageDraw.Draw(img)
    curve = lambda a, b, c, e: [tuple((1-t)**3*p + 3*(1-t)**2*t*q + 3*(1-t)*t*t*r + t**3*s for p, q, r, s in zip(a, b, c, e)) for t in (i / 60 for i in range(61))]
    right = curve((480, 50), (590, 130), (720, 170), (850, 175)) + curve((850, 175), (865, 530), (740, 780), (480, 915))
    shield = right + [(960 - x, y) for x, y in reversed(right)]
    d.polygon(shield, fill=255)
    d.polygon([(480 + (x - 480) * .79, 475 + (y - 475) * .79) for x, y in shield], fill=0)
    d.rounded_rectangle((405, 215, 555, 455), 75, fill=255)                             # head
    d.rectangle((447, 440, 513, 640), fill=255); d.polygon([(447, 639), (513, 639), (480, 745)], fill=255)   # spike
    out = Image.new("RGBA", (96, 96), "white"); out.putalpha(img.resize((96, 96), Image.LANCZOS)); return out

square, fore, logo = load("icon-square-1024.png"), load("icon-foreground-1024.png"), load("logo-1024.png")
for app, bg in BG.items():
    out = ROOT / app / "assets"; out.mkdir(parents=True, exist_ok=True)
    icon = square
    if bg != "#FFFFFF": icon = Image.new("RGBA", (N, N), bg); icon.alpha_composite(centred(logo, .84))
    icon.convert("RGB").save(out / "icon.png", optimize=True)
    centred(fore, .58).save(out / "adaptive-icon.png", optimize=True)            # inside the circle every phone shows
    Image.new("RGB", (N, N), bg).save(out / "adaptive-icon-bg.png", optimize=True)
    centred(logo, .42).save(out / "splash.png", optimize=True)
notification().save(ROOT / "mobile/assets/notification-icon.png", optimize=True)
print("Icons written to mobile/assets and dairy/assets")
