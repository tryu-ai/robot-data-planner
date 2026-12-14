# SPDX-License-Identifier: Apache-2.0
"""Recompute the pinned public case or the separate small-input comparison.

Offline by default. This script is independent of the user-facing input picker.
Only --download enables anonymous reads of the public, pinned case.
"""

import argparse
from collections import Counter
import json
from pathlib import Path
import re
import sys

import numpy as np
import pyarrow.parquet as pq

BASE = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE.parent))
sys.path.insert(0, str(BASE.parents[1] / "receipt/study"))
import check  # noqa: E402
from sample import read, checked, digest, sources, inventory, payload, MB  # noqa: E402
from prepare import Public, save  # noqa: E402

FIELDS = [
    "episode_index",
    "length",
    "dataset_from_index",
    "dataset_to_index",
    "data/chunk_index",
    "data/file_index",
]
STATS = ["stats/" + k + "/" + metric for k in check.VECTOR for metric in ("min", "max")]


def frozen():
    for name in ("design", "tail", "transfer"):
        checked(
            digest((BASE / (name + ".md")).read_bytes())
            == (BASE / (name + ".sha256")).read_text().split()[0]
        )


def retrieve(place, allow):
    m = json.loads((BASE / "official.json").read_bytes())
    name, rev = m["id"], m["revision"]
    checked(
        name == "lerobot/high_quality_folding"
        and rev == "c9eb858d4b84e520edecbda84a3534c3c1e78436"
    )
    client = Public() if allow else None
    expected = ["meta/info.json", "meta/episodes/chunk-000/file-000.parquet"] + [
        f"data/chunk-000/file-{i:03d}.parquet" for i in range(4)
    ]
    checked([p for p, n, h in m["files"]] == expected)
    if allow:
        place.mkdir(exist_ok=True)
    checked(place.is_dir() and not place.is_symlink())
    for p, n, h in m["files"]:
        checked(1 <= n <= 80 * MB and re.fullmatch(r"[0-9a-f]{64}", h))
        path = place / p
        for parent in reversed(path.parents):
            if place in parent.parents:
                if allow:
                    parent.mkdir(exist_ok=True)
                checked(not parent.is_symlink() and parent.is_dir())
        if not path.exists() and allow:
            raw = p == expected[0]
            url = f"https://huggingface.co/datasets/{name}/{'raw' if raw else 'resolve'}/{rev}/{p}"
            b = client.read(url, n, not raw)
            checked(len(b) == n and digest(b) == h)
            save(path, b)
        b = read(path, n)
        checked(len(b) == n and digest(b) == h)
    return place / expected[0], place / expected[1], [place / p for p in expected[2:]]


def table(paths, names):
    rows = []
    for part in paths:
        with pq.ParquetFile(
            part,
            arrow_extensions_enabled=False,
            page_checksum_verification=True,
            thrift_string_size_limit=12000000,
            thrift_container_size_limit=200000,
            schema_depth_limit=36,
        ) as f:
            m = f.metadata
            checked(
                0 < m.num_rows <= 2000
                and 0 < m.num_columns <= 1400
                and 0 < m.num_row_groups <= 2048
            )
            checked(
                all(
                    not m.row_group(k).column(j).file_path
                    for k in range(m.num_row_groups)
                    for j in range(m.num_columns)
                )
            )
            t = f.read(columns=names, use_threads=False)
            checked(
                t.num_columns == len(names) and all(t[s].null_count == 0 for s in names)
            )
            rows += t.to_pylist()
    return sorted(rows, key=lambda r: r[FIELDS[0]])


def pointers(rows):
    lengths = Counter()
    total = 0
    for i, r in enumerate(rows):
        checked(r[FIELDS[0]] == i and r[FIELDS[2]] == total and r["length"] > 0)
        total += r["length"]
        checked(r[FIELDS[3]] == total)
        lengths[f"data/chunk-{r[FIELDS[4]]:03d}/file-{r[FIELDS[5]]:03d}.parquet"] += r[
            "length"
        ]
    return lengths


