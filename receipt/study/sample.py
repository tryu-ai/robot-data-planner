# SPDX-License-Identifier: Apache-2.0
"""Pinned inputs for local verification. No dataset code or network access."""

from pathlib import Path
from hashlib import sha256
import json
import re

BASE = Path(__file__).resolve().parent
OLD = BASE.parents[1] / "merge/study"
MB = 1048576


def checked(ok):
    if not ok:
        raise ValueError("Unverified or incomplete public sample. No summary produced.")


def digest(data):
    return sha256(data).hexdigest()


def sources(extra=False):
    fixed = json.loads((OLD / "sources.json").read_bytes()) + json.loads(
        (OLD / "find/queries.json").read_bytes()
    )
    prior = {k: (name, v, h) for k, name, v, h, _ in fixed}
    if extra:
        rows = [
            (k, name, v, h, d)
            for k, name, v, h, status, d in json.loads(
                (BASE / "extra.json").read_bytes()
            )
            if status == "included"
        ]
    else:
        rows = [
            (k, *prior[k], d)
            for k, d in json.loads((BASE / "sample.json").read_bytes())
            if d
        ]
    checked(len(set(k for k, *_ in rows)) == len(rows))
    for k, name, v, h, d in rows:
        checked(re.fullmatch("[MXYGSH][0-9]{3}", k))
        checked(
            re.fullmatch(
                "[a-zA-Z0-9_][a-zA-Z0-9._-]*/[a-zA-Z0-9_][a-zA-Z0-9._-]*", name
            )
            and ".." not in name
        )
        checked(re.fullmatch("[a-f0-9]{40}", v))
        checked(all(re.fullmatch("[a-f0-9]{64}", s) for s in (h, d)))
    return rows


def group(k):
    return "later" if k.startswith("H") else "reference" if k[0] in "MXY" else "query"


def manifest(rows):
    normalized = sorted(rows, key=lambda row: json.dumps(row))
    return digest(
        json.dumps(normalized, ensure_ascii=True, separators=(",", ":")).encode()
    )


def check_entries(entries, h):
    checked(
        isinstance(entries, list) and len(entries) < 1000 and manifest(entries) == h
    )
    for kind, n, sha, path in entries:
        checked(kind in ("d", "m", "v") and type(n) is int and n >= 0)
        if sha:
            checked(re.fullmatch("[0-9a-f]{64}", sha))
        if path:
            prefix = {"d": "data", "m": "meta/episodes"}[kind]
            checked(
                re.fullmatch(
                    prefix + r"/chunk-[0-9]{3,6}/file-[0-9]{3,6}\.parquet", path
                )
            )
    shards = [v for v in entries if v[0] == "m"]
    checked(shards and all(12 <= n <= 16 * MB and f and x for k, n, x, f in shards))
    checked(sum(v[1] for v in shards) <= 16 * MB)


def read(p, cap):
    checked(not p.is_symlink() and p.is_file() and p.stat().st_size <= cap)
    return p.read_bytes()


def inventory(cache, extra=False):
    listings = {}
    headers = {}
    for k, name, rev, h, d in sources(extra):
        b = read(cache / "heads" / (k + ".json"), 262144)
        checked(digest(b) == h)
        obj = json.loads(b)
        checked(
            obj["codebase_version"] == "v3.0"
            and (obj["robot_type"] or "").lower().startswith("so")
        )
        checked(
            obj["total_episodes"] <= 2000
            and obj["features"]["action"]["shape"] == [6]
            and "observation.state" in obj["features"]
        )
        t = json.loads(read(cache / "trees" / (k + ".json"), 7 * MB))
        checked(t["tag"] == k and t["revision"] == rev and t["complete"] is True)
        check_entries(t["entries"], d)
        listings[k] = t["entries"]
        headers[k] = obj
    return listings, headers


def payload(cache, entry):
    kind, n, h, path = entry
    checked(
        kind in ("m", "d") and 12 <= n <= 64 * MB and re.fullmatch("[a-f0-9]{64}", h)
    )
    data = read(cache / "blobs" / h, n)
    checked(len(data) == n and data[:4] == data[-4:] == b"PAR1" and digest(data) == h)
    return data
