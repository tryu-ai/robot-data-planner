"""Direct comparison of aligned seven-column rows. No fingerprint matching."""

import argparse
import hashlib
from pathlib import Path
from collections import Counter
import json

import numpy as np
import pyarrow.parquet as pq
import pyarrow.compute as pc

JOINT = "observation.state.joint_position"
ACTION = "action.original"
SCALARS = ["episode_index", "frame_index", "timestamp", "task_index", "index"]
LO = 52973
DELTA = 41
N = 42644
NFRAMES = 12365088


def blocks(source, a, b, first):
    for k in range(a, b):
        pf = pq.ParquetFile(source / f"data/chunk-000/file-{k:03d}.parquet")
        for rb in pf.iter_batches(batch_size=32768, columns=SCALARS + [JOINT, ACTION]):
            val = {key: rb[key].to_numpy(zero_copy_only=False) for key in SCALARS}
            for key in [JOINT, ACTION]:
                assert np.all(pc.list_value_length(rb[key]).to_numpy() == 7)
                val[key] = pc.list_flatten(rb[key]).to_numpy().reshape(len(rb), 7)
            assert all(np.all(np.isfinite(arr)) for arr in val.values())
            lo = int(np.searchsorted(val["episode_index"], first))
            if lo < len(rb):
                yield {k: v[lo:] for k, v in val.items()}


def pairs(a, b):
    x = next(a, None)
    y = next(b, None)
    while x is not None and y is not None:
        n = min(len(x["index"]), len(y["index"]))
        assert n > 0
        yield {k: v[:n] for k, v in x.items()}, {k: v[:n] for k, v in y.items()}

        def step(data, stream):
            if len(data["index"]) == n:
                return next(stream, None)
            return {k: v[n:] for k, v in data.items()}

        x = step(x, a)
        y = step(y, b)
    assert x is y is None


def run(source):
    inventory = json.loads((source / "projection.json").read_bytes())
    assert len(inventory["parts"]) == 163
    for item in inventory["parts"]:
        assert (
            hashlib.sha256((source / item["path"]).read_bytes()).hexdigest()
            == item["local_sha256"]
        )
    info = json.loads((source / "meta/info.json").read_bytes())
    real = np.arange(info["total_episodes"])
    start, stop = [], []
    for p in sorted((source / "meta/episodes").glob("*/*.parquet")):
        tab = pq.read_table(p)
        assert (
            tab["episode_index"].to_pylist()
            == real[len(start) : len(start) + len(tab)].tolist()
        )
        start.extend(tab["dataset_from_index"].to_pylist())
        stop.extend(tab["dataset_to_index"].to_pylist())
    assert len(stop) == len(real) and stop[:-1] == start[1:]
    first = start[LO + DELTA]
    ends = np.array(stop)
    hits = Counter()
    fail = {}
    lag = Counter()
    n = 0
    ends_seen = []
    begin = None
    mismatch = np.zeros(N, dtype=bool)
    reference = blocks(source, 47, 86, LO + DELTA)
    extra = blocks(source, 86, 156, LO)
    for x, y in pairs(reference, extra):
        m = len(x["index"])
        assert np.array_equal(x["index"], np.arange(first + n, first + n + m))
        if n == 0:
            begin = int(y["index"][0])
        assert np.array_equal(y["index"], np.arange(begin + n, begin + n + m))
        assert np.array_equal(x["episode_index"], y["episode_index"] + DELTA)
        i = y["episode_index"] - LO
        assert i.min() >= 0 and i.max() < N
        t = x["frame_index"]
        assert np.array_equal(t, y["frame_index"])
        ends_seen.extend(i[t == 0].tolist())

        def count(col, passed):
            assert passed.shape == (m,)
            hits[col] += int(passed.sum())
            fail.setdefault(col, np.zeros(N, dtype=bool))[i[~passed]] = True

        for key in [JOINT, ACTION, "timestamp"]:
            v, w = x[key], y[key]
            same = (v == w) & (np.signbit(v) == np.signbit(w))
            count(key, same.reshape(m, -1).all(axis=1))
        count("same_task_index", x["task_index"] == y["task_index"])
        count("same_absolute_index", x["index"] == y["index"])
        for group, data in [("indexed", x), ("extra", y)]:
            count(
                group + "_task_in_range",
                (data["task_index"] >= 0) & (data["task_index"] < info["total_tasks"]),
            )
        contained = (y["index"] >= 0) & (y["index"] < info["total_frames"])
        count("extra_index_in_indexed_range", contained)
        original = np.searchsorted(ends, y["index"], side="right")
        count(
            "extra_index_points_to_same_id",
            contained & (original == y["episode_index"]),
        )
        count(
            "extra_index_points_to_matching_id",
            contained & (original == x["episode_index"]),
        )
        differences, counts = np.unique(x["index"] - y["index"], return_counts=True)
        lag.update(dict(zip(map(int, differences), map(int, counts))))
        mismatch[i[x["task_index"] != y["task_index"]]] = True
        n += m
    assert n == NFRAMES and ends_seen == list(range(N))
    assert np.array_equal(mismatch, fail["same_task_index"])
    same_motion = ~(fail[JOINT] | fail[ACTION])
    with_context = same_motion & ~(fail["same_task_index"] | fail["timestamp"])
    return dict(
        revision=inventory["revision"],
        n_ids=N,
        n_frames=n,
        all_positions_and_actions=int(same_motion.sum()),
        also_timestamp_and_task_index=int(with_context.sum()),
        extra_global_index_inclusive=[begin, begin + n - 1],
        indexed_match_global_index_inclusive=[first, first + n - 1],
        absolute_index_differences=dict(lag.most_common(6)),
        conditions={
            k: dict(frames=v, whole_runs=int((~fail[k]).sum())) for k, v in hits.items()
        },
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("projection", type=Path)
    p.add_argument("--save", type=Path)
    a = p.parse_args()
    out = run(a.projection)
    print(json.dumps(out, indent=2))
    if a.save:
        with a.save.open("x") as h:
            json.dump(out, h, indent=2)