def row_count(path):
    with pq.ParquetFile(
        path,
        arrow_extensions_enabled=False,
        thrift_string_size_limit=12000000,
        thrift_container_size_limit=200000,
        schema_depth_limit=36,
    ) as f:
        m = f.metadata
        checked(
            m.num_rows == sum(m.row_group(i).num_rows for i in range(m.num_row_groups))
        )
        return m.num_rows


def masks(low, high, bottom, top):
    return {
        "all0": (bottom == 0) & (top == 0),
        "one0": (bottom == 0) | (top == 0),
        "contains": (bottom <= 0) & (top >= 0),
        "exclusive": ((bottom == 0) | (top == 0)) & ((low > 0) | (high < 0)),
    }


def compute(head, files, index, detail=None):
    ext = np.asarray([[q[s] for q in index] for s in STATS])
    checked(ext.shape == (4, head["episodes"], head["axes"]) and np.isfinite(ext).all())
    checked((ext[0] <= ext[1]).all() and (ext[2] <= ext[3]).all())
    stored = masks(*ext)
    measured = np.empty_like(ext, dtype=float)

    def inspect(i, ac, st, v):
        checked(len(st) == index[i]["length"])
        measured[:, i, :] = np.array(v)
        if detail is not None:
            detail(i, ac, st)

    data = check.scan(head, files, inspect)
    actual = masks(*measured)
    # Evaluate stored extrema, including errors, against ordered numeric data.
    bottom, top = measured[2:]
    shape = bottom.shape
    tally = np.zeros(shape, dtype=np.int64)
    length = tally.copy()
    changed = tally.copy()
    changes = tally.copy()
    for e, k, n, v, w, start, c, h, r, z in data["rows"]:
        tally[e, k] = v
        length[e, k] = w
        changed[e, k] = z
        changes[e, k] = r
    tests = {
        "whole": tally == np.asarray([r["length"] for r in index])[:, None],
        "1s": length >= head["fps"],
        "10s": length >= 10 * head["fps"],
        "30samples": length >= 30,
    }
    bad = measured != ext
    flat = bottom == top
    mismatch = Counter(
        datasets=1,
        pairs=tally.size,
        n=len(index),
        frames=head["frames"],
        extremaMismatch=int(bad.sum()),
        mismatchFields=int(bad.any(axis=0).sum()),
        positive=int((tally > 0).sum()),
        anyStaticChannel=int(flat.all(axis=0).sum()),
        fullSourceZero=int(actual["all0"].all(axis=0).sum()),
        commandVaries=int((tests["1s"] & (measured[0] != measured[1])).sum()),
        commandVariesOnZeros=int((tests["1s"] & (changed == 1)).sum()),
        commandVariesInRun=int((tests["1s"] & (changes == 1)).sum()),
        static=int(flat.sum()),
        staticNonzero=int((flat & (bottom != 0)).sum()),
        bothStatic=int((flat & (measured[0] == measured[1])).sum()),
        oneSample=int((length == 1).sum()),
        half=int(
            ((tally * 2) >= np.asarray([r["length"] for r in index])[:, None]).sum()
        ),
    )
    for key, v in tests.items():
        mismatch[key] = int(v.sum())
        mismatch["sources-" + key] = int(v.any())
    for key, v in stored.items():
        mismatch[key] = int(v.sum())
        mismatch[key + "-sources"] = int(v.any())
        mismatch[key + "-disagree"] = int((v != actual[key]).sum())
        for metric, mask in tests.items():
            mismatch[key + "-" + metric] = int((v & mask).sum())
    if not bad.any():
        checked(int(actual["exclusive"].sum()) == sum(data["leads"]))
    return data, mismatch


