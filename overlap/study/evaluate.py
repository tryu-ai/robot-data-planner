"""A loader-dependent, paired exposure measurement. Does not train a model."""

import json
from collections import Counter
import argparse
from pathlib import Path
import numpy as np
from confirm import VERIFY, JOINT, ACTION
from compare import compare
from read_slices import FIRST, REV


def motion(directory, canonical, extra):
    a, b = {}, {}
    parts = []
    for k in range(156):
        data = json.loads((Path(directory) / ("d%03d.json" % k)).read_bytes())
        part = data["part"]
        if k in (47, 85) and JOINT not in part:
            # The two pilot shards had been guarded with dtype == float32.
            for feature in [JOINT, ACTION]:
                part[feature] = dict(bits=32, rounded=0, max_abs_error=0.0)
        parts.append(part)
        tab, ref = (a, canonical) if k <= 85 else (b, extra)
        for e, n, s, t in data["records"]:
            if (
                e in tab
                or ref[e][4] != k
                or ref[e][0] != n
                or len(s) != 64
                or len(t) != 64
            ):
                raise ValueError("Unexpected episode index")
            tab[e] = (n, s, t)
    if a.keys() != canonical.keys() or b.keys() != extra.keys():
        raise ValueError("Incomplete second pass")
    return a, b, parts


def controls(a, b, delta):
    ids = [n for n in b if n + delta in a]
    return dict(
        tested=len(ids),
        equal_length=sum(b[e][0] == a[e + delta][0] for e in ids),
        same_state=sum(b[e][1] == a[e + delta][1] for e in ids),
        same_action=sum(b[e][2] == a[e + delta][2] for e in ids),
        both=sum(b[e] == a[e + delta] for e in ids),
    )


def group_values(a, b):
    d = {}

    def group(x):
        return d.setdefault(x, len(d))

    return (
        np.array([group(a[e]) for e in range(len(a))]),
        np.array([group(b[e]) for e in sorted(b)]),
        np.array(sorted(b)),
    )


def exposures(a, b, entries, valid):
    m = len(a) + len(b)
    # Count distinct validation IDs on the canonical side. A second training
    # copy of the same ID counts only once, regardless of how many files.
    canonical_train = np.bincount(a[~valid], minlength=m) > 0
    alternate_train = np.bincount(b[~valid[entries]], minlength=m) > 0
    relevant = a[valid]
    base = canonical_train[relevant]
    diff = alternate_train[relevant] & ~base
    return [
        int(valid.sum()),
        int(base.sum()),
        int(diff.sum()),
        int((diff | base).sum()),
    ]


def table(a, b):
    ca, ex, entries = group_values(a, b)
    N = len(ca)

    def score(v):
        return exposures(ca, ex, entries, v)

    def trial(seed):
        v = np.zeros(N, bool)
        v[np.random.default_rng(seed).permutation(N)[N - round(N / 5) :]] = True
        return score(v)

    cases = [trial(seed) for seed in range(100)]
    arr = np.array(cases)
    return dict(
        columns=[
            "canonical_validation",
            "covered_by_canonical_train",
            "additional_covered_by_unreferenced_train",
            "total_covered_by_all_train",
        ],
        random=cases,
        minimum=arr.min(axis=0).tolist(),
        maximum=arr.max(axis=0).tolist(),
        median=np.median(arr, axis=0).tolist(),
        mean=np.mean(arr, axis=0).tolist(),
        ordered=score(np.arange(N) >= N - round(N / 5)),
        mod=[score(np.arange(N) % 5 == i) for i in range(5)],
    )


def evaluate(first, verify):
    result, shifted, _, canon, extra = compare(first)
    a, b, parts = motion(verify, canon, extra)
    pairs = controls(a, b, 41)
    matched = [(i, i + 41) for i in b if a.get(i + 41) == b[i]]
    counts = Counter(a.values())
    fk = Counter(b.values())
    by_flags = Counter((canon[i][1], extra[i][1]) for i in b)
    source = {}
    for c in (JOINT, ACTION):
        source[c] = dict(
            files_by_bits=dict(Counter(r[c]["bits"] for r in parts)),
            rounded=sum(r[c]["rounded"] for r in parts),
            worst=max(r[c]["max_abs_error"] for r in parts),
        )
    out = dict(
        revision=REV,
        inputs=source,
        columns=[JOINT, ACTION],
        pairs=pairs,
        offset=41,
        controls={str(k): controls(a, b, k) for k in [-1, 0, 1, 39, 40, 42, 43]},
        matching_frames=sum(b[i][0] for i, j in matched),
        same_flag_aligned=sum(canon[j][1] == extra[i][1] for i, j in matched),
        same_gripper_aligned=sum(canon[j][3] == extra[i][3] for i, j in matched),
        label_matrix_same_id={
            f"{x}{y}": count for (x, y), count in sorted(by_flags.items())
        },
        canonical_repeated_key_groups=sum(n > 1 for n in counts.values()),
        extra_repeated_key_groups=sum(n > 1 for n in fk.values()),
        unique_matches=sum(counts[b[i]] == fk[b[i]] == 1 for i, j in matched),
        pass2_bytes=sum(r["bytes"] for r in parts),
        pass1_bytes=result["selected_bytes"],
        examples=[
            dict(
                id=e,
                metadata_file=canon[e][4],
                metadata_length=canon[e][0],
                extra_file=extra[e][4],
                extra_length=extra[e][0],
                linked_id=e + 41,
                linked_file=canon[e + 41][4],
                same_motion=b[e] == a[e + 41],
                same_label=extra[e][1] == canon[e][1],
            )
            for e in [52973, 52974, 52975, 95616]
        ],
        splits=table(a, b),
    )
    return out, parts


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--save", type=Path)
    args = p.parse_args()
    out, parts = evaluate(FIRST, VERIFY)
    if args.save:
        for name, value in [("motion.json", out), ("motion-files.json", parts)]:
            with (args.save / name).open("x") as fp:
                json.dump(value, fp, indent=2)
    del out["splits"]["random"]
    print(json.dumps(out, indent=1))
