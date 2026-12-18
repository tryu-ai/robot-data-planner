"""Read only projected columns of public LeRobot DROID Parquet shards.

Use an EMPTY working directory. This program stores episode counts and hashes for
pairing, never video, text labels, location or collector fields. Pin the revision.
"""

from __future__ import annotations

import argparse
from collections import Counter
import hashlib
import io
import json
from pathlib import Path
import re
import time
from concurrent.futures import ThreadPoolExecutor
import threading
import numpy as np
import pyarrow.parquet as pq
import pyarrow.compute as pc
import httpx

SLUG = "lerobot/droid_1.0.1"
REV = "71da9dcba338f53889907ac5762a2ebc6c2e55ff"
BASE = "https://huggingface.co/datasets/" + SLUG + "/resolve/" + REV + "/"
COLUMNS = [
    "episode_index",
    "frame_index",
    "observation.state.gripper_position",
    "action.gripper_position",
    "is_episode_successful",
]
PAIR = ["task_category", "building", "collector_id", "date"]
MCOLS = [
    "episode_index",
    "data/chunk_index",
    "data/file_index",
    "length",
    "dataset_from_index",
    "dataset_to_index",
]
FIRST = Path("slices-" + REV[:10])
LOCK = threading.Lock()
last = 0.0


def throttle():
    global last
    with LOCK:
        diff = time.monotonic() - last
        if diff < 0.44:
            time.sleep(0.44 - diff)
        last = time.monotonic()


def bounds(col):
    start = (
        col.dictionary_page_offset if col.has_dictionary_page else col.data_page_offset
    )
    return start, start + col.total_compressed_size


def get(client, url, spec=None):
    h = {"Accept-Encoding": "identity"}
    if spec:
        h.update({"Range": "bytes=" + spec})
    for attempt in range(4):
        throttle()
        try:
            with client.stream("GET", url, headers=h) as r:
                if r.status_code == 429 or r.status_code >= 500:
                    delay = r.headers.get("retry-after", "")
                    time.sleep(
                        min(120, int(delay)) if delay.isdigit() else 6 * (attempt + 1)
                    )
                    continue
                if r.status_code != (206 if spec else 200):
                    raise RuntimeError("HTTP " + str(r.status_code))
                if spec:
                    m = re.fullmatch(
                        r"bytes (\d+)-(\d+)/(\d+)", r.headers.get("Content-Range", "")
                    )
                    if not m:
                        raise RuntimeError("Missing range")
                    a, b, n = map(int, m.groups())
                    if b - a > 16777216:
                        raise RuntimeError("Excessive projection")
                    if spec.startswith("-"):
                        assert a == max(0, n - int(spec[1:])) and b == n - 1
                    else:
                        assert f"{a}-{b}" == spec
                    raw = r.read()
                    if len(raw) != b + 1 - a:
                        raise RuntimeError("Incomplete")
                    return a, n, raw
                return r.read()
        except httpx.TransportError:
            time.sleep(1.6 * (attempt + 1))
    raise RuntimeError("Repeated network failure")


def projected(client, file, columns):
    url = BASE + file
    a, n, foot = get(client, url, "-32768")
    total = len(foot)
    size = int.from_bytes(foot[-8:-4], "little") + 8
    if foot[-4:] != b"PAR1" or not (8 < size <= 5000000):
        raise ValueError("Invalid footer")
    if size > len(foot):
        a, n, foot = get(client, url, "-%d" % size)
        total += len(foot)
    pf = pq.ParquetFile(io.BytesIO(b"PAR1" + foot))
    if set(columns) - set(pf.schema_arrow.names):
        raise ValueError("Missing fields")
    intervals = []
    for k in range(pf.num_row_groups):
        rg = pf.metadata.row_group(k)
        rs = [
            bounds(rg.column(j))
            for j in range(rg.num_columns)
            if rg.column(j).path_in_schema.split(".list.element")[0] in columns
        ]
        if len(rs) != len(columns):
            raise ValueError("Schema")
        intervals += rs
    merged = []
    for start, end in sorted(intervals):
        if merged and start - merged[-1][1] <= 850000:
            merged[-1][1] = max(merged[-1][1], end)
        else:
            merged.append([start, end])
    # Sparse buffer with the original file offsets. No local raw file.
    buf = io.BytesIO()
    buf.write(b"PAR1")
    buf.seek(a)
    buf.write(foot)
    h = hashlib.sha256(foot[-size:])
    for lo, hi in merged:
        st, N, body = get(client, url, "%s-%s" % (lo, hi - 1))
        if st != lo or n != N:
            raise RuntimeError("Mismatched file size")
        h.update(f"{lo}-{hi}".encode())
        h.update(body)
        total += len(body)
        buf.seek(lo)
        buf.write(body)
    buf.seek(0)
    df = pq.ParquetFile(buf).read(columns=columns, use_threads=False)
    if df.num_rows != pf.metadata.num_rows:
        raise ValueError("Table length")
    return df, {
        "path": file,
        "bytes": total,
        "physical": n,
        "rows": df.num_rows,
        "partial_sha256": h.hexdigest(),
    }


