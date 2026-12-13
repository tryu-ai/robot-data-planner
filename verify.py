"""Exact verification via origin cut enumeration and modular arithmetic.

No flow engine, linear optimizer, rounding tolerance or binary search.
Works on the bundled small-origin inventory. Uses only integer NumPy arrays.
"""

import csv
import json
import math
from pathlib import Path

import numpy as np

D = Path(__file__).resolve().parent
DEN = 10000
A = (1000, 1500, 2000, 2500, 3000, 4000, 5000, 10000)
B = (50, 100, 200, 500, 10000)


def matrix(unit, side):
    with (D / "inventory.csv").open(encoding="utf-8") as f:
        entries = list(csv.DictReader(f))
    origins = sorted({k["origin"] for k in entries})
    days = sorted({k["day"] for k in entries})
    t = np.zeros((len(origins), len(days)), dtype=np.int64)
    for row in entries:
        i = origins.index(row["origin"])
        j = days.index(row["day"])
        for status in ("success", "failure"):
            if side in (status, "all"):
                t[i, j] += int(row[status + "_" + unit])
    return t


def cuts(t):
    """Find the smallest stock term C at each number of left/right cut gates A,B."""
    m, n = t.shape
    if m > 15 or int(t.sum()) > 10**9:
        raise ValueError("Small reference grids only")
    subsets = (np.arange(2**m)[:, None] >> np.arange(m)) & 1
    # For a chosen source-side origin set, day j contributes its incident
    # stock from that set unless we select day j's gate in the cut.
    volumes = subsets @ t
    volumes.sort(axis=1)
    # For B day gates keep the n-B least expensive stocks on the cut.
    stocks = np.column_stack(
        (np.zeros(len(subsets), dtype=np.int64), volumes.cumsum(axis=1))
    )[:, ::-1]
    left = m - subsets.sum(axis=1)
    c = np.stack([stocks[left == a].min(axis=0) for a in range(m + 1)])
    a, b = np.indices(c.shape, dtype=np.int64)
    return a.reshape(-1, 1), b.reshape(-1, 1), c.reshape(-1, 1)


def exact(abc, p, q, total):
    """Check every possible residue class, even when feasibility has holes.

    For k = d*t + r, each cut inequality is a linear bound on t.
    Positive coefficient gives an upper bound. Negative gives a lower
    bound. Zero is an all-or-nothing condition for this residue.
    """
    a, b, c = abc
    d = DEN // math.gcd(DEN, p, q)
    if d > 200:
        raise ValueError("Keep the verification grid small")
    residue = np.arange(d)[None, :]
    coef = (d - a * (d * p // DEN) - b * (d * q // DEN)).ravel()
    rhs = c + a * (residue * p // DEN) + b * (residue * q // DEN) - residue
    lo = np.zeros(d, dtype=np.int64)
    hi = (total - residue[0]) // d
    pos = coef > 0
    neg = coef < 0
    if pos.any():
        hi = np.minimum(hi, (rhs[pos] // coef[pos, None]).min(axis=0))
    if neg.any():
        lo = np.maximum(lo, (-((-rhs[neg]) // coef[neg, None])).max(axis=0))
    valid = (lo <= hi) & (rhs[coef == 0] >= 0).all(axis=0)
    return int((d * hi + residue[0])[valid].max())


def verify():
    obj = json.loads((D / "study.json").read_text())
    rows = iter(obj["rows"])
    found = 0
    for unit in ("episodes", "frames"):
        for scope in ("all", "success", "failure"):
            t = matrix(unit, scope)
            count = int(t.sum())
            abc = cuts(t)
            for p in A:
                for q in B:
                    r = next(rows)
                    data = unit, scope, p, q, count
                    if tuple(r[k] for k in ("unit", "side", "a", "b", "total")) != data:
                        raise ValueError(data)
                    best = exact(abc, p, q, count)
                    limit = (
                        abc[0] * (count * p // DEN)
                        + abc[1] * (count * q // DEN)
                        + abc[2]
                    ).min()
                    left = exact(abc, p, DEN, count)
                    right = exact(abc, DEN, q, count)
                    if (
                        r["best"],
                        r["leftOnly"],
                        r["rightOnly"],
                        r["initial"],
                        r["hidden"],
                    ) != (best, left, right, int(limit), min(left, right) - best):
                        raise ValueError((data, best, r))
                    if unit == "episodes" and scope == "all" and p == 2000 and q == 100:
                        proof = obj["proof"]
                        target = proof["target"]
                        opt = int(
                            (
                                abc[0] * (target * p // DEN)
                                + abc[1] * (target * q // DEN)
                                + abc[2]
                            ).min()
                        )
                        if (
                            target != 65000
                            or proof["old"] != opt
                            or proof["new"] != target - opt
                        ):
                            raise ValueError("Top-up")
                    found += 1
            print(unit, scope, count, "all cuts verified", flush=True)
    if next(rows, None) is not None or found != 240:
        raise ValueError("Grid size")
    print(found, "settings agree exactly")


if __name__ == "__main__":
    verify()
