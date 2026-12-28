"""Train the photo matcher.  python tools/photo/train.py NAME [--model M] [--steps N] [--all]

One small network, used twice on the phone: first on the whole photo to find the blade (7x7 grid: is it here,
where exactly, how big), then on a tight crop to name it. Without --all, one picture of every blade that has three
or more is kept out of training and used as the test ("same blade, a picture or colour it has never seen").
"""
import argparse, collections, math, time
import numpy as np, timm, torch, torch.nn as nn, torch.nn.functional as F
import synth
from synth import Synth, DATA

MEAN = torch.tensor([.485, .456, .406]).view(1, 3, 1, 1); STD = torch.tensor([.229, .224, .225]).view(1, 3, 1, 1)


class Matcher(nn.Module):
    def __init__(self, name, n, pretrained=True):
        super().__init__()
        self.net = timm.create_model(name, pretrained=pretrained, num_classes=n, drop_rate=.2)
        self.loc = nn.Conv2d(self.net.conv_head.in_channels, 4, 1)
        self.register_buffer("mean", MEAN); self.register_buffer("std", STD)

    def forward(self, x):
        x = self.net.blocks(self.net.bn1(self.net.conv_stem((x - self.mean) / self.std)))
        return self.net.forward_head(self.net.bn2(self.net.conv_head(x))), self.loc(x)


def loc_target(circle, present, g):
    n = len(circle); u = (circle[:, :2].clamp(-.999, .999) + 1) / 2 * g; c = u.long()
    heat = torch.zeros(n, g, g, device=circle.device); k = torch.arange(n, device=circle.device)
    heat[k, c[:, 1], c[:, 0]] = present.float()
    return heat, c, torch.cat([u - c - .5, torch.log(circle[:, 2:3])], 1)


def decode(loc):
    n, _, g, _ = loc.shape; p, j = torch.sigmoid(loc[:, 0].flatten(1)).max(1); y, x = j // g, j % g; k = torch.arange(n, device=loc.device)
    v = loc[k, 1:, y, x]
    return p, (x + .5 + v[:, 0]) / g * 2 - 1, (y + .5 + v[:, 1]) / g * 2 - 1, torch.exp(v[:, 2])


def crop(img, cx, cy, r, pad=1.12, angle=None, size=224):
    n = len(img); a = torch.zeros(n, device=img.device) if angle is None else angle; s = r * pad
    th = torch.stack([torch.stack([s * torch.cos(a), -s * torch.sin(a), cx], 1), torch.stack([s * torch.sin(a), s * torch.cos(a), cy], 1)], 1)
    return F.grid_sample(img, F.affine_grid(th, (n, 3, size, size), align_corners=False), align_corners=False, padding_mode="border")


@torch.no_grad()
def end_to_end(model, s, picks, reps=8, hard=1., photo=640, turns=1, seed=1):
    """Whole pipeline on large made-up photos -> top-1, top-3, top-5, share where the blade was found."""
    model.eval(); st = torch.random.get_rng_state(), torch.cuda.get_rng_state(); torch.manual_seed(seed); old = synth.SIZE; synth.SIZE = photo
    rank, found, miss = [], [], collections.Counter()
    for _ in range(reps):
        for q in torch.as_tensor(picks, device=s.dev).split(32):
            img, b, i, c, *_ = s.batch(len(q), close=.35, hard=hard, pick=q)
            with torch.autocast("cuda"):
                p, cx, cy, r = decode(model(F.interpolate(img, size=(224, 224), mode="area"))[1].float())
                out = sum(model(crop(img, cx, cy, r, angle=torch.full_like(r, t * 2 * math.pi / turns)))[0].float().softmax(1) for t in range(turns))
            found.append(((cx - c[:, 0]).hypot(cy - c[:, 1]) < .35 * c[:, 2]) & ((r / c[:, 2]).log().abs() < .3))
            rk = (out > out.gather(1, b[:, None])).sum(1); rank.append(rk)
            for u, v in zip(b[rk > 0].tolist(), out.argmax(1)[rk > 0].tolist()): miss[s.blades[u], s.blades[v]] += 1
    synth.SIZE = old; torch.random.set_rng_state(st[0]); torch.cuda.set_rng_state(st[1]); model.train()
    rank, found = torch.cat(rank), torch.cat(found).float().mean().item()
    return [round(100 * (rank < k).float().mean().item(), 1) for k in (1, 3, 5)] + [round(100 * found, 1)], miss


