"""Enumerate all candidate starts. Optimize independently by prefix DP, without run-level formulas."""

from __future__ import annotations
import argparse
import csv
import hashlib
import io
import itertools
import json
import math
from pathlib import Path

HERE = Path(__file__).resolve().parent
MODES = ("any", "same", "left", "right", "both")
SIZES = (1, 15, 30, 45, 60)
NEG = -(10**8)


def read_data():
    payload = (HERE / "steps.json").read_bytes()
    if (
        hashlib.sha256(payload).hexdigest()
        != "85b07053de82dcdf3dab52f2c0939ea47ce378850ed78f0110961278786ca4d4"
    ):
        raise ValueError("unexpected input")
    return json.loads(payload)


def eligible(seq, mode):
    if mode == "any":
        return "0" not in seq
    if mode == "both":
        return all(x == "3" for x in seq)
    if mode == "left":
        return all(x in "13" for x in seq)
    if mode == "right":
        return all(x in "23" for x in seq)
    if mode == "same":
        return eligible(seq, "left") or eligible(seq, "right")
    raise ValueError(mode)


def table(seq, w, mode):
    """Count all starts even when they overlap. Optimize the number of disjoint selections separately."""
    n = len(seq)
    g = sum(eligible(x, mode) for x in seq)
    starts = [eligible(seq[i : i + w], mode) for i in range(n - w + 1)]
    M = sum(starts[::w])
    # For a fixed count of selected clips, maximize the number of old grid clips kept.
    # best[t][j] considers exactly j disjoint selections entirely within frames [0,t).
    if w == 1:
        budget = {0: g}
    else:
        best = [[0] + [NEG] * (n // w) for _ in range(n + 1)]
        for t in range(1, n + 1):
            best[t] = best[t - 1].copy()
            if t < w or not starts[t - w]:
                continue
            reward = int(t % w == 0)
            for j in range(1, t // w + 1):
                best[t][j] = max(best[t][j], best[t - w][j - 1] + reward)
        budget = {}
        for j, h in enumerate(best[n]):
            if h >= 0:
                budget[M - h] = max(j, budget.get(M - h, -1))
    # Longest run uses counters, including two counters for same-hand windows.
    longest = c = d = 0
    for x in seq:
        c = c + 1 if eligible(x, "left" if mode == "same" else mode) else 0
        d = d + 1 if mode == "same" and eligible(x, "right") else 0
        longest = max(longest, c, d)
    metrics = dict(
        frames=n,
        flagged_good=g,
        starts=len(starts),
        eligible=sum(starts),
        too_short=int(n < w),
        lost_step=int(n >= w and not any(starts)),
        mixed=int(0 < sum(starts) < len(starts)),
        grid_slots=n // w,
        grid_pass=M,
        keep_grid=budget[0],
        max_clips=max(budget.values()),
        min_retired=min(k for k, t in budget.items() if t == max(budget.values())),
    )
    if mode != "same":
        # Among all orderings of a single binary mask with its counts held fixed.
        metrics.update(
            min_starts=max(0, g - (1 + n - g) * (w - 1)),
            max_starts=max(0, g - w + 1),
            shuffled_expected=(len(starts) * math.comb(g, w) / math.comb(n, w))
            if n >= w
            else 0,
        )
    return metrics, longest, budget


def totals(rows):
    return {
        k: round(math.fsum(r[k] for r in rows), 8)
        if k == "shuffled_expected"
        else sum(r[k] for r in rows)
        for k in rows[0]
    }


def merge(dp, other):
    out = {}
    for i, u in dp.items():
        for j, v in other.items():
            if i + j not in out or u + v > out[i + j]:
                out[i + j] = u + v
    top = -1
    front = {}
    for i, j in sorted(out.items()):
        if j > top:
            front[i] = j
            top = j
    return front


def rows_text(data):
    stream = io.StringIO()
    w = csv.DictWriter(stream, fieldnames=list(data[0]), lineterminator="\n")
    w.writeheader()
    w.writerows(data)
    return stream.getvalue()


def artifacts():
    data = read_data()
    main = []
    curves = []
    comparison = []
    for mask, mode, w in itertools.product(("mask", "direct"), MODES, SIZES):
        if mask == "direct" and mode not in ("any", "both"):
            continue
        compact = dict(column=mask, rule=mode, width=w)
        summary = []
        dp = {0: 0}
        for item in data:
            row, longest, costs = table(item[mask], w, mode)
            summary.append(row)
            if mask == "mask" and mode == "any" and w == 30:
                main.append(
                    dict(step=item["id"], source=item["group"], longest=longest, **row)
                )
            dp = merge(dp, costs)
        total = totals(summary)
        if (dp[0], max(dp), max(dp.values())) != (
            total["keep_grid"],
            total["min_retired"],
            total["max_clips"],
        ):
            raise ValueError("independent steps should add")
        comparison.append({**compact, **total})
        for m in ("min_starts", "max_starts", "shuffled_expected"):
            comparison[-1].setdefault(m, "")
        for retire, clips in dp.items():
            curves.append(dict(**compact, retired=retire, clips=clips))
    group = []
    fields = set(("source", "step", "longest"))
    for name in sorted({r["source"] for r in main}):
        for relation in ("only", "without"):
            selected = [
                {k: v for k, v in r.items() if k not in fields}
                for r in main
                if (r["source"] == name) == (relation == "only")
            ]
            group.append(
                dict(
                    group=name, select=relation, steps=len(selected), **totals(selected)
                )
            )
    return {
        "counts.csv": rows_text(comparison),
        "frontier.csv": rows_text(curves),
        "primary.csv": rows_text(main),
        "groups.csv": rows_text(group),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--new",
        type=Path,
        help="New directory for all four tables. Default is to compare with the published files.",
    )
    args = parser.parse_args()
    tables = artifacts()
    if args.new:
        args.new.mkdir()
    for name, s in tables.items():
        if args.new:
            (args.new / name).write_bytes(s.encode("utf8"))
        elif (HERE / name).read_text(encoding="utf-8") != s:
            raise ValueError("recount differs: " + name)
        print(name, len(s.splitlines()) - 1)


if __name__ == "__main__":
    main()