def cols(df, names):
    for c in names:
        if df[c].null_count:
            raise ValueError("Null in " + c)
    return [df[c].to_numpy() for c in names]


def stream_summary(df):
    ep, frame, grip, command, ok = cols(df, COLUMNS)
    assert np.isfinite(grip).all() and np.isfinite(command).all()
    starts = np.r_[0, 1 + np.flatnonzero(np.diff(ep) != 0)]
    ends = np.r_[starts[1:], len(ep)]
    records = []
    if not np.array_equal(
        frame, np.arange(len(frame)) - np.repeat(starts, ends - starts)
    ):
        raise ValueError("Frame discontinuity")
    if not np.array_equal(ok, np.repeat(ok[starts], ends - starts)):
        raise ValueError("Flag varied within a segment")
    for a, b in zip(starts, ends):
        g = grip[a:b].astype("<f4", copy=False)
        c = command[a:b].astype("<f4", copy=False)
        varied = bool(
            len(g) >= 20 and len(np.unique(g)) >= 8 and len(np.unique(c)) >= 2
        )
        records.append(
            [
                int(ep[a]),
                int(b - a),
                int(ok[a]),
                int(varied),
                hashlib.sha256(g.tobytes() + c.tobytes()).hexdigest(),
            ]
        )
    return records


def review(df, records):
    out = {}
    for a, b in [PAIR[:2], PAIR[2:]]:
        out[a + "_same"] = int(pc.sum(pc.equal(df[a], df[b])).as_py() or 0)
    out["shaped_date"] = int(
        pc.sum(
            pc.match_substring_regex(
                df["date"],
                r"^(?:19|20)\d{2}[-/]?(?:0[1-9]|1[0-2])[-/]?(?:0[1-9]|[12]\d|3[01])$",
            )
        ).as_py()
        or 0
    )
    out["absent"] = sum(df[t].null_count for t in PAIR)
    lengths = np.array([row[1] for row in records])
    for c in PAIR:
        s = df[c].combine_chunks().dictionary_encode()
        if s.null_count:
            out[c + "_varied"] = None
            continue
        ids = s.indices.to_numpy()
        start = np.cumsum(lengths) - lengths
        out[c + "_varied"] = int(
            np.count_nonzero(
                np.maximum.reduceat(ids, start) != np.minimum.reduceat(ids, start)
            )
        )
    return out


def dump(path, data):
    raw = json.dumps(data, separators=(",", ":"), sort_keys=True)
    with path.open("x", encoding="utf-8") as handle:
        handle.write(raw + "\n")


def one(client, file):
    meta = file.startswith("meta/")
    target = FIRST / (("m" if meta else "d") + file[-11:-8] + ".json")
    if target.exists() and json.loads(target.read_bytes())["part"]["path"] == file:
        return "skip"
    try:
        table, part = projected(client, file, MCOLS if meta else COLUMNS + PAIR)
        if meta:
            rows = np.stack(cols(table, MCOLS), axis=1).astype(np.int64).tolist()
        else:
            rows = stream_summary(table)
            part.update(review(table, rows))
        dump(target, dict(part=part, records=rows))
        return "ok"
    except Exception as e:
        print(
            file,
            type(e).__name__,
            str(e) if type(e) is RuntimeError else "",
            flush=True,
        )
        return "failed"


def main():
    import os

    os.umask(0o077)
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--pilot", action="store_true")
    args = p.parse_args()
    if FIRST.is_symlink():
        raise ValueError("Use a clean scratch directory")
    FIRST.mkdir(exist_ok=True)
    with httpx.Client(follow_redirects=True, timeout=35) as client:
        manifest = FIRST / "files.json"
        if not manifest.exists():
            h = json.loads(
                get(
                    client,
                    "https://huggingface.co/api/datasets/" + SLUG + "/revision/" + REV,
                )
            )
            if h["sha"] != REV:
                raise RuntimeError("Unpinned revision")
            info = json.loads(get(client, BASE + "meta/info.json"))
            files = sorted(
                r["rfilename"]
                for r in h["siblings"]
                if re.fullmatch(
                    r"(?:meta/episodes/|data/)chunk-\d{3}/file-\d{3}\.parquet",
                    r["rfilename"],
                )
            )
            assert len(files) == 163 and info["total_frames"] == 27630375
            dump(
                manifest,
                dict(
                    slug=SLUG,
                    rev=REV,
                    files=files,
                    counts=[info["total_episodes"], info["total_frames"]],
                ),
            )
        files = json.loads(manifest.read_bytes())["files"]
        files = sorted(files, key=lambda x: (not x.startswith("meta/"), x))
        if args.pilot:
            files = [files[0]] + [files[7 + i] for i in [0, 78, 84, 85, 86, 155]]
        counts = Counter()
        with ThreadPoolExecutor(3) as pool:
            for n, r in enumerate(pool.map(lambda k: one(client, k), files)):
                counts[r] += 1
                if (n + 1) % 10 == 0:
                    print(n + 1, dict(counts), flush=True)
        print(dict(counts))
        if counts["failed"]:
            raise SystemExit(1)


if __name__ == "__main__":
    main()
