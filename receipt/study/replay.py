# SPDX-License-Identifier: Apache-2.0
"""Reconstruct the aggregate tables locally without disclosing any individual outcome."""

from argparse import ArgumentParser
from collections import Counter
from itertools import combinations
from tempfile import TemporaryDirectory
import json
import subprocess

from sample import BASE, Path, group, checked, inventory, payload, read, digest


def cohorts(extra):
    return ["later"] if extra else ["reference", "query"]


def split(k, m):
    a, b = map(group, (k, m))
    return a if a == b else "cross"


def sizes(listings, headers, kind):
    files = {}
    for k, entries in listings.items():
        part = [v for v in entries if v[0] == kind]
        if part and all(n and h for _, n, h, p in part):
            files[k] = Counter((n, h) for _, n, h, p in part)
    outcome = {
        "complete": len(files),
        "fileReferences": sum(v.total() for v in files.values()),
    }
    for name in ["reference", "cross", "query"]:
        s = Counter(
            pairs=0, sameMultiset=0, matchingFiles=0, matchingBytes=0, equalHeaders=0
        )
        for a, b in combinations(files, 2):
            if split(a, b) != name:
                continue
            hits = files[a] & files[b]
            if not hits:
                continue
            s["pairs"] += 1
            s["sameMultiset"] += int(files[a] == files[b])
            s["matchingFiles"] += hits.total()
            s["matchingBytes"] += sum(n * copies for (n, h), copies in hits.items())
            s["equalHeaders"] += int(headers[a] == headers[b])
        outcome[name] = dict(s)
    return outcome


def verify_folder(cache, tag, files):
    with TemporaryDirectory() as d:
        root = Path(d) / "meta"
        root.mkdir()
        (root / "info.json").write_bytes(
            read(cache / "heads" / (tag + ".json"), 262144)
        )
        parts = 0
        for f in files:
            if f[0] != "m":
                continue
            target = Path(d) / f[3]
            target.parent.mkdir(parents=True, exist_ok=True)
            with target.open("xb") as ref:
                ref.write(payload(cache, f))
            parts += 1
        p = subprocess.run(
            ["node", str(BASE.parent / "check.cjs"), str(root)],
            capture_output=True,
            timeout=130,
        )
        checked(p.returncode in (0, 1) and not p.stderr)
        result = json.loads(p.stdout)
        checked(result["counts"]["parts"] == parts)
        checked(
            p.returncode == int(result["result"] == "review")
            and result["source"] == "input"
        )
        return result


def audit(cache):
    summary = {}
    for extra in [False, True]:
        listings, headers = inventory(cache, extra)
        if not extra:
            raw = {
                k: digest(read(cache / "heads" / (k + ".json"), 262144))
                for k in listings
            }
            summary["byFile"] = {
                name: sizes(listings, raw, kind)
                for name, kind in [("frameData", "d"), ("videos", "v")]
            }
        stats = {
            key: Counter(
                complete=0,
                aligned=0,
                countConflict=0,
                pointerOnly=0,
                otherReview=0,
                boundary=0,
            )
            for key in cohorts(extra)
        }
        for k, entries in listings.items():
            v = verify_folder(cache, k, entries)
            s = v["counts"]
            target = stats[group(k)]
            target["complete"] += 1
            for field in [
                "parts",
                "rows",
                "declaredEpisodes",
                "declaredFrames",
                "lengthSum",
                "repeatedIDs",
                "conflictingIDs",
                "reusedPositions",
                "missingPositions",
                "outsidePositions",
                "wrongPartPointers",
                "absentPartPointers",
            ]:
                target[field] += s[field]
            if not v["review"]:
                label = "aligned"
            elif v["review"] == ["pointer"]:
                label = "pointerOnly"
            elif {"ids", "frames", "overlap"} <= set(v["review"]):
                label = "countConflict"
            else:
                label = "otherReview"
            target[label] += 1
            target["boundary"] += int(v["orderedBoundary"] is not None)
        summary.update(stats)
    return summary


def main():
    p = ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path)
    p.add_argument(
        "--deep",
        action="store_true",
        help="Also compare ordered numeric sequences with PyArrow.",
    )
    args = p.parse_args()
    report = audit(args.directory)
    expected = json.loads((BASE / "counts.json").read_bytes())
    checked(expected["index"] == report)
    print("Local CLI matched the three cohorts and both file inventories.")
    if args.deep:
        from compare import compare

        result = compare(args.directory)
        checked(expected["sequences"] == result)
        print("Metadata screen, ordered numeric matches and controls verified.")


if __name__ == "__main__":
    main()
