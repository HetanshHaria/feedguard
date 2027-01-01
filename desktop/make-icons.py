"""Makes build/icon.png, icon.ico and icon.icns from site/assets/logo-1024.png. Run again after changing the logo.
Needs Pillow: pip install pillow"""
from pathlib import Path
from PIL import Image, ImageDraw
here = Path(__file__).resolve().parent
art = Image.open(here.parent / "site/assets/logo-1024.png").convert("RGBA").resize((900, 900), Image.LANCZOS)
logo = Image.new("RGBA", (1024, 1024))      # a white plate, so the logo is clear on dark taskbars too
ImageDraw.Draw(logo).rounded_rectangle((0, 0, 1023, 1023), 200, fill="white"); logo.alpha_composite(art, (62, 62))
out = here / "build"; out.mkdir(exist_ok=True)
logo.resize((512, 512), Image.LANCZOS).save(out / "icon.png")
logo.save(out / "icon.ico", sizes=[(s, s) for s in (16, 24, 32, 48, 64, 128, 256)])
mac = Image.new("RGBA", (1024, 1024)); mac.alpha_composite(logo.resize((832, 832), Image.LANCZOS), (96, 96))   # Mac icons keep a margin
mac.save(out / "icon.icns")
print("icons made:", ", ".join(f"{p.name} {p.stat().st_size // 1024} KB" for p in sorted(out.glob("icon.*"))))