def case(place, download):
    info, meta, files = retrieve(place, download)
    head = check.parse(info.read_bytes())
    checked(
        json.loads(info.read_bytes())["features"]["action"]["names"][13]
        == "left_joint_6.pos"
    )
    idx = table([meta], FIELDS + STATS)
    checked(
        pointers(idx)
        == {str(p.relative_to(place).as_posix()): row_count(p) for p in files}
    )
    focus = set(range(669, 679)) | set(range(883, 912))
    region = {"reported": Counter(), "outside": Counter()}
    bounds = {g: [float("inf"), -float("inf")] for g in region}

    def detail(i, ac, st):
        y = st[:, 13].astype(float)
        a = ac[:, 13].astype(float)
        z = y == 0
        diff = np.abs(a - y)
        key = "reported" if i in focus else "outside"
        x = region[key]
        x.update(
            episodes=1,
            frames=len(y),
            state_zero=int(z.sum()),
            command_zero=int((a == 0).sum()),
            abs_diff_over_half=int((diff > 0.5).sum()),
            abs_diff_over_half_nonzero_state=int((diff[~z] > 0.5).sum()),
            half=int(z.sum() * 2 >= len(y)),
            action_varies=int(a.min() != a.max()),
        )
        x["absolute_sum"] += float(diff.sum())
        b = bounds[key]
        b[0], b[1] = min(b[0], float(a.min())), max(b[1], float(a.max()))

    data, comp = compute(head, files, idx, detail)
    checked(json.loads((BASE / "rows.json").read_bytes()) == data)
    target = {r[0]: r for r in data["rows"] if r[1] == 13}
    episodes = {q for q, r in target.items() if r[4] >= 300}
    checked(focus == episodes)
    for key, g in region.items():
        g["mean_abs_diff"] = round(g.pop("absolute_sum") / g["frames"], 8)
        g["action_range"] = bounds[key]
        rows = [r for q, r in target.items() if (q in focus) == (key == "reported")]
        g.update(
            whole=sum(r[2] == r[3] for r in rows),
            any_zero=len(rows),
            at_least_30=sum(r[4] >= 30 for r in rows),
            at_least_300=sum(r[4] >= 300 for r in rows),
        )
    shift = {
        str(t): sum(
            q + t in target and target[q + t][2] == target[q + t][3] for q in focus
        )
        for t in (0, 1, -1)
    }
    region["reported"]["minimum_longest_run"] = min(target[q][4] for q in focus)
    return dict(all=comp, left6=region, wholeAfterShiftingIndices=shift)


def selection(place):
    """Select by header/index/manifest only, before opening any frame file."""
    skip = Counter()
    picked = []
    jobs = {}
    for later in (False, True):
        listings, headers = inventory(place, later)
        for key, name, rev, _, _ in sources(later):
            obj = headers[key]
            a, s = (obj["features"][k] for k in check.VECTOR)
            frames = sorted(
                (e for e in listings[key] if e[0] == "d"), key=lambda e: e[3]
            )
            meta = [e for e in listings[key] if e[0] == "m"]
            for e in meta:
                payload(place, e)
            paths = [place / "blobs" / e[2] for e in meta]
            idx = table(paths, FIELDS)
            if (
                len(idx) != obj["total_episodes"]
                or sum(v["length"] for v in idx) != obj["total_frames"]
                or [r["episode_index"] for r in idx] != list(range(len(idx)))
            ):
                skip["inconsistent"] += 1
                continue
            names = a.get("names")
            if (
                a["shape"] != s["shape"]
                or names != s.get("names")
                or not isinstance(names, list)
                or not all(type(n) is str and n for n in names)
                or len(set(names)) != a["shape"][0]
            ):
                skip["axes"] += 1
                continue
            if any(z["dtype"] == "image" for z in obj["features"].values()):
                skip["inline"] += 1
                continue
            if sum(v[1] for v in frames) > 16 * MB:
                skip["large"] += 1
                continue
            head = check.parse((place / "heads" / (key + ".json")).read_bytes())
            checked(head["axes"] == 6 and 0 < len(frames) <= 2048)
            for e in frames:
                checked(e[2] and e[3] and 12 <= e[1] <= 16 * MB)
                jobs.setdefault(e[2], (name, rev, e))
            picked.append((later, head, paths, frames))
    checked(
        len(picked) == 147
        and len(jobs) == 1762
        and sum(v[2][1] for v in jobs.values()) == 268715932
    )
    return picked, skip, jobs


