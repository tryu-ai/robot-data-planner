"""Verify all derived tables against the published observations."""
# SPDX-License-Identifier: Apache-2.0
from pathlib import Path
from hashlib import sha256
import csv
import json
import statistics

ROOT = Path(__file__).resolve().parents[1]
D = ROOT / "study"


def rows(name):
    with (D / name).open(encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def data(name):
    return json.loads((D / name).read_bytes())


assert sha256((D / "design.md").read_bytes()).hexdigest() == (D / "design.sha256").read_text().split()[0]
info = data("field.json")
a, b = info["peak_GiB"]
assert (round(a - b, 1), round(100 * (a - b) / a, 1)) == (24.7, 40.2)
assert info["training_steps"] == 400
assert [p[0] for p in info["points"]] == [250, 1250, 2750, 4250]
for p in info["points"]:
    assert len(p) == 5 and all(0 <= low <= high <= 21 for low, high in p[1:])
assert info["points"][0][1][1] < info["points"][0][2][0]
assert info["points"][-1][1][0] > info["points"][-1][2][1]

ram = rows("ram.csv")
summary = data("ram.json")
assert len(ram) == 27
want = {
    "last": (162 * 2**20, 12 * 73728),
    "sibling": (162 * 2**20, 162 * 2**20 + 12 * 73728),
    "windows": (12 * 64 * 48 * 64 * 3, 12 * 57 * 8 * 48 * 64 * 3),
}
for case, (view, copy) in want.items():
    seen = [r for r in ram if r["case"] == case]
    assert len({r["digest"] for r in seen}) == 1
    for policy in ["view", "contiguous", "copy"]:
        group = [r for r in seen if r["policy"] == policy]
        assert [q["run"] for q in group] == ["1", "2", "3"]
        size = copy if policy == "copy" else view
        for row in group:
            assert size == int(row["union_bytes"])
            assert int(row["backing"]) + int(row["other_backing"]) - int(row["shared"]) == size
        med = statistics.median(int(r["rss_live"]) - int(r["rss_base"]) for r in group)
        assert summary[case][policy] == dict(union=size, resident_delta=med)
assert summary["last"]["copy"]["resident_delta"] / 2**20 == 27.375
assert summary["last"]["view"]["resident_delta"] / 2**20 == 162.203125

all_rows = [r for v in ("2.8.0", "2.9.0", "2.15.0") for r in rows("export-" + v + ".csv")]
assert len(all_rows) == len({(r["case"], r["grouping"], r["method"], r["torch"]) for r in all_rows}) == 81
assert sum(int(r["calls"]) for r in all_rows) == 1926
for name, count, base, logical in (("single", 1, 128, 1), ("rows", 128, 128, 1), ("windows", 57, 64, 8)):
    subset = [r for r in all_rows if r["case"] == name]
    assert len(subset) == 27 and len({r["digest"] for r in subset}) == 1
    for row in subset:
        n = int(row["tensors"])
        assert n == count
        files = dict(one=n, eight=(n + 7) // 8, all=1)[row["grouping"]]
        assert files == int(row["calls"])
        clone = row["method"] == "copy"
        assert int(row["storages"]) == (n if clone else files)
        expected = 4096 * (n * logical if clone else files * base)
        assert int(row["total"]) > int(row["payload"]) == expected
totals = {(r["grouping"], r["method"]): int(r["total"]) for r in all_rows
          if r["torch"] == "2.15.0" and r["case"] == "rows"}
assert (totals["one", "view"], totals["one", "copy"], totals["all", "view"]) == (67310720, 726144, 533673)
assert data("numpy.json") == {"logical": 4096, "npy": 4224}
print("4 external checkpoints, 27 memory trials, 81 serialization comparisons, 1,926 round trips")
