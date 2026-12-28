"""Copy the 512x512 app icon to store/ for the Play listing.

    python tools/make_store_assets.py      ->  store/icon-512.png

The feature graphic and the phone screenshots come from: node tools/make_screenshots.mjs play
"""
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

if __name__ == "__main__":
    shutil.copy2(ROOT / "web" / "icons" / "icon-512.png", ROOT / "store" / "icon-512.png")
    print("written", ROOT / "store" / "icon-512.png")
