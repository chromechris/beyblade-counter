"""Turn the cut-out studio pictures into believable phone photos, on the graphics card, a batch at a time.

What varies: position, size, rotation, tilt, lens blur, motion, exposure, white balance, glare on the metal,
shadows, fingers over the edge, the surface underneath, clutter, JPEG-like noise, and the colour of the plastic
(the same blade is sold in many colours). Never mirrored: a mirrored blade is a different, left-spin one.
"""
import glob, math
from pathlib import Path
import cv2, numpy as np, torch
import torch.nn.functional as F

DATA = Path(__file__).resolve().parents[2] / "tools" / "photo_data"
SIZE = 224


def rand(n, a, b, dev): return torch.rand(n, device=dev) * (b - a) + a
def chance(n, p, dev): return torch.rand(n, device=dev) < p


def smooth_noise(n, c, cells, size, dev):
    return F.interpolate(torch.rand(n, c, cells, cells, device=dev), size=(size, size), mode="bicubic", align_corners=False).clamp(0, 1)


def hsv_shift(x, dh, ks):
    """Rotate hue by dh (turns) and scale saturation, x in [0,1] BCHW."""
    a = (dh if dh.ndim == 4 else dh.view(-1, 1, 1, 1)) * 2 * math.pi
    r, g, b = x[:, :1], x[:, 1:2], x[:, 2:3]
    y = .299 * r + .587 * g + .114 * b; i = .596 * r - .274 * g - .322 * b; q = .211 * r - .523 * g + .312 * b
    k = ks.view(-1, 1, 1, 1); c, s = torch.cos(a), torch.sin(a)
    i, q = k * (c * i - s * q), k * (s * i + c * q)
    return torch.cat([y + .956 * i + .621 * q, y - .272 * i - .647 * q, y - 1.106 * i + 1.703 * q], 1).clamp(0, 1)


def blur(x, sigma):
    """One gaussian blur strength per image (depthwise, grouped by image)."""
    n, c, h, w = x.shape
    t = torch.arange(-6, 7, device=x.device).float()
    k = torch.exp(-t ** 2 / (2 * sigma.clamp(min=.05).view(-1, 1) ** 2)); k = k / k.sum(1, keepdim=True)
    k = k.repeat_interleave(c, 0); y = x.reshape(1, n * c, h, w)
    y = F.conv2d(F.pad(y, (6, 6, 0, 0), mode="replicate"), k.view(n * c, 1, 1, 13), groups=n * c)
    y = F.conv2d(F.pad(y, (0, 0, 6, 6), mode="replicate"), k.view(n * c, 1, 13, 1), groups=n * c)
    return y.view(n, c, h, w)


