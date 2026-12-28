"""Accuracy on held-out pictures with the current synth.py, and what gets mixed up.  python tools/photo/misses.py NAME [NAME ...]"""
import collections, sys, torch
from real import load
from synth import Synth, DATA
from train import end_to_end
s = Synth()
for n in sys.argv[1:]:
    m, blades = load(n); held = torch.load(DATA / f"{n}.pt")["held"]
    for hard in (.5, 1.):
        r, miss = end_to_end(m, s, held, 16, hard=hard); print(n, "hard", hard, r)
        by = collections.Counter(); to = collections.defaultdict(list)
        for (a, b), k in miss.items(): by[a] += k; to[a].append((k, b[8:]))
        print("  " + "\n  ".join(f"{a[8:]} {k}/16 {s.names[next(i for i in held if s.blades[s.blade[i]] == a)].split('/')[-1]} -> {sorted(to[a])[::-1][:3]}" for a, k in by.most_common(12)))
