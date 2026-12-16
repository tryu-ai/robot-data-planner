"""Fresh-process NumPy queue experiment. Run from a full checkout."""
# SPDX-License-Identifier: Apache-2.0
import csv
import hashlib
import json
from pathlib import Path
import statistics
import subprocess
import sys

HERE = Path(__file__).resolve().parent
KINDS = ("last", "sibling", "windows")
WAYS = ("view", "contiguous", "copy")


def one(case, way):
    import gc
    import platform
    import resource
    import numpy as np
    import psutil
    sys.path.insert(0, str(HERE.parents[1]))
    from framehold import measure

    proc = psutil.Process()
    sample = lambda: proc.memory_info().rss
    peak = lambda: resource.getrusage(resource.RUSAGE_SELF).ru_maxrss * (
        1 if sys.platform == "darwin" else 1024
    )

    def put(x):
        if way == "view":
            return x
        if way == "contiguous":
            return np.ascontiguousarray(x)
        return x.copy(order="C")

    def fill():
        a, b = [], []
        for i in range(12):
            if case == "windows":
                data = np.empty((64, 48, 64, 3), dtype=np.uint8)
                for j, frame in enumerate(data):
                    frame.fill((i * 67 + j) % 256)
                for j in range(57):
                    a.append(put(data[j:j + 8]))
            else:
                data = np.empty((192, 128, 192, 3), dtype=np.uint8)
                for j, frame in enumerate(data):
                    frame.fill((i * 17 + j) % 256)
                a.append(put(data[i]))
                if case == "sibling":
                    b.append(data[i + 1])
        return a, b

    gc.collect()
    baseline = sample()
    a, b = fill()
    gc.collect()
    resident, maximum = sample(), peak()
    probe = measure(a, b)
    assert probe.a_skipped + probe.b_skipped == 0
    assert all(x.flags.c_contiguous for x in a + b)
    hasher = hashlib.sha256()
    for group in (a, b):
        for x in group:
            hasher.update(str((x.shape, x.dtype)).encode("ascii"))
            hasher.update(x)
        hasher.update(b".")
    return dict(case=case, policy=way, count=len(a), other_count=len(b),
                item_bytes=probe.a_logical, other_bytes=probe.b_logical,
                backing=probe.a_held, shared=probe.shared,
                other_backing=probe.b_held, union_bytes=probe.combined,
                rss_base=baseline, rss_live=resident, peak_bytes=maximum,
                digest=hasher.hexdigest(), numpy=np.__version__, psutil=psutil.__version__,
                platform=platform.system(), arch=platform.machine(), python=platform.python_version())


def run(folder):
    rows, summary = [], {}
    for case in KINDS:
        for r in range(3):
            for way in WAYS[r:] + WAYS[:r]:
                row = json.loads(subprocess.check_output(
                    [sys.executable, "-B", str(Path(__file__).resolve()), "--one", case, way]))
                rows.append(dict(run=r + 1, **row))
        match = [x for x in rows if x["case"] == case]
        assert len({x["digest"] for x in match}) == 1
        cell = summary[case] = {}
        for way in WAYS:
            results = [x for x in match if x["policy"] == way]
            assert len({x["union_bytes"] for x in results}) == 1
            cell[way] = dict(union=results[0]["union_bytes"],
                             resident_delta=statistics.median(
                                 x["rss_live"] - x["rss_base"] for x in results))
        source = next(x for x in match if x["policy"] == "view")
        assert cell["view"]["union"] == cell["contiguous"]["union"]
        assert cell["copy"]["union"] == source["item_bytes"] + source["other_backing"]
    folder.mkdir(parents=True, exist_ok=True)
    with (folder / "ram.csv").open("w", newline="") as out:
        writer = csv.DictWriter(out, list(rows[0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    (folder / "ram.json").write_text(json.dumps(summary, indent=2) + "\n")
    print(json.dumps(summary))


if __name__ == "__main__":
    if sys.argv[1:2] == ["--one"] and len(sys.argv) == 4:
        assert sys.argv[2] in KINDS and sys.argv[3] in WAYS
        print(json.dumps(one(*sys.argv[2:])))
    elif len(sys.argv) == 2:
        run(Path(sys.argv[1]))
    else:
        raise SystemExit("python ram.py OUTPUT_DIRECTORY")
