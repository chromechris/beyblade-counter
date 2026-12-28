"""How sure may the app sound?  python tools/photo/calibrate.py NAME

Runs the app's own steps (real.identify) on made-up photos of held-out pictures, of known pictures and of no Beyblade at all.
"""
import sys, torch, synth
from real import identify, load
from synth import Synth, DATA

name = sys.argv[1]; m, blades = load(name); d = torch.load(DATA / f"{name}.pt"); s = Synth(); torch.manual_seed(5); synth.SIZE = 640
as_photo = lambda x: (x.permute(1, 2, 0).cpu().numpy() * 255).astype("uint8")
rows = {}
for kind, picks, reps in (("held-out", d["held"], 8), ("trained", d["train"], 1)):
    out = []
    for _ in range(reps):
        for q in torch.tensor(picks, device="cuda").split(8):
            img, b, *_ = s.batch(len(q), close=.4, hard=.7, pick=q)
            for x, y in zip(img, b.tolist()):
                p, found, _ = identify(m, as_photo(x)); t = p.topk(5); out.append((t.values[0].item(), t.values[1].item(), found, t.indices[0].item() == y, y in t.indices[:3].tolist(), y in t.indices.tolist()))
    r = rows[kind] = torch.tensor(out, dtype=torch.float); n = len(r)
    print(f"{kind}: {n} photos, first {r[:, 3].mean():.3f}, top 3 {r[:, 4].mean():.3f}, top 5 {r[:, 5].mean():.3f}")
none = torch.tensor([identify(m, as_photo(x))[1] for _ in range(25) for x in s.batch(8, close=0, hard=.7, empty=2.)[0]])
for f in (.3, .4, .5, .6, .7, .8): print(f"found >= {f}: kept {[round((r[:, 2] >= f).float().mean().item(), 3) for r in rows.values()]}, false alarms without a Beyblade {(none >= f).float().mean():.3f}")
for p in (.25, .3, .35, .4, .45, .5, .6):
    for ratio in (1., 2., 3.):
        line = []
        for r in rows.values():
            sure = (r[:, 0] >= p) & (r[:, 0] >= ratio * r[:, 1]); line.append(f"sure {sure.float().mean():.2f}, then right {r[sure, 3].mean():.3f}")
        print(f"p >= {p}, {ratio}x second:", " | ".join(line))
