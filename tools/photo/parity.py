"""Does the app's version give the same answers as the training version?  python tools/photo/parity.py NAME (exported one)"""
import json, subprocess, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageOps
from real import DIR, DATA, identify, load, square

m, blades = load(sys.argv[1]); d = DATA / "parity"; d.mkdir(exist_ok=True); lst, py = [], []
for f in sorted([*DIR.glob("*.jpg"), *DIR.glob("*.png")])[:12]:
    im = ImageOps.exif_transpose(Image.open(f)).convert("RGB"); im.thumbnail((1280, 1280), Image.LANCZOS)
    p = d / (f.stem + ".raw"); p.write_bytes(im.convert("RGBA").tobytes()); lst.append(dict(file=str(p), width=im.width, height=im.height)); py.append(identify(m, square(f)))
(d / "list.json").write_text(json.dumps(lst))
for flag in ([], ["--plain"]):
    js = json.loads(subprocess.check_output(["node", str(Path(__file__).with_name("check_js.mjs")), *flag, str(d / "list.json")]))
    for (out, p, c), j in zip(py, js):
        top = [blades.index(t["blade"]) for t in j["top"][:3]]
        print(j["ms"], "ms", "found %.3f/%.3f" % (p, j["found"]), "circle", np.round(c, 3), np.round(list(j["circle"].values()), 3), "| py", [f"{blades[i][8:]} {out[i]:.3f}" for i in out.topk(3).indices], "| js", [f"{t['blade'][8:]} {t['p']:.3f}" for t in j["top"][:3]])
