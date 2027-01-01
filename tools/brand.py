"""Makes every logo and icon size from brand/feedguard-logo.png (the full logo). Needs Pillow.
The symbol is cut out of the picture; the paper-coloured background becomes transparent or white."""
import base64, io, os
from PIL import Image, ImageChops, ImageDraw, ImageFilter
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."); A = R + "/site/assets/"
src = Image.open(R + "/brand/feedguard-logo.png").convert("RGB"); k = src.width / 1932
def cut(x0, y0, x1, y1):
    """Crop, and make the outside background transparent (the white inside the symbol stays)."""
    im = src.crop([round(v * k) for v in (x0, y0, x1, y1)]); bg = im.getpixel((2, 2)); w, h = im.size
    near = ImageChops.difference(im, Image.new("RGB", im.size, bg)).convert("L").point(lambda v: 0 if v < 14 else 255)
    for p in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]: ImageDraw.floodfill(near, p, 128)
    a = near.point(lambda v: 0 if v == 128 else 255).filter(ImageFilter.GaussianBlur(.8)); out = im.convert("RGBA"); out.putalpha(a); return out.crop(out.getbbox())
def on(im, size, part, bg=None):
    c = Image.new("RGBA", (size, size), bg or (0, 0, 0, 0)); s = size * part / max(im.size); m = im.resize((round(im.width * s), round(im.height * s)), 3)
    c.alpha_composite(m, ((size - m.width) // 2, (size - m.height) // 2)); return c
WHITE = (255, 255, 255, 255); mark, word = cut(585, 365, 1348, 1242), cut(325, 1295, 1610, 1485)
on(mark, 1024, .98).save(A + "logo-1024.png"); on(mark, 1024, .86, WHITE).convert("RGB").save(A + "icon-square-1024.png"); on(mark, 1024, .58).save(A + "icon-foreground-1024.png")
b = io.BytesIO(); on(mark, 320, 1).save(b, "PNG", optimize=True)
open(A + "logo.svg", "w").write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-16 -16 352 352"><rect x="-16" y="-16" width="352" height="352" rx="64" fill="#fff"/><image width="320" height="320" href="data:image/png;base64,{base64.b64encode(b.getvalue()).decode()}"/></svg>')
on(mark, 64, 1).save(R + "/site/favicon.png"); on(mark, 180, .88, WHITE).convert("RGB").save(A + "app-icon-180.png")
for n in (192, 512): on(mark, n, .9, WHITE).save(A + f"app-icon-{n}.png"); on(mark, n, .74, WHITE).save(A + f"app-icon-maskable-{n}.png")
full = Image.new("RGBA", (1400, 400)); m = mark.resize((round(mark.width * 380 / mark.height), 380), 3); full.alpha_composite(m, (0, 10)); w = word.resize((1000, round(word.height * 1000 / word.width)), 3)
full.alpha_composite(w, (m.width + 36, (400 - w.height) // 2)); full = full.crop(full.getbbox()); full.resize((round(full.width * 200 / full.height), 200), 3).save(A + "logo-wide.png")
e = Image.new("RGB", (400, 108), "white"); s = full.resize((round(full.width * 100 / full.height), 100), 3); s.thumbnail((396, 100)); e.paste(s, (0, (108 - s.height) // 2), s); e.save(A + "email-logo.png")
