"""Recreate the paired review and acceptance-rule aggregates. Python 3.11+, stdlib."""

import argparse
import csv
from collections import Counter, defaultdict
from dataclasses import dataclass
import json
from io import StringIO
from pathlib import Path
from journal import ROOT, check, journals

LABELS = ["keep", "review", "discard"]
MODELS = {
    "pilot_opus": "claude-opus-4-8",
    "pilot_opus5": "claude-opus-5",
    "pilot_haiku": "claude-haiku-4-5",
    "full_opus5": "claude-opus-5",
}
RATES = (50, 60, 70, 80, 90)


@dataclass(frozen=True)
class Row:
    n: int
    label: str
    score: int
    task: str
    cameras: tuple
    samples: int


def load(path, fetch):
    tables = {}
    keys = {}
    audit = {}
    for name, lines in journals(path, fetch):
        if name == "review_worksheet":
            raw = list(lines)
            audit[name] = dict(
                rows=len(raw),
                withHumanVerdict=sum(bool(x["human_verdict"]) for x in raw),
                withHumanCompletion=sum(bool(x["human_completion"]) for x in raw),
            )
            continue
        seen = Counter()
        valid = {}
        failure = 0
        for x in lines:
            key = x["dataset"], x["episode"]
            check(type(key[0]) is str and type(key[1]) is int and key[1] >= 0)
            seen[key] += 1
            check(x["model"] == MODELS[name] and x["prompt_hash"] == "9b796de")
            if x["status"] == "failed":
                check(not x.get("judgment"))
                failure += 1
                continue
            check(x["status"] == "ok" and key not in valid, "Non-unique successful key")
            check(x["fps"] == 30 and x["max_image_dim"] == 512)
            n = x["num_frames"]
            j = x["judgment"]
            score, label = j["overall_score"], j["verdict"]
            check(type(n) is int and n > 0)
            check(type(score) is int and 1 <= score <= 10 and label in LABELS)
            valid[key] = Row(
                n, label, score, x["task"], tuple(x["cameras"]), x["num_timesteps"]
            )
        audit[name] = dict(
            attempts=seen.total(),
            keys=len(seen),
            records=len(valid),
            failedAttempts=failure,
            unresolved=len(seen) - len(valid),
            groups=len({d for d, i in valid}),
            frames=sum(v.n for v in valid.values()),
        )
        tables[name] = valid
        keys[name] = set(seen)
    a, b, c, f = (tables[k] for k in MODELS)
    check(keys["pilot_opus"] == keys["pilot_opus5"] == keys["pilot_haiku"])
    check(not (b.keys() & keys["full_opus5"]), "Check overlap before pooling")
    check(
        keys["pilot_opus5"] - b.keys() <= keys["full_opus5"],
        "Pilot failures without full attempt",
    )
    check(len(b) + len(keys["full_opus5"]) == 52507)
    return audit, a, b, c, f


def cells():
    return {v: {k: [0, 0] for k in LABELS} for v in LABELS}


def pairs(first, second, third=None, strict=True):
    common = first.keys() & second.keys()
    if third is not None:
        common &= third.keys()
    matched = {}
    count = cells()
    mismatches = 0
    for key in sorted(common):
        a, b = first[key], second[key]
        cluster = [a, b] + ([third[key]] if third else [])
        check(len({(x.n, x.task, x.cameras) for x in cluster}) == 1)
        if len({x.samples for x in cluster}) != 1:
            mismatches += 1
            if strict:
                continue
        hit = count[a.label][b.label]
        hit[0] += 1
        hit[1] += a.n
        matched[key] = (a, b)
    groups = Counter(d for d, i in matched)
    return dict(
        overlap=len(common),
        unequalSamples=mismatches,
        n=len(matched),
        sourceGroups=len(groups),
        atLeastFive=sum(n >= 5 for n in groups.values()),
        matrix=count,
    )


def summary(records, threshold):
    counts = Counter()
    for x in records.values():
        old = x.label == "keep"
        new = x.score >= threshold
        key = ("in" if old else "out") + ("In" if new else "Out")
        counts[key + "Episodes"] += 1
        counts[key + "Frames"] += x.n
    return dict(
        threshold=threshold,
        **{
            k + s: counts[k + s]
            for k in ("inIn", "inOut", "outIn", "outOut")
            for s in ("Episodes", "Frames")
        },
    )


def group(records):
    out = defaultdict(list)
    for (d, i), r in sorted(records.items()):
        out[d].append(r)
    return list(out.values())