def extend(place, allow=False):
    picked, skips, jobs = selection(place)
    client = Public() if allow else None
    for h, (name, rev, e) in jobs.items():
        f = place / "blobs" / h
        if not f.exists() and client:
            b = client.read(
                f"https://huggingface.co/datasets/{name}/resolve/{rev}/{e[3]}",
                e[1],
                True,
            )
            checked(len(b) == e[1] and digest(b) == h and b[:4] == b[-4:] == b"PAR1")
            save(f, b)
        payload(place, e)
    total = Counter()
    later_counts = Counter()
    first = Counter()
    excluded = Counter()
    diffs = []
    repetitions = Counter()
    unique = Counter()
    for later, head, paths, files in picked:
        frame_paths = [place / "blobs" / e[2] for e in files]
        index = table(paths, FIELDS + STATS)
        via_index = pointers(index)
        via_files = {e[3]: row_count(p) for e, p in zip(files, frame_paths)}
        checked(len(via_files) == len(files))
        if via_files != via_index:
            # Do not guess whether unindexed rows or additional files belong.
            diff = sum(via_files.values()) - head["frames"]
            diffs.append(diff)
            excluded["datasets"] += 1
            excluded["partsOnlyInData"] += len(set(via_files) - set(via_index))
            excluded["partsOnlyInIndex"] += len(set(via_index) - set(via_files))
            excluded["differentCounts"] += sum(
                via_files[p] != via_index[p] for p in set(via_files) & set(via_index)
            )
            excluded["later"] += int(later)
            continue
        _, numbers = compute(head, frame_paths, index)
        total.update(numbers)
        (later_counts if later else first).update(numbers)
        # Sensitivity only. Equal file lists need not mean equal headers.
        sig = tuple(e[2] for e in files)
        repetitions[sig] += 1
        if repetitions[sig] == 1:
            unique.update(numbers)
    return dict(
        headerExclusions=skips,
        frameDisagreements=excluded,
        differences=sorted(diffs),
        all=total,
        earlier=first,
        later=later_counts,
        onePerOrderedFileDigestList=unique,
    )


def compact(counts):
    hits = counts["exclusive-1s"]
    return dict(
        hits=hits,
        flags=counts["exclusive"],
        datasets=counts["datasets"],
        missed=counts["1s"] - hits,
    )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path)
    p.add_argument(
        "--extension",
        action="store_true",
        help="Use the receipt study inputs and the separate 147 eligible snapshots instead of the folding case.",
    )
    p.add_argument(
        "--download",
        action="store_true",
        help="Allow public HTTPS requests. Up to 205 MB for the example or another 269 MB for the extension. Read study/README.md first.",
    )
    opts = p.parse_args()
    try:
        frozen()
        if opts.extension:
            checked(opts.directory.is_dir() and not opts.directory.is_symlink())
            checked(
                all(
                    not (opts.directory / k).is_symlink()
                    and (opts.directory / k).is_dir()
                    for k in ("heads", "trees", "blobs")
                )
            )
            record = extend(opts.directory, opts.download)
            checked(
                compact(record["all"])
                == json.loads((BASE / "comparison.json").read_bytes())
            )
            expected = "extension.json"
        else:
            record = case(opts.directory, opts.download)
            expected = "case.json"
        checked(record == json.loads((BASE / expected).read_bytes()))
        print(json.dumps(record, indent=2))
    except Exception as exc:
        raise SystemExit(
            f"Cannot verify this replay ({type(exc).__name__}). Check dependencies and complete pinned inputs."
        ) from None


if __name__ == "__main__":
    main()