class Synth:
    def __init__(self, dev="cuda", train_idx=None):
        d = torch.load(DATA / "sprites.pt")
        self.dev, self.blades, self.names = dev, d["blades"], d["name"]
        self.blade = d["blade"].to(dev); self.angled = d["angled"]; self.alone = d["alone"].to(dev)
        pyramid = lambda t: [t] + [F.interpolate(t, scale_factor=1 / k, mode="area") for k in (2, 4)]
        rgba = d["rgba"].permute(0, 3, 1, 2).float().to(dev) / 255
        holes = d["holes"][:, None].float().to(dev) / 255
        self.sprites = pyramid(torch.cat([rgba, holes], 1).half().float())
        self.chips = d["chips"].permute(0, 3, 1, 2).float().to(dev) / 255
        self.junk = pyramid(d["junk"].permute(0, 3, 1, 2).float().to(dev) / 255)
        self.idx = torch.as_tensor(train_idx if train_idx is not None else [i for i in range(len(self.names)) if not self.angled[i]], device=dev)
        # same chance for every blade, then for every picture of that blade
        count = torch.bincount(self.blade[self.idx], minlength=len(self.blades)).float()
        self.p = 1 / count[self.blade[self.idx]]
        walls = []
        for f in glob.glob("C:/Windows/Web/**/*.jpg", recursive=True):
            im = cv2.imread(f)
            if im is not None and min(im.shape[:2]) > 500: walls.append(torch.from_numpy(cv2.resize(im, (768, 512), interpolation=cv2.INTER_AREA)[..., ::-1].copy()))
        self.walls = torch.stack(walls).permute(0, 3, 1, 2).float().to(dev) / 255 if walls else None

    # ---- surfaces
    def background(self, n):
        dev, S = self.dev, SIZE
        base = torch.rand(n, 3, 1, 1, device=dev); grey = torch.rand(n, 1, 1, 1, device=dev)
        base = torch.where(chance(n, .6, dev).view(-1, 1, 1, 1), grey + .12 * (base - .5), base)
        warm = torch.tensor([.72, .52, .34], device=dev).view(1, 3, 1, 1) * rand(n, .45, 1.25, dev).view(-1, 1, 1, 1)     # wood, skin
        base = torch.where(chance(n, .3, dev).view(-1, 1, 1, 1), warm, base)
        x = base + (smooth_noise(n, 3, 3, S, dev) - .5) * rand(n, 0, .5, dev).view(-1, 1, 1, 1)
        for cells in (12, 40, 112):
            x = x + (smooth_noise(n, 1, cells, S, dev) - .5) * (rand(n, 0, .45, dev) * chance(n, .55, dev)).view(-1, 1, 1, 1)
        yy, xx = torch.meshgrid(torch.linspace(-1, 1, S, device=dev), torch.linspace(-1, 1, S, device=dev), indexing="ij")
        a = rand(n, 0, math.pi, dev).view(-1, 1, 1); u = xx * torch.cos(a) + yy * torch.sin(a)
        grain = F.interpolate(torch.rand(n, 1, 1, 180, device=dev), size=(S, S), mode="bilinear")[:, 0]
        stripes = torch.where(chance(n, .5, dev).view(-1, 1, 1), torch.sin(u * rand(n, 4, 60, dev).view(-1, 1, 1) + 4 * (grain - .5)), torch.sign(torch.sin(u * rand(n, 4, 30, dev).view(-1, 1, 1))))
        x = x + (stripes * rand(n, .02, .22, dev).view(-1, 1, 1) * chance(n, .4, dev).view(-1, 1, 1))[:, None]
        cx, cy = rand(n, -1.5, 1.5, dev).view(-1, 1, 1), rand(n, -1.5, 1.5, dev).view(-1, 1, 1)                             # stadium rims
        rr = torch.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)
        x = x + (torch.sin(rr * rand(n, 3, 22, dev).view(-1, 1, 1)) * rand(n, .05, .3, dev).view(-1, 1, 1) * chance(n, .3, dev).view(-1, 1, 1))[:, None]
        if self.walls is not None:
            w = torch.randint(len(self.walls), (n,), device=dev); z = rand(n, .25, .9, dev)
            th = torch.zeros(n, 2, 3, device=dev); th[:, 0, 0] = z * .66; th[:, 1, 1] = z
            th[:, 0, 2] = (1 - z * .66) * rand(n, -1, 1, dev); th[:, 1, 2] = (1 - z) * rand(n, -1, 1, dev)
            pic = F.grid_sample(self.walls[w], F.affine_grid(th, (n, 3, S, S), align_corners=False), align_corners=False)
            x = torch.where(chance(n, .3, dev).view(-1, 1, 1, 1), pic, x)
        return x.clamp(0, 1)

    # ---- placing something round in the picture
    def place(self, pyr, i, cx, cy, r, tilt, d=None):
        """-> layer sampled so that sprite i covers the circle (cx, cy, r), coordinates in [-1, 1]."""
        n, dev, S = len(i), self.dev, SIZE
        a = rand(n, 0, 2 * math.pi, dev); d = rand(n, 0, 2 * math.pi, dev) if d is None else d
        yy, xx = torch.meshgrid(torch.linspace(-1, 1, S, device=dev), torch.linspace(-1, 1, S, device=dev), indexing="ij")
        v = lambda t: t.view(-1, 1, 1)
        px, py = (xx - v(cx)) / v(r), (yy - v(cy)) / v(r)
        ux, uy = px * v(torch.cos(d)) + py * v(torch.sin(d)), -px * v(torch.sin(d)) + py * v(torch.cos(d))
        persp = 1 - ux * v(torch.sin(tilt)) * .22
        ux, uy = ux / v(torch.cos(tilt)) / persp.clamp(min=.2), uy / persp.clamp(min=.2)
        gx, gy = ux * v(torch.cos(a)) - uy * v(torch.sin(a)), ux * v(torch.sin(a)) + uy * v(torch.cos(a))
        grid = torch.stack([gx, gy], -1); out = None
        level = torch.where(r > .62, 0, torch.where(r > .3, 1, 2))
        for k, t in enumerate(pyr):
            m = level == k
            if m.any():
                y = F.grid_sample(t[i[m]], grid[m], align_corners=False, padding_mode="zeros")
                if out is None: out = torch.zeros(n, y.shape[1], S, S, device=dev)
                out[m] = y
        return out

    def body(self, x, top, cx, cy, r, tilt, d, on):
        """Seen at an angle, a Beyblade shows its side: the blade's edge, then the ratchet and bit under it."""
        n, dev, S = len(x), self.dev, SIZE
        yy, xx = torch.meshgrid(torch.linspace(-1, 1, S, device=dev), torch.linspace(-1, 1, S, device=dev), indexing="ij")
        v = lambda t: t.view(-1, 1, 1); thick = rand(n, .2, .4, dev); grid = torch.stack([xx, yy], -1)[None]
        see = lambda depth: (-torch.cos(d) * r * torch.sin(tilt) * depth, -torch.sin(d) * r * torch.sin(tilt) * depth)
        colour = torch.rand(n, 3, 1, 1, device=dev) * rand(n, .2, 1, dev).view(-1, 1, 1, 1); R = rand(n, .42, .62, dev)
        for t in (1., .75, .5, .25, 0.):                                        # ratchet, narrowing to the bit
            dx, dy = see(thick + t * .75); px, py = xx - v(cx + dx), yy - v(cy + dy); q = r * R * (1 - .55 * t)
            ux, uy = (px * v(torch.cos(d)) + py * v(torch.sin(d))) / v(torch.cos(tilt)), -px * v(torch.sin(d)) + py * v(torch.cos(d))
            m = torch.sigmoid((v(q) - torch.sqrt(ux ** 2 + uy ** 2)) * 90)[:, None] * on
            x = x * (1 - m) + colour * (1 - .5 * t) * m
        shade = rand(n, .35, .8, dev).view(-1, 1, 1, 1)
        for t in (1., .8, .6, .4, .2):                                          # edge of the blade
            dx, dy = see(thick * t); l = F.grid_sample(top, grid - torch.stack([dx, dy], 1).view(-1, 1, 1, 2), align_corners=True)
            m = l[:, 3:4] * on; x = x * (1 - m) + l[:, :3] * shade * (1 - .3 * t) * m
        return x

    @torch.no_grad()
    def batch(self, n, close=.5, hard=1., pick=None, empty=.06):
        """close = share of tight crops. -> image, blade, picture, circle (cx, cy, r), present, recoloured"""
        dev, S = self.dev, SIZE
        x = self.background(n)
        i = self.idx[torch.multinomial(self.p, n, replacement=True)] if pick is None else pick
        tight = chance(n, close, dev)
        r = torch.where(tight, rand(n, .66, 1.08, dev), torch.exp(rand(n, math.log(.16), math.log(.85), dev)))
        off = torch.where(tight, torch.full_like(r, .22), (1.02 - r * .85).clamp(min=.1))
        cx, cy = rand(n, -1, 1, dev) * off, rand(n, -1, 1, dev) * off
        present = ~chance(n, empty, dev) if pick is None else torch.ones(n, dtype=torch.bool, device=dev)
        # clutter: loose ratchets, bits and assist blades
        for _ in range(2):
            q = chance(n, .22 * hard, dev)
            if q.any():
                m = int(q.sum()); l = self.place(self.junk, torch.randint(len(self.junk[0]), (m,), device=dev), rand(m, -1.1, 1.1, dev), rand(m, -1.1, 1.1, dev), rand(m, .1, .5, dev), rand(m, 0, .8, dev))
                x[q] = x[q] * (1 - l[:, 3:4]) + l[:, :3] * l[:, 3:4]
        tilt = rand(n, 0, 1, dev) ** 1.5 * 1.1 * hard; lean = rand(n, 0, 2 * math.pi, dev)
        l = self.place(self.sprites, i, cx, cy, r, tilt, lean)
        rgb, al, hole = l[:, :3], l[:, 3:4], l[:, 4:5]
        # the same blade is sold in many colours, so the shape has to count for more than the colour
        yy, xx = torch.meshgrid(torch.linspace(-1, 1, S, device=dev), torch.linspace(-1, 1, S, device=dev), indexing="ij"); v = lambda t: t.view(-1, 1, 1, 1)
        rim = torch.sqrt((xx - v(cx)) ** 2 + (yy - v(cy)) ** 2) / v(r)
        rings = torch.where(rim < v(rand(n, .3, .45, dev)), v(torch.rand(n, device=dev)), torch.where(rim < v(rand(n, .6, .8, dev)), v(torch.rand(n, device=dev)), v(torch.rand(n, device=dev))))
        hue = torch.where(v(chance(n, .5, dev)), rings, v(torch.rand(n, device=dev)).expand_as(rings))           # plastic: one new hue, or one per ring
        recol = chance(n, .42, dev); rgb = torch.where(v(recol), hsv_shift(rgb, hue, rand(n, .3, 1.4, dev)), rgb)
        lum = rgb.mean(1, keepdim=True); sat = rgb.amax(1, keepdim=True) - rgb.amin(1, keepdim=True)
        coat = torch.rand(n, 3, 1, 1, device=dev) ** 1.5; coat = coat / coat.amax(1, keepdim=True) * v(rand(n, .5, 1.25, dev))   # painted metal ("Metal Coat")
        metal = torch.sigmoid((.2 - sat) * 30) * (rim > .42) * v(chance(n, .22, dev)) * v(rand(n, .6, 1, dev))
        rgb = rgb * (1 - metal) + (lum * coat + (lum - .75).clamp(min=0) * 1.2) * metal
        rgb = torch.where(v(chance(n, .06, dev)), lum.expand_as(rgb), rgb)
        # glare and dull patches on the metal
        g = smooth_noise(n, 1, 5, S, dev); shine = 1 + (g - .5) * rand(n, 0, 1.5, dev).view(-1, 1, 1, 1) * hard
        rgb = rgb.clamp(0, 1) ** torch.exp(rand(n, -.45, .45, dev)).view(-1, 1, 1, 1) * shine
        spot = (smooth_noise(n, 1, 14, S, dev) - rand(n, .72, 1.0, dev).view(-1, 1, 1, 1)).clamp(min=0) * 5 * chance(n, .5, dev).view(-1, 1, 1, 1) * hard
        rgb = (rgb + spot).clamp(0, 1.15)
        # openings show the ratchet or the table
        under = torch.where(chance(n, .5, dev).view(-1, 1, 1, 1), x * .55, rand(n, 0, .6, dev).view(-1, 1, 1, 1) + 0 * x)
        see = hole * (chance(n, .75, dev) | self.alone[i]).view(-1, 1, 1, 1)
        rgb = rgb * (1 - see) + under * see
        # a main blade needs a chip in the middle
        q = self.alone[i] & chance(n, .8, dev)
        if q.any():
            m = int(q.sum()); c = self.place([self.chips] * 3, torch.randint(len(self.chips), (m,), device=dev), cx[q], cy[q], r[q] * rand(m, .36, .46, dev), tilt[q])
            rgb[q] = rgb[q] * (1 - c[:, 3:4]) + c[:, :3] * c[:, 3:4]
        # contact shadow, then the blade
        sh = blur(torch.roll(al, (int(torch.randint(-9, 10, (1,))), int(torch.randint(-9, 10, (1,)))), (2, 3)), torch.full((n,), 5., device=dev))
        on = present.view(-1, 1, 1, 1).float()
        x = x * (1 - sh * on * rand(n, 0, .65, dev).view(-1, 1, 1, 1));
        x = self.body(x, torch.cat([rgb, al], 1), cx, cy, r, tilt, lean, on); x = x * (1 - al * on) + rgb * al * on
        # fingers over the rim
        q = chance(n, .3 * hard, dev)
        if q.any():
            m = int(q.sum()); yy, xx = torch.meshgrid(torch.linspace(-1, 1, S, device=dev), torch.linspace(-1, 1, S, device=dev), indexing="ij")
            skin = torch.tensor([.82, .6, .48], device=dev).view(1, 3, 1, 1) * rand(m, .3, 1.15, dev).view(-1, 1, 1, 1)
            for _ in range(2):
                a = rand(m, 0, 2 * math.pi, dev); w = rand(m, .1, .2, dev) * (r[q] + .35); v = lambda t: t.view(-1, 1, 1)
                tip = r[q] * rand(m, .62, 1.05, dev)
                u = (xx - v(cx[q])) * v(torch.cos(a)) + (yy - v(cy[q])) * v(torch.sin(a)); p = -(xx - v(cx[q])) * v(torch.sin(a)) + (yy - v(cy[q])) * v(torch.cos(a))
                dist = torch.where(u > v(tip + w), p.abs(), torch.sqrt((u - v(tip + w)) ** 2 + p ** 2))
                f = torch.sigmoid((v(w) - dist) * 60)[:, None]
                x[q] = x[q] * (1 - f) + (skin * (1 - .5 * (dist / v(w)).clamp(0, 1)[:, None] ** 2)) * f
        # light, camera
        x = x * (1 + (smooth_noise(n, 1, 2, S, dev) - .5) * rand(n, 0, 1.1, dev).view(-1, 1, 1, 1) * hard)
        x = x * torch.exp(rand(n, -.75, .45, dev)).view(-1, 1, 1, 1) * (1 + (torch.rand(n, 3, 1, 1, device=dev) - .5) * .45)
        m = x.mean((1, 2, 3), keepdim=True); x = (x - m) * rand(n, .6, 1.35, dev).view(-1, 1, 1, 1) + m
        x = hsv_shift(x.clamp(0, 1), rand(n, -.02, .02, dev), rand(n, .55, 1.35, dev))
        q = chance(n, .35, dev)                                             # too little resolution
        small = F.interpolate(F.interpolate(x, scale_factor=float(torch.rand(1)) * .5 + .28, mode="area"), size=(S, S), mode="bilinear")
        x = torch.where(q.view(-1, 1, 1, 1), small, x)
        x = blur(x, rand(n, 0, 1, dev) ** 2 * 2.6 * hard)
        q = chance(n, .12 * hard, dev)                                      # shaky hand
        if q.any():
            k = int(torch.randint(2, 9, (1,))); dx, dy = [int(t) for t in torch.randint(-1, 2, (2,))]
            x[q] = sum(torch.roll(x[q], (dy * j, dx * j), (2, 3)) for j in range(k)) / k
        x = x + torch.randn_like(x) * (rand(n, 0, 1, dev) ** 2 * .09).view(-1, 1, 1, 1)
        return x.clamp(0, 1), self.blade[i], i, torch.stack([cx, cy, r], 1), present, recol


if __name__ == "__main__":
    import sys, time
    torch.manual_seed(3); s = Synth(); t = time.time(); x, b, *_ = s.batch(60); torch.cuda.synchronize(); print("walls", None if s.walls is None else len(s.walls), time.time() - t)
    im = (x.permute(0, 2, 3, 1).cpu().numpy() * 255).astype(np.uint8); im = im.reshape(6, 10, SIZE, SIZE, 3).transpose(0, 2, 1, 3, 4).reshape(6 * SIZE, 10 * SIZE, 3)
    cv2.imwrite(str(DATA / "synth.jpg"), cv2.resize(im, None, fx=.75, fy=.75, interpolation=cv2.INTER_AREA)[..., ::-1])