def select(records, rule):
    return sum(
        r.n for r in records if (r.label == "keep" if rule == "keep" else r.score >= 7)
    ), sum(r.n for r in records)


def sign(accepted, total, rate):
    diff = 100 * accepted - rate * total
    return "P" if diff > 0 else "Z" if diff == 0 else "N"


def crossings(cohorts, policy, rate):
    c = Counter()
    for old, new in cohorts:
        s = sign(*old, rate) + sign(*new, rate)
        c[s + "Groups"] += 1
        c[s + "Frames"] += new[1]
    return dict(
        policy=policy,
        rate=rate,
        **{
            x + y + k: c[x + y + k]
            for x in "PZN"
            for y in "PZN"
            for k in ("Groups", "Frames")
        },
    )


def schedule(groups, rule, mode):
    for data in groups:
        if len(data) < 20:
            continue
        if mode == "last5":
            first, rest = data[-5:], data[:-5]
        elif mode == "first5":
            first, rest = data[:5], data[5:]
        else:
            first, rest = data[:10], data[10:]
        yield select(first, rule), select(rest, rule)


def decide(groups, rule, rate):
    count = Counter()
    for data in groups:
        if len(data) < 20:
            continue
        parts = [select(x, rule) for x in [data[:5], data[:10], data[10:]]]
        mark = "".join("Y" if sign(*v, rate) == "P" else "N" for v in parts)
        count[mark + "Groups"] += 1
        count[mark + "Frames"] += parts[2][1]
    return dict(
        rule=rule,
        rate=rate,
        **{
            a + b + d + k: count[a + b + d + k]
            for a in "YN"
            for b in "YN"
            for d in "YN"
            for k in ("Groups", "Frames")
        },
    )


def report(path, fetch=False):
    audit, a, b, c, f = load(path, fetch)
    result = {"audit": audit, "pilots": {}}
    for name, x, y, z, flag in [
        ("opus", a, b, None, True),
        ("opusAllOverlap", a, b, None, False),
        ("commonOpus", a, b, c, True),
        ("commonHaikuOld", c, a, b, True),
        ("commonHaikuNew", c, b, a, True),
        ("sameSamplesHaikuOld", c, a, None, True),
        ("sameSamplesHaikuNew", c, b, None, True),
    ]:
        result["pilots"][name] = pairs(x, y, z, flag)
    combined = f | b
    check(len(combined) == 52487)
    results = []
    for key, records in [("full", f), ("withPilot", combined)]:
        for t in range(5, 10):
            results.append(dict(scope=key, **summary(records, t)))
    matrix = []
    for name, rec in [("full", f), ("withPilot", combined)]:
        groups = group(rec)
        for split, minimum, maximum in [
            ("all", 5, 10**7),
            ("small", 5, 19),
            ("large", 20, 10**7),
        ]:
            cohorts = [
                (select(d, "keep"), select(d, "seven"))
                for d in groups
                if minimum <= len(d) <= maximum
            ]
            for rate in RATES:
                matrix.append(crossings(cohorts, name + "-" + split, rate))
    trial = []
    held = []
    groups = group(f)
    for rule in ("keep", "seven"):
        for mode in ("first5", "last5", "first10"):
            for rate in RATES:
                trial.append(
                    crossings(schedule(groups, rule, mode), rule + "-" + mode, rate)
                )
        for rate in RATES:
            held.append(decide(groups, rule, rate))
    return result, results, matrix, trial, held


def as_csv(data):
    text = StringIO()
    w = csv.DictWriter(text, list(data[0]), lineterminator="\n")
    w.writeheader()
    w.writerows(data)
    return text.getvalue()


def save(args):
    report_, results, matrix, trial, held = report(args.archive, args.fetch)
    bundle = {
        "pilots.json": json.dumps(report_, sort_keys=True, indent=2) + "\n",
        "comparisons.csv": as_csv(results),
        "decisions.csv": as_csv(matrix),
        "trials.csv": as_csv(trial),
        "held.csv": as_csv(held),
    }
    for name, content in bundle.items():
        p = ROOT / name
        if args.write:
            p.write_text(content, encoding="utf8", newline="\n")
        else:
            check(p.read_text(encoding="utf8") == content, "Mismatch in " + name)
        print(name, len(content), "written" if args.write else "verified")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("archive", type=Path)
    p.add_argument("--fetch", action="store_true")
    p.add_argument("--write", action="store_true")
    save(p.parse_args())
