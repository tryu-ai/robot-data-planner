"""A second key includes the whole task-index sequence. Keeps no task text."""

import argparse
from pathlib import Path
from collections import Counter
import numpy as np
import io
import json
import hashlib
import httpx
import pyarrow.parquet as pq
from read_slices import BASE, REV, FIRST, get
from evaluate import compare, motion, VERIFY, table, controls


def vocab():
    with httpx.Client(timeout=50, follow_redirects=True) as client:
        raw = get(client, BASE + "meta/tasks.parquet")
    t = pq.read_table(io.BytesIO(raw))
    labels = t["__index_level_0__"]
    assert len(t) == 49630 and not labels.null_count and len(labels.unique()) == len(t)
    assert np.array_equal(t["task_index"].to_numpy(), np.arange(len(t)))
    return dict(
        count=len(t),
        per_row_index=True,
        distinct_labels=len(labels.unique()),
        sha256=hashlib.sha256(raw).hexdigest(),
    )


def extended(folder):
    _, _, _, indexed, other = compare(FIRST)
    a, b, _ = motion(VERIFY, indexed, other)
    c, d = {}, {}
    varies = [0, 0]
    for k in range(156):
        p = folder / f"data/chunk-000/file-{k:03d}.parquet"
        raw = pq.read_table(p, columns=["episode_index", "frame_index", "task_index"])
        ep = raw["episode_index"].to_numpy()
        tasks = raw["task_index"].to_numpy()
        assert tasks.min() >= 0 and tasks.max() < 49630
        cut = np.r_[np.flatnonzero(raw["frame_index"].to_numpy() == 0), len(raw)]
        assert cut[0] == 0
        old, new = (a, c) if k < 86 else (b, d)
        for lo, hi in zip(cut, cut[1:]):
            i = int(ep[lo])
            assert i not in new and np.all(ep[lo:hi] == i) and old[i][0] == hi - lo
            s = tasks[lo:hi]
            varies[int(k >= 86)] += int(not np.all(s == s[0]))
            new[i] = (
                *old[i],
                hashlib.sha256(s.astype("<i8", copy=False).tobytes()).digest(),
            )
    assert c.keys() == a.keys() and d.keys() == b.keys()
    return a, b, c, d, varies


def run(folder):
    meta = vocab()
    a, b, c, d, changes = extended(folder)
    by_episode = Counter(c[i + 41] == v for i, v in d.items())
    assert by_episode[True] == 20021
    freq = Counter(c.values())
    return dict(
        revision=REV,
        vocabulary=meta,
        with_task_changes=changes,
        field="task_index",
        offset=41,
        checks=controls(c, d, 41),
        indexed_repeated_keys=sum(int(i > 1) for i in Counter(c.values()).values()),
        extra_runs_matching_any_indexed=sum(freq[k] > 0 for k in d.values()),
        exact_task_and_motion_pairs=sum(freq[k] for k in d.values()),
        splits=table(c, d),
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("projection", type=Path)
    p.add_argument("--save", type=Path)
    a = p.parse_args()
    res = run(a.projection)
    if a.save:
        with a.save.open("x") as f:
            json.dump(res, f, indent=2)
    del res["splits"]["random"]
    print(json.dumps(res, indent=1))
