"""Pack a trained matcher into web/matcher/model.bin.  python tools/photo/export.py NAME

File: "BEY1", header length (uint32), JSON header, then for every layer int8 weights, padded to 4 bytes, followed by one
float32 scale and one float32 bias per output channel. Batch norm is folded into the weights.
"""
import json, struct, sys
import numpy as np, torch
from synth import DATA

ROOT = DATA.parents[1]


def pack(d):
    s = {k: v.float().cpu() for k, v in d["state"].items()}; ops, blob = [], bytearray()

    def layer(op, conv, bn=None, **kw):
        w = s[conv + ".weight"]; w = w.reshape(w.shape[0], -1)                          # [out, in * k * k]
        b = s[conv + ".bias"] if conv + ".bias" in s else torch.zeros(len(w))
        if bn:
            g = s[bn + ".weight"] / (s[bn + ".running_var"] + 1e-5).sqrt(); b = s[bn + ".bias"] + (b - s[bn + ".running_mean"]) * g; w = w * g[:, None]
        scale = (w.abs().amax(1) / 127).clamp(min=1e-12); q = (w / scale[:, None]).round().clamp(-127, 127).to(torch.int8)
        ops.append(dict(op=op, co=len(w), ci=w.shape[1], at=len(blob), **kw))
        raw = q.numpy().tobytes(); blob.extend(raw + b"\0" * (-len(raw) % 4)); blob.extend(scale.numpy().astype("<f4").tobytes()); blob.extend(b.numpy().astype("<f4").tobytes())

    # which blocks have a stride or a shortcut comes from the model itself
    from train import Matcher
    m = Matcher(d["model"], len(d["blades"]), False)
    layer("stem", "net.conv_stem", "net.bn1", act=1)
    for i, stage in enumerate(m.net.blocks):
        for j, b in enumerate(stage):
            k = f"net.blocks.{i}.{j}."; stride = b.conv_dw.stride[0]; assert b.conv_dw.kernel_size == (3, 3) and b.conv_dw.padding == (1, 1)
            if b.has_skip: ops.append(dict(op="save"))
            if hasattr(b, "conv_pwl"):
                layer("pw", k + "conv_pw", k + "bn1", act=1); layer("dw", k + "conv_dw", k + "bn2", stride=stride); layer("pw", k + "conv_pwl", k + "bn3", act=0)
            else:
                layer("dw", k + "conv_dw", k + "bn1", stride=stride); layer("pw", k + "conv_pw", k + "bn2", act=0)
            if b.has_skip: ops.append(dict(op="add"))
    n = len(ops)
    layer("pw", "loc", act=0); layer("pw", "net.conv_head", "net.bn2", act=1); layer("pw", "net.classifier", act=0)
    head = json.dumps(dict(size=224, body=n, ops=ops, blades=d["blades"]), separators=(",", ":")).encode(); head += b" " * (-len(head) % 4)
    return b"BEY1" + struct.pack("<I", len(head)) + head + bytes(blob)


if __name__ == "__main__":
    d = torch.load(DATA / f"{sys.argv[1]}.pt", map_location="cpu"); out = pack(d)
    p = ROOT / "web" / "matcher" / "model.bin"; p.write_bytes(out); print(p, len(out), "bytes,", len(d["blades"]), "blades")
