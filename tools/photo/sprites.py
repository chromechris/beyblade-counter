"""Cut the studio pictures out of their white background -> tools/photo_data/sprites.pt

Every sprite is RGBA 320 px with the blade's circle filling the frame. `holes` marks white areas inside the
blade (openings where the ratchet or the table shows through on a real one).
"""
import collections, json, re
from pathlib import Path
import cv2, numpy as np, torch

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "tools" / "photo_data"
S = 320
# photographed at an angle, or not a plain picture of the blade: never trained on, used as an extra test
ANGLED = {"HellsScythe_3-80F", "WyvernHover_2-80GN_Metal_Coat_Violet", "ImpactDrake_7-80GP", "PhoenixFeather_3-60F",
          "Feather_Phoenix_4-60LF__Xone_", "PhoenixWing_9-80DB", "SamuraiSaber_2-70L__Metal_Coat_Orange___Angled_View_",
          "DranSword_3-60F__Sushiro_Ver._"}


def read(path):
    im = cv2.imdecode(np.fromfile(path, np.uint8), cv2.IMREAD_UNCHANGED)
    if im.ndim == 2: im = cv2.cvtColor(im, cv2.COLOR_GRAY2BGR)
    if im.dtype != np.uint8: im = (im / 257).astype(np.uint8)
    if im.shape[2] == 4:
        a = im[..., 3:].astype(np.float32) / 255
        im = (im[..., :3] * a + 255 * (1 - a)).astype(np.uint8)
    k = 640 / max(im.shape[:2])
    return cv2.resize(im, None, fx=k, fy=k, interpolation=cv2.INTER_AREA if k < 1 else cv2.INTER_CUBIC)


def cut(im):
    """-> square RGBA + hole mask, or None."""
    im = cv2.copyMakeBorder(im, 6, 6, 6, 6, cv2.BORDER_REPLICATE)
    h, w = im.shape[:2]
    corners = np.concatenate([im[:12, :12], im[:12, -12:], im[-12:, :12], im[-12:, -12:]]).reshape(-1, 3)
    bg = np.median(corners, 0)
    near = (np.abs(im.astype(int) - bg).max(2) <= (9 if bg.min() > 252 else 24)).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(near, connectivity=4)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    outside = np.isin(lab, list(border)) & (near > 0)
    solid = (~outside).astype(np.uint8)
    n2, l2, s2, _ = cv2.connectedComponentsWithStats(solid, connectivity=8)
    solid = (l2 == 1 + np.argmax(s2[1:, 4])).astype(np.uint8)
    holes = np.zeros((h, w), np.uint8)
    for i in range(1, n):
        if i not in border and st[i, 4] > 0.0012 * h * w: holes[lab == i] = 1
    (cx, cy), r = cv2.minEnclosingCircle(np.argwhere(solid)[:, ::-1].astype(np.float32))
    M = np.array([[S / 2 / r, 0, S / 2 - cx * S / 2 / r], [0, S / 2 / r, S / 2 - cy * S / 2 / r]])
    warp = lambda x, b: cv2.warpAffine(x, M, (S, S), flags=cv2.INTER_AREA, borderValue=b)
    alpha = cv2.GaussianBlur(cv2.erode(solid, np.ones((2, 2))).astype(np.float32), (3, 3), 0)
    return np.dstack([warp(im, (255, 255, 255))[..., ::-1], np.clip(warp(alpha, 0) * 255, 0, 255)]).astype(np.uint8), warp(holes.astype(np.float32), 0)


def main():
    items = json.load(open(DATA / "items.json"))
    blades = sorted(b for b in items if items[b])
    rgba, holes, blade, name, angled = [], [], [], [], []
    for b in blades:
        for p in items[b]:
            s, o = cut(read(ROOT / p))
            rgba.append(s); holes.append((o * 255).astype(np.uint8)); blade.append(blades.index(b)); name.append(p); angled.append(Path(p).stem in ANGLED)
    chips = [cut(read(p))[0] for p in sorted((ROOT / "web/img/parts").glob("LockChip*"))]
    junk = [cut(read(p))[0] for p in sorted((ROOT / "web/img/parts").iterdir()) if re.match("Ratchet|Bit|Assist", p.name)]
    T = lambda l: torch.from_numpy(np.stack(l))
    # a main blade photographed alone has an empty middle
    alone = [float(np.mean(h[130:190, 130:190])) > 200 for h in holes]
    torch.save(dict(rgba=T(rgba), holes=T(holes), blade=torch.tensor(blade), name=name, angled=torch.tensor(angled), alone=torch.tensor(alone),
                    blades=blades, chips=T(chips), junk=T(junk)), DATA / "sprites.pt")
    print(len(rgba), "sprites", len(blades), "blades", sum(angled), "angled", sum(alone), "without chip", len(chips), "chips", len(junk), "other parts")
    for k, sel in enumerate(np.array_split(np.arange(len(rgba)), 2)):   # check sheet: magenta = cut away, cyan = hole
        W = 20; sheet = np.zeros((((len(sel) - 1) // W + 1) * 90, W * 90, 3), np.uint8)
        for j, i in enumerate(sel):
            a = rgba[i][..., 3:] / 255; t = rgba[i][..., :3] * a + np.array([255, 0, 255]) * (1 - a); t = np.where(holes[i][..., None] > 128, [0, 255, 255], t)
            sheet[j // W * 90:j // W * 90 + 90, j % W * 90:j % W * 90 + 90] = cv2.resize(t.astype(np.uint8), (90, 90), interpolation=cv2.INTER_AREA)
        cv2.imwrite(str(DATA / f"cut{k}.png"), sheet[..., ::-1])


main()
