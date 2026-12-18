"""Represent exact matches as duplicate ID pairs, an offset and one bit per extra run."""

from collections import defaultdict
from pathlib import Path
from task_keys import extended
from read_slices import REV
import base64
import hashlib
import json
import argparse


def pairs(series):
    grouped = defaultdict(list)
    for i, v in sorted(series.items()):
        grouped[v].append(i)
    assert max(map(len, grouped.values())) == 2
    return sorted(v for v in grouped.values() if len(v) > 1)


def generate(projection):
    a, b, c, d, _ = extended(projection)
    first, last = 52973, 95616
    assert sorted(b) == sorted(d) == list(range(first, last + 1))
    assert all(b[i] == a[i + 41] for i in b)
    mask = bytearray((len(b) + 7) // 8)
    known = set(c.values())
    for i in sorted(d):
        ok = d[i] == c[i + 41]
        # Every extra run has either this representative, or no eligible
        # indexed counterpart at all under the stricter task condition.
        assert ok == (d[i] in known)
        if ok:
            q, r = divmod(i - first, 8)
            mask[q] |= 1 << r
    fields = dict(
        revision=REV,
        episodes=len(a),
        first=first,
        last=last,
        shift=41,
        motion_pairs=pairs(a),
        with_task_pairs=pairs(c),
        with_task_bits=base64.b64encode(mask).decode("ascii"),
    )
    assert set(map(tuple, fields["with_task_pairs"])) <= set(
        map(tuple, fields["motion_pairs"])
    )
    return (json.dumps(fields, sort_keys=True, separators=(",", ":")) + "\n").encode(
        "ascii"
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("projection", type=Path)
    p.add_argument("output", type=Path)
    args = p.parse_args()
    raw = generate(args.projection)
    print(len(raw), hashlib.sha256(raw).hexdigest())
    with args.output.open("xb") as f:
        f.write(raw)
