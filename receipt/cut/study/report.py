# SPDX-License-Identifier: Apache-2.0
"""Audit the four archived CSV ledgers. No FFmpeg, downloads or external packages."""

from collections import Counter, defaultdict
from pathlib import Path
from hashlib import sha256
import csv
import json
import re

D = Path(__file__).resolve().parent
if not __debug__:
    raise RuntimeError("Run without -O")


def table(name):
    with (D / name).open(encoding="utf8", newline="") as f:
        return list(csv.DictReader(f))


def key(r):
    return r["source"], int(r["id"])


def flag(s):
    assert s.lower() in {"true", "false"}
    return s.lower() == "true"


def index(rows):
    value = {key(r): r for r in rows}
    assert len(value) == len(rows)
    return value


def check():
    assert (
        sha256((D / "study-plan.md").read_bytes()).hexdigest()
        == (D / "plan.sha256").read_text().split()[1]
    )
    cameras = table("cameras.csv")
    synth = table("synthetic.csv")
    verify = index(table("references.csv"))
    matched = index(table("positions.csv"))
    synthetic = [r for r in synth if r["method"] == "copy"]
    controls = [r for r in synth if r["method"] == "control"]
    assert (len(cameras), len(synthetic), len(controls), len(synth), len(verify)) == (
        102,
        720,
        60,
        780,
        662,
    )
    assert index(cameras + synthetic).keys() == matched.keys()
    assert len(index(controls)) == 60 and all(
        flag(r["whole_ok"]) and flag(r["aligned_pts"]) for r in controls
    )
    assert len({r["source"] for r in synthetic}) == 12
    assert all(
        not r["error"]
        and flag(r["on_grid"])
        and re.fullmatch("[0-9a-f]{64}", r["clip_sha"])
        and flag(r["whole_ok"]) == (r["clip_sha"] == r["expected_sha"])
        for r in cameras + synth
    )
    results = {}
    frames = 0
    for group, rows in (("camera", cameras), ("synthetic", synthetic)):
        stats = Counter()
        locations = defaultdict(list)
        for r in rows:
            idx = key(r)
            p = matched[idx]
            start, n = int(r["start"]), int(r["length"])
            head, tail = int(p["prefix_frames"]), int(p["suffix_frames"])
            count = int(p["clip_frames"])
            assert min(head, tail) >= 0 and head == int(p["expected_at"])
            assert (
                count == int(r["actual"]) == int(p["packet_count"]) == head + n + tail
            )
            frames += count
            assert int(p["decoded_first"]) == int(p["shown_first"]) == start - head
            assert flag(r["prefix_ok"]) == flag(r["first_ok"]) == (head == 0)
            assert flag(p["whole_equal"]) == flag(r["whole_ok"]) == (count == n)
            assert flag(r["aligned_pts"]) == flag(p["clock_equal"])
            status = (
                "extra_both"
                if head and tail
                else "extra_head"
                if head
                else "extra_tail"
                if tail
                else "exact"
            )
            assert p["condition"] == status
            stats[status] += 1
            stats["first_ok"] += flag(r["first_ok"])
            stats["clock_ok"] += flag(r["aligned_pts"])
            stats["repeated_first"] += int(r["first_matches"]) > 1
            locations[int(r["id"])].append((head, tail))
            if status == "exact":
                assert idx not in verify
            else:
                q = verify[idx]
                assert (
                    int(q["at"]) == head
                    and int(q["frames"]) == n
                    and flag(q["decoded_match"])
                    and flag(q["clock_match"])
                )
                stats["reference_frames"] += n
                stats["input_bytes"] += int(q["before_bytes"])
                stats["reference_bytes"] += int(q["after_bytes"])
        if group == "camera":
            assert set(locations) == set(range(36)) | set(range(1678, 1693))
            assert all(v in ([(0, 0)] * 2, [(1, 0)] * 2) for v in locations.values())
            stats["paired_early_ids"] = sorted(
                k for k, v in locations.items() if v[0][0]
            )
            assert len(stats["paired_early_ids"]) == 23 and stats["clock_ok"] == 102
        else:
            assert set(locations) == set(range(60)) and all(
                len(v) == 12 for v in locations.values()
            )
            assert [
                stats[c] for c in ["extra_head", "extra_both", "extra_tail", "exact"]
            ] == [316, 285, 15, 104]
        stats["byte_ratio"] = round(stats["reference_bytes"] / stats["input_bytes"], 4)
        results[group] = dict(stats)
    assert frames == 54532
    return {**results, "controls": len(controls), "presentation_positions": frames}


if __name__ == "__main__":
    print(json.dumps(check(), indent=2))
