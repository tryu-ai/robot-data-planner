"""Independent 14-float-per-frame validation. Saves only fingerprints."""

import argparse
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
import httpx
import pyarrow.compute as pc
import numpy as np
from read_slices import FIRST, REV, projected, dump

VERIFY = Path("motion-" + REV[:10])
KEYS = ["episode_index", "frame_index"]
JOINT = "observation.state.joint_position"
ACTION = "action.original"
COLS = KEYS + [JOINT, ACTION]


def arrays(tbl, vectors):
    a = []
    for feature in vectors:
        c = tbl[feature].combine_chunks()
        if c.null_count or not np.all(pc.list_value_length(c).to_numpy() == 7):
            raise ValueError("Unexpected vector length")
        raw = pc.list_flatten(c)
        if raw.null_count:
            raise ValueError("null nested value")
        nd = raw.to_numpy()
        if nd.dtype not in (np.float32, np.float64) or not np.all(np.isfinite(nd)):
            raise ValueError("Invalid vector")
        a.append(nd.reshape((-1, 7)).astype("<f4", copy=False))
    return a


def digests(table, expected):
    s, a = arrays(table, [JOINT, ACTION])
    e, f = (table[u].to_numpy() for u in KEYS)
    start = np.flatnonzero(f == 0)
    bounds = np.r_[start, len(f)]
    groups = []
    if start[0] != 0 or len(start) != len(expected):
        raise ValueError("Episode boundaries inconsistent")
    # Boundaries are derived from frame changes here, not from episode IDs.
    for (low, high), ref in zip(zip(start, bounds[1:]), expected):
        ep = int(e[low])
        if [ep, int(high - low)] != ref[:2] or not np.all(e[low:high] == ep):
            raise ValueError("Unexpected IDs")
        if not np.array_equal(f[low:high], np.arange(high - low)):
            raise ValueError("Unordered frames")
        groups.append(
            [
                ep,
                int(high - low),
                hashlib.sha256(s[low:high].tobytes()).hexdigest(),
                hashlib.sha256(a[low:high].tobytes()).hexdigest(),
            ]
        )
    return groups


def collect(client, k):
    name = "d%03d.json" % k
    path = VERIFY / name
    desc = json.loads((FIRST / name).read_bytes())
    file = desc["part"]["path"]
    if path.is_file() and json.loads(path.read_bytes())["part"]["path"] == file:
        return
    try:
        table, part = projected(client, file, COLS)
        if (
            part["rows"] != desc["part"]["rows"]
            or part["physical"] != desc["part"]["physical"]
        ):
            raise ValueError("Shape changed")
        data = digests(table, desc["records"])
        for name_ in (JOINT, ACTION):
            raw = pc.list_flatten(table[name_].combine_chunks()).to_numpy()
            rounded = raw.astype("<f4", copy=False)
            if not np.all(np.isfinite(rounded)):
                raise ValueError("Overflow")
            part[name_] = dict(
                bits=raw.itemsize * 8,
                rounded=int(np.count_nonzero(rounded != raw)),
                max_abs_error=float(np.max(np.abs(raw - rounded))),
            )
        dump(path, {"part": part, "records": data})
        return part["bytes"]
    except Exception as e:
        print(
            name,
            type(e).__name__,
            str(e)[:80] if isinstance(e, (ValueError, RuntimeError)) else "",
            flush=True,
        )
        return -1


def main():
    os.umask(0o077)
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--pilot", action="store_true")
    args = args.parse_args()
    if VERIFY.is_symlink() or FIRST.is_symlink():
        raise ValueError("Use a clean scratch directory")
    VERIFY.mkdir(exist_ok=True)
    files = [47, 86, 85, 155] if args.pilot else list(range(47, 156)) + list(range(47))
    total = failed = 0
    with (
        httpx.Client(timeout=50, follow_redirects=True) as client,
        ThreadPoolExecutor(3) as executor,
    ):
        for i, value in enumerate(executor.map(lambda k: collect(client, k), files), 1):
            if value is not None and value < 0:
                failed += 1
            else:
                total += value or 0
            if i % 10 == 0:
                print(
                    "processed", i, "transferred", total, "failures", failed, flush=True
                )
    print("finished", len(files), "transferred", total, "failures", failed)
    if failed:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
