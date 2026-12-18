"""Compare episode fingerprints. All numeric outcomes are offline counterfactuals."""

import argparse
from collections import defaultdict, Counter
import json
from pathlib import Path
import hashlib
import numpy as np
from read_slices import FIRST, REV


def partitions(A, B, N):
    a, b = [np.array(x, dtype=int) for x in [A, B]]
    assert len(a) == len(b)
    cutoff = N - int(round(N / 5))

    def stats(valid):
        left = valid[a]
        right = valid[b]
        # Paired chains can expose a canonical validation trajectory through a training ID in an unreferenced file.
        return np.array(
            [
                np.count_nonzero(left != right),
                np.sum(left & ~right),
                np.sum(right & ~left),
                np.sum(left | right),
                np.sum(left),
            ]
        )

    ordered = stats(np.arange(N) >= cutoff)
    runs = []
    for seed in range(100):
        valid = np.zeros(N, bool)
        valid[np.random.default_rng(seed).permutation(N)[cutoff:]] = True
        runs.append(stats(valid))
    return dict(
        keys=[
            "cross",
            "canonical_valid_extra_train",
            "canonical_train_extra_valid",
            "either_valid",
            "canonical_valid",
        ],
        total=len(a),
        valid=N - cutoff,
        ordered=ordered.tolist(),
        minimum=np.min(runs, axis=0).tolist(),
        median=np.median(runs, axis=0).tolist(),
        maximum=np.max(runs, axis=0).tolist(),
    )


def compare(directory):
    root = Path(directory)
    mf = json.loads((root / "files.json").read_bytes())
    N, T = mf["counts"]
    assert mf["rev"] == REV
    meta = {}
    physical = defaultdict(list)
    files = []
    for name in mf["files"]:
        ism = name.startswith("meta/")
        x = json.loads(
            (root / (("m" if ism else "d") + name[-11:-8] + ".json")).read_bytes()
        )
        data = x["records"]
        f = x["part"]
        files.append(f)
        assert f["path"] == name
        if ism:
            assert len(data) == f["rows"]
            for e, c, k, length, a, b in data:
                assert e not in meta and c == 0 and b - a == length
                meta[e] = (k, length, a, b)
        else:
            k = int(name[-11:-8])
            assert sum(r[1] for r in data) == f["rows"]
            physical[k] = data
    assert sorted(meta) == list(range(N))
    used = {x[0] for x in meta.values()}
    assert used <= set(physical)
    missing = sorted(set(physical) - used)

    def lookup(which):
        d = {}
        for k in sorted(which):
            for e, length, flag, moved, sha in physical[k]:
                if e in d:
                    raise ValueError("Unexpected duplicate ID within same half")
                d[e] = (length, flag, moved, sha, k)
        return d

    canon = lookup(used)
    alt = lookup(missing)
    assert sorted(canon) == list(range(N))
    end = 0
    for e in range(N):
        k, length, a, end2 = meta[e]
        assert end == a and k == canon[e][4] and length == canon[e][0]
        end = end2
    assert end == T

    def info(d):
        return dict(
            episodes=len(d),
            frames=sum(x[0] for x in d.values()),
            successes=sum(x[1] for x in d.values()),
            varied=sum(x[2] for x in d.values()),
            first=min(d),
            last=max(d),
        )

    def lookuphash(d):
        out = defaultdict(list)
        for e, r in d.items():
            out[(r[0], r[3])].append(e)
        return out

    ca = lookuphash(canon)
    cb = lookuphash(alt)
    pairs = []
    for h, b in cb.items():
        if len(b) == 1 and len(ca.get(h, [])) == 1:
            a = ca[h][0]
            pairs.append(
                [
                    a,
                    b[0],
                    int(canon[a][2] and alt[b[0]][2]),
                    canon[a][0],
                    canon[a][4],
                    alt[b[0]][4],
                ]
            )
    direct = [e for e in alt if e in canon]
    shifted = [
        (a, b, length, ak, bk) for a, b, m, length, ak, bk in pairs if a != b and m
    ]
    mappings = [a - b for a, b, length, ak, bk in shifted]
    desc = Counter(mappings).most_common(8)
    result = dict(
        revision=REV,
        all_files=len(physical),
        used_files=len(used),
        unreferenced=len(missing),
        canonical=info(canon),
        unreferenced_content=info(alt),
        selected_bytes=sum(r["bytes"] for r in files),
        source_parquets_bytes=sum(r["physical"] for r in files),
        direct=dict(
            ids=len(direct),
            length_same=sum(alt[e][0] == canon[e][0] for e in direct),
            flag_disagree=sum(alt[e][1] != canon[e][1] for e in direct),
            trace_same=sum(alt[e][3] == canon[e][3] for e in direct),
        ),
        key_overlap=dict(
            canonical_reused_keys=sum(len(v) > 1 for v in ca.values()),
            extra_reused_keys=sum(len(v) > 1 for v in cb.values()),
            extra_with_match=sum(len(v) for h, v in cb.items() if h in ca),
            unique_pairs=len(pairs),
            varied_unique=sum(r[2] for r in pairs),
            shifted_varied=len(shifted),
            shifted_frames=sum(t[2] for t in shifted),
            paired_flags_disagree=sum(canon[a][1] != alt[b][1] for a, b, *_ in shifted),
            top_offsets=desc,
        ),
        split=partitions([x[0] for x in shifted], [x[1] for x in shifted], N),
        confirmation_sources=sorted({(x[3], x[4]) for x in shifted}),
    )

    def equality(indices):
        keys = [
            "task_category_same",
            "collector_id_same",
            "absent",
            "shaped_date",
            "rows",
            "task_category_varied",
            "building_varied",
            "collector_id_varied",
            "date_varied",
        ]
        return {
            k: sum(
                r[k]
                for r in files
                if r["path"].startswith("data/") and int(r["path"][-11:-8]) in indices
            )
            for k in keys
        }

    result["equals"] = equality(used)
    result["extra_equals"] = equality(set(missing))
    result["manifest_sha256"] = hashlib.sha256(
        json.dumps(files, sort_keys=True).encode()
    ).hexdigest()
    return result, shifted, files, canon, alt


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--directory", default=FIRST, type=Path)
    p.add_argument("--save", type=Path)
    args = p.parse_args()
    out, pairs, parts, _, _ = compare(args.directory)
    if args.save:
        for name, record in [("result.json", out), ("projections.json", parts)]:
            with (args.save / name).open("x") as fp:
                json.dump(record, fp, indent=2)
    print(
        json.dumps(
            {**out, "confirmation_sources": len(out["confirmation_sources"])}, indent=1
        )
    )