def split(s):
    """-> (train, held out). Held out: one picture, never the only plain one, of each blade with 3+."""
    by = collections.defaultdict(list)
    for i, b in enumerate(s.blade.tolist()):
        if not s.angled[i] and not s.alone[i]: by[b].append(i)
    held = [v[-1] for v in by.values() if len(v) >= 3]
    return [i for i in range(len(s.names)) if not s.angled[i] and i not in held], held


def main():
    a = argparse.ArgumentParser(); a.add_argument("name"); a.add_argument("--model", default="mobilenetv2_050.lamb_in1k")
    a.add_argument("--steps", type=int, default=8000); a.add_argument("--bs", type=int, default=160); a.add_argument("--lr", type=float, default=2e-3); a.add_argument("--all", action="store_true")
    a = a.parse_args(); torch.manual_seed(0); torch.backends.cudnn.benchmark = True
    s = Synth(); train, held = split(s)
    if a.all: train = sorted(train + held)
    s = Synth(train_idx=train); angled = [i for i in range(len(s.names)) if s.angled[i]]
    m = Matcher(a.model, len(s.blades)).cuda().train(); ema = {k: v.clone() for k, v in m.state_dict().items()}
    decay = [p for p in m.parameters() if p.ndim > 1]; rest = [p for p in m.parameters() if p.ndim <= 1]
    opt = torch.optim.AdamW([dict(params=decay, weight_decay=.03), dict(params=rest, weight_decay=0)], lr=a.lr)
    sched = torch.optim.lr_scheduler.LambdaLR(opt, lambda t: min(1, (t + 1) / 400) * (.5 + .5 * math.cos(math.pi * t / a.steps)) + 1e-3)
    print(a, len(train), "training pictures,", len(held), "held out", flush=True); t0 = time.time(); run = collections.defaultdict(float)
    for t in range(a.steps):
        x, b, i, c, present, _ = s.batch(a.bs, close=.65, hard=min(1., .4 + t / a.steps))
        with torch.autocast("cuda"): logit, loc = m(x)
        logit, loc = logit.float(), loc.float()
        ok = present & (c[:, 2] > .5) & (c[:, :2].abs().max(1).values < .3)
        lc = F.cross_entropy(logit[ok], b[ok], label_smoothing=.08)
        heat, cell, tgt = loc_target(c, present, loc.shape[-1])
        lh = F.binary_cross_entropy_with_logits(loc[:, 0], heat, pos_weight=torch.tensor(8., device=x.device))
        k = torch.arange(len(x), device=x.device)[present]
        lb = F.smooth_l1_loss(loc[k, 1:, cell[present, 1], cell[present, 0]], tgt[present], beta=.1)
        loss = lc + 2 * lh + 2 * lb
        opt.zero_grad(set_to_none=True); loss.backward(); nn.utils.clip_grad_norm_(m.parameters(), 5.); opt.step(); sched.step()
        with torch.no_grad():
            d = min(.999, (t + 1) / (t + 10))
            for kk, v in m.state_dict().items(): ema[kk].lerp_(v, 1 - d) if v.is_floating_point() else ema[kk].copy_(v)
        for n, v in (("name", lc), ("find", lh), ("box", lb)): run[n] += v.detach()
        if (t + 1) % 1000 == 0 or t + 1 == a.steps:
            e = Matcher(a.model, len(s.blades), False).cuda(); e.load_state_dict(ema)
            print(t + 1, {n: round(float(v) / 1000, 3) for n, v in run.items()}, "held-out", end_to_end(e, s, held, 4)[0], "angled", end_to_end(e, s, angled, 8)[0], "trained", end_to_end(e, s, train, 1)[0], f"{time.time() - t0:.0f}s", flush=True); run.clear()
            torch.save(dict(state=ema, model=a.model, blades=s.blades, train=train, held=held), DATA / f"{a.name}.pt")


if __name__ == "__main__": main()
