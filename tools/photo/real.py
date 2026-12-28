"""Test a trained matcher on real phone photos.  python tools/photo/real.py NAME [NAME ...]

Photos live in my-test-photos/ (git-ignored). The blade is read from labels.json ({"file.jpg": "GolemRock"}) or from
the file name ("GolemRock 2.jpg"). They are only ever a test, never training material.
"""
import json, math, re, sys
import numpy as np, torch, torch.nn.functional as F
from PIL import Image, ImageOps
from synth import DATA
from train import Matcher, crop, decode

DIR = DATA.parents[1] / "my-test-photos"


def load(name, dev="cuda"):
    d = torch.load(DATA / f"{name}.pt"); m = Matcher(d["model"], len(d["blades"]), False).to(dev).eval(); m.load_state_dict(d["state"]); return m, d["blades"]


def square(path, side=1280):
    """Whole photo, padded to a square with its edge pixels, exactly like the app does it."""
    im = ImageOps.exif_transpose(Image.open(path)).convert("RGB"); im.thumbnail((side, side), Image.LANCZOS)
    a = np.asarray(im); h, w = a.shape[:2]; s = max(h, w); t, l = (s - h) // 2, (s - w) // 2
    return np.pad(a, ((t, s - h - t), (l, s - w - l), (0, 0)), mode="edge")


def cut(x, cx, cy, r, angle=0.):
    """Same sampling as cut() in web/matcher/matcher.js. x is the square photo."""
    step = r * x.shape[-1] / 224; level = min(3, max(0, math.floor(math.log2(step)))); n = min(4, max(1, math.ceil(step / 2 ** level)))
    if level: x = F.avg_pool2d(x, 2 ** level)
    return F.avg_pool2d(crop(x, *[torch.tensor([v], device=x.device) for v in (cx, cy, r)], pad=1., angle=torch.tensor([angle], device=x.device), size=224 * n), n)


@torch.no_grad()
def identify(m, a, turns=4):
    """Same steps as identify() in web/matcher/matcher.js."""
    x = torch.from_numpy(a.copy()).permute(2, 0, 1)[None].float().cuda() / 255
    find = lambda cx, cy, r: (lambda p, dx, dy, dr: (p.item(), cx + r * dx.item(), cy + r * dy.item(), r * dr.item()))(*decode(m(cut(x, cx, cy, r))[1]))
    p, *c = find(0., 0., 1.); q, *d = find(c[0], c[1], c[2] * 1.6)
    if q > .3: c = d
    out = sum(m(cut(x, c[0], c[1], c[2] * 1.12, t * 2 * math.pi / turns))[0].softmax(1) for t in range(turns)) / turns
    return out[0], max(p, q), tuple(c)


def photos(blades):
    lab = json.load(open(DIR / "labels.json")) if (DIR / "labels.json").exists() else {}
    key = {re.sub(r"[^a-z]", "", b.split(" - ")[1].lower()): b for b in blades}
    for f in sorted(DIR.iterdir()):
        if f.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp"):
            n = re.sub(r"[^a-z]", "", lab.get(f.name, f.stem).lower()); yield f, key.get(n)


if __name__ == "__main__":
    for name in sys.argv[1:]:
        m, blades = load(name); ranks = []
        for f, b in photos(blades):
            out, p, c = identify(m, square(f)); top = out.topk(5); k = int((out > out[blades.index(b)]).sum()) + 1 if b else None
            if b: ranks.append(k)
            print(f"{f.name[:34]:35}{(b or '?').split(' - ')[-1]:16} rank {k}  found {p:.2f} at ({c[0]:.2f},{c[1]:.2f}) r {c[2]:.2f} ", ", ".join(f"{blades[i].split(' - ')[1]} {v:.2f}" for v, i in zip(*top)))
        n = max(1, len(ranks)); print(name, len(ranks), "photos: first", sum(r == 1 for r in ranks) / n, "in top 3", sum(r <= 3 for r in ranks) / n, "in top 5", sum(r <= 5 for r in ranks) / n)
