"""Draw the Spintelligence app icon and write it everywhere it is needed.

    python tools/make_icons.py

The icon is a manila folder with a "Top Secret" sheet clipped to it, showing a spinning top. The top is
our own drawing on purpose: an app icon is branding, so it must not show Takara Tomy / Hasbro artwork.
It is written as SVG below and rendered by headless Chrome or Edge, then resized with Pillow.

Writes
  web/icons/                   icon-192/512/1024.png, apple-touch-icon.png, favicon.png, app.ico (Windows exe)
  store/icon-512.png           Play listing
  mobile/assets/               icon.png + splash.png, the sources for tools/make_ios_assets.py
  mobile/android/.../res/      launcher icons (adaptive layers, themed icon, legacy sizes) and splash screens
"""
from __future__ import annotations

import math
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web" / "icons"
ASSETS = ROOT / "mobile" / "assets"
RES = ROOT / "mobile" / "android" / "app" / "src" / "main" / "res"
BROWSERS = [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
]
# same colours as web/style.css
DESK, MANILA, MANILA_2, SHEET, INK, SECRET, STEEL = "#262b29", "#d8bd86", "#bfa269", "#ffffff", "#1a1e22", "#f26a1b", "#6b7378"

# Android adaptive icon layers are 108 dp, of which the middle 72 dp show. The visible square is 1024 units
# here, so a layer is 1536 units and starts at -256.
VISIBLE, LAYER, BLEED = 1024, 1536, 256
DENSITIES = {"ldpi": 0.75, "mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}


# ------------------------------------------------------------------ drawing
def polar(points) -> str:
    return "M" + "L".join(f"{r * math.cos(math.radians(a - 90)):.2f} {r * math.sin(math.radians(a - 90)):.2f}" for a, r in points) + "Z"


def circle(r: float) -> str:
    return f"M{r} 0A{r} {r} 0 1 0 {-r} 0A{r} {r} 0 1 0 {r} 0Z"


def spinning_top() -> str:
    """Three-bladed top seen from above, radius 100 around the origin."""
    blade = lambda t: 75 + 25 * (t / 106) ** 1.5
    rim = [(a / 2, blade(a / 2 % 120) if a / 2 % 120 < 106 else 100 - 25 * ((a / 2 % 120 - 106) / 14)) for a in range(720)]
    windows = ""
    for k in range(3):
        angles = [k * 120 + 30 + i * 1.6 for i in range(41)]
        windows += polar([(a, blade(a % 120) - 11) for a in angles] + [(a, 61) for a in reversed(angles)])
    return (f'<path fill-rule="evenodd" d="{polar(rim)}{windows}{circle(50)}"/>'
            f'<path fill-rule="evenodd" d="{circle(41)}{circle(17)}"/>')


TOP = spinning_top()
FOLDER = (f'<rect x="-256" y="-256" width="1536" height="1536" fill="{DESK}"/>'
          f'<path d="M-256 110H400a40 40 0 0 1 36 22l40 78H1280V1280H-256Z" fill="{MANILA_2}"/>'
          f'<rect x="-256" y="232" width="1536" height="1048" fill="{MANILA}"/>')
CLIPPED_SHEET = (
    '<defs><filter id="shadow" x="-30%" y="-30%" width="160%" height="160%">'
    '<feDropShadow dx="0" dy="14" stdDeviation="16" flood-color="#3a2a0c" flood-opacity=".38"/></filter></defs>'
    f'<g transform="rotate(-5 512 560)" filter="url(#shadow)"><rect x="182" y="200" width="660" height="660" fill="{SHEET}"/>'
    f'<rect x="182" y="200" width="660" height="96" fill="{SECRET}"/>'
    f'<g transform="translate(512 578) scale(2.5) rotate(10)" fill="{INK}">{TOP}</g></g>'
    f'<path transform="rotate(-5 512 560) translate(330 262) scale(1.25)" d="M0 0V-118a30 30 0 0 1 60 0V28a46 46 0 0 1-92 0V-92" '
    f'fill="none" stroke="{STEEL}" stroke-width="13" stroke-linecap="round"/>')
THEMED = f'<g transform="translate(512 512) scale(3.6) rotate(10)" fill="#000">{TOP}</g>'
# favicon and the 16-32 px Windows sizes: only the sheet, the folder would be mush
TINY = (f'<rect width="1024" height="1024" fill="{SHEET}"/><rect width="1024" height="190" fill="{SECRET}"/>'
        f'<g transform="translate(512 606) scale(3.9) rotate(10)" fill="{INK}">{TOP}</g>')


def render(body: str, tmp: Path, whole_layer: bool = True) -> Image.Image:
    """SVG -> RGBA image (1536 px for a layer, 1024 px for the visible square), transparent where nothing is drawn."""
    exe = next((b for b in BROWSERS if Path(b).exists()), None)
    if not exe:
        sys.exit("Chrome or Edge is needed to render the icon")
    size, start = (LAYER, -BLEED) if whole_layer else (VISIBLE, 0)
    page, shot = tmp / "icon.html", tmp / "icon.png"
    shot.unlink(missing_ok=True)
    page.write_text(f'<!doctype html><style>*{{margin:0}}svg{{display:block}}</style><svg xmlns="http://www.w3.org/2000/svg" '
                    f'width="{size}" height="{size}" viewBox="{start} {start} {size} {size}">{body}</svg>', encoding="utf-8")
    subprocess.run([exe, "--headless=new", "--hide-scrollbars", "--force-device-scale-factor=1", "--default-background-color=00000000",
                    f"--user-data-dir={tmp / 'profile'}", f"--window-size={size},{size}", f"--screenshot={shot}", page.as_uri()],
                   check=True, capture_output=True)
    img = Image.open(shot).convert("RGBA")
    if img.size != (size, size):
        sys.exit(f"the browser rendered {img.size}, expected {size}")
    return img


# ------------------------------------------------------------------ output
def scaled(img: Image.Image, size: int) -> Image.Image:
    return img.resize((size, size), Image.LANCZOS)


def masked(img: Image.Image, size: int, radius: float) -> Image.Image:
    """Rounded square (radius .22) or circle (.5), antialiased."""
    big = Image.new("L", (size * 4, size * 4), 0)
    ImageDraw.Draw(big).rounded_rectangle([0, 0, size * 4 - 1, size * 4 - 1], radius=int(size * 4 * radius), fill=255)
    out = scaled(img, size)
    out.putalpha(big.resize((size, size), Image.LANCZOS))
    return out


def splash(front: Image.Image, w: int, h: int) -> Image.Image:
    """The clipped sheet on the desk colour. `front` is a whole layer; its visible part is two thirds."""
    img = Image.new("RGBA", (w, h), DESK)
    side = int(min(w, h) * 0.95)
    img.alpha_composite(scaled(front, side), ((w - side) // 2, (h - side) // 2))
    return img.convert("RGB")


def main() -> None:
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as t:
        tmp = Path(t)
        back, front, themed = render(FOLDER, tmp), render(CLIPPED_SHEET, tmp), render(THEMED, tmp)
        tiny = render(TINY, tmp, whole_layer=False)
    icon = Image.alpha_composite(back, front).crop((BLEED, BLEED, BLEED + VISIBLE, BLEED + VISIBLE))
    flat = icon.convert("RGB")

    for d in (OUT, ASSETS):
        d.mkdir(parents=True, exist_ok=True)
    flat.save(OUT / "icon-1024.png")
    for name, size in (("icon-512.png", 512), ("icon-192.png", 192), ("apple-touch-icon.png", 180)):
        scaled(flat, size).save(OUT / name)
    scaled(flat, 512).save(ROOT / "store" / "icon-512.png")
    masked(tiny, 64, 0.18).save(OUT / "favicon.png")
    ico = {s: masked(tiny if s <= 32 else icon, s, 0.18) for s in (16, 32, 48, 64, 128, 256)}
    ico[256].save(OUT / "app.ico", sizes=[(s, s) for s in ico], append_images=[ico[s] for s in ico if s != 256])

    flat.save(ASSETS / "icon.png")
    splash(front, 2732, 2732).save(ASSETS / "splash.png")

    for name, k in DENSITIES.items():
        folder = RES / f"mipmap-{name}"
        for layer, img in (("background", back.convert("RGB")), ("foreground", front), ("monochrome", themed)):
            scaled(img, round(108 * k)).save(folder / f"ic_launcher_{layer}.png")
        masked(icon, round(48 * k), 0.18).save(folder / "ic_launcher.png")
        masked(icon, round(48 * k), 0.5).save(folder / "ic_launcher_round.png")
    xml = ('<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
           + "".join(f'    <{layer} android:drawable="@mipmap/ic_launcher_{layer}" />\n' for layer in ("background", "foreground", "monochrome"))
           + "</adaptive-icon>\n")
    for name in ("ic_launcher.xml", "ic_launcher_round.xml"):
        (RES / "mipmap-anydpi-v26" / name).write_text(xml, encoding="utf-8", newline="\n")
    for path in RES.glob("drawable*/splash.png"):   # keeps the size each screen class already has
        with Image.open(path) as old:
            w, h = old.size
        splash(front, w, h).save(path)
    print("icons written to web/icons, store, mobile/assets and the Android project")


if __name__ == "__main__":
    main()
