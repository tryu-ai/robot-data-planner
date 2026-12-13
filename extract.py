"""Recreate the aggregate inventory from the published NVIDIA metadata only."""

import argparse
from collections import Counter, defaultdict
import csv
from datetime import date
import hashlib
import io
import json
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory
import pyarrow.parquet as pq

D = Path(__file__).resolve().parent
REV = "5c11a20accb11497270a5247a7f1e66ad04c956c"
BASE = "https://huggingface.co/datasets/nvidia/Cosmos3-DROID/resolve/" + REV + "/"
EXPECTED = {"success": (57639, 18691281), "failure": (14268, 3721431)}


def check(condition, msg):
    if not condition:
        raise ValueError(msg)


def validate(f, x):
    check(f.stat().st_size == x["bytes"], "Unexpected size")
    with f.open("rb") as stream:
        h = hashlib.file_digest(stream, "sha256").hexdigest()
    check(h == x["sha256"], "Unexpected checksum")


def sources(cache, fetch):
    check(not cache.resolve().is_relative_to(D), "Keep cache outside repository")
    listing = json.loads((D / "sources.json").read_text())
    check(len(listing) == 8, "Unexpected source count")
    data = defaultdict(list)
    for row in listing:
        name = row["path"]
        check(
            re.fullmatch(
                r"(success|failure)/meta/(info\.json|episodes/chunk-000/file-00[0-4]\.parquet)",
                name,
            ),
            "Unexpected key",
        )
        f = cache / name
        check(f.resolve().is_relative_to(cache.resolve()), "Unexpected path")
        if fetch and not f.exists():
            f.parent.mkdir(parents=True, exist_ok=True)
            with TemporaryDirectory(dir=f.parent) as tmp:
                x = Path(tmp) / "fresh"
                p = subprocess.run(
                    [
                        "curl",
                        "--silent",
                        "--fail",
                        "--location",
                        "--proto",
                        "=https",
                        "--proto-redir",
                        "=https",
                        "--max-time",
                        "180",
                        "--max-filesize",
                        str(row["bytes"] + 1),
                        "--retry",
                        "2",
                        "--output",
                        str(x),
                        BASE + name,
                    ],
                    capture_output=True,
                    timeout=600,
                )
                check(p.returncode == 0, "Retrieval failed " + name)
                validate(x, row)
                x.replace(f)
        validate(f, row)
        data[name.split("/")[0]].append(f)
    return data


def collect(data):
    counts = defaultdict(Counter)
    keys = set()
    for outcome, (n, total) in EXPECTED.items():
        fs = data[outcome]
        (info,) = [p for p in fs if p.suffix == ".json"]
        meta = json.loads(info.read_bytes())
        check(
            (meta["total_episodes"], meta["total_frames"], meta["fps"])
            == (n, total, 15),
            "Dataset description changed",
        )
        seen = set()
        frames = 0
        for f in sorted(fs):
            if f.suffix != ".parquet":
                continue
            reader = pq.ParquetFile(f)
            for batch in reader.iter_batches(
                batch_size=2048, columns=["episode_index", "episode_id", "length"]
            ):
                for record in batch.to_pylist():
                    idx, key, length = (
                        record["episode_index"],
                        record["episode_id"],
                        record["length"],
                    )
                    check(idx not in seen and key not in keys, "Repeated key")
                    seen.add(idx)
                    keys.add(key)
                    check(type(length) is int and length > 0, "Invalid length")
                    bits = key.split("/")
                    check(
                        len(bits) == 4 and all(bits) and bits[1] == outcome,
                        "Unexpected key shape",
                    )
                    group, day = bits[0], bits[2]
                    check(
                        date.fromisoformat(day).isoformat() == day,
                        "Invalid calendar day",
                    )
                    entry = counts[group, day]
                    entry[outcome + "_episodes"] += 1
                    entry[outcome + "_frames"] += length
                    frames += length
        check(seen == set(range(n)) and frames == total, "Counts do not match")
        print(outcome, n, frames, flush=True)
    return counts


def format_csv(counts):
    stream = io.StringIO()
    w = csv.writer(stream, lineterminator="\n")
    names = ["success_episodes", "failure_episodes", "success_frames", "failure_frames"]
    w.writerow(["origin", "day"] + names)
    left = {v: f"S{i:02}" for i, v in enumerate(sorted({k[0] for k in counts}), 1)}
    right = {v: f"D{i:03}" for i, v in enumerate(sorted({k[1] for k in counts}), 1)}
    for (x, y), item in sorted(counts.items()):
        w.writerow([left[x], right[y]] + [item[k] for k in names])
    print("Groups", len(left), len(right), "occupied cells", len(counts))
    return stream.getvalue()


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("cache", type=Path)
    p.add_argument(
        "--fetch",
        action="store_true",
        help="Download the 8 pinned metadata files if missing",
    )
    p.add_argument(
        "--write",
        action="store_true",
        help="Regenerate the bundled table, default only compares",
    )
    a = p.parse_args()
    content = format_csv(collect(sources(a.cache, a.fetch)))
    dest = D / "inventory.csv"
    if a.write:
        dest.write_text(content, newline="\n", encoding="utf-8")
    else:
        check(dest.read_text(encoding="utf-8") == content, "Published table differs")
        print("Inventory agrees")
