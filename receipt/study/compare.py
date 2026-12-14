# SPDX-License-Identifier: Apache-2.0
"""Optional independent replay with ordered tuples, no individual fingerprints printed."""

from collections import Counter, defaultdict
from itertools import combinations
import math
import pyarrow as pa
import pyarrow.parquet as pq

from sample import MB, checked, inventory, payload
from replay import split

BASE = [
    "episode_index",
    "length",
    "dataset_from_index",
    "dataset_to_index",
    "data/chunk_index",
    "data/file_index",
]
STATS = [
    "stats/" + field + "/" + agg
    for field in ("action", "observation.state")
    for agg in ("mean", "min", "max")
]
NUMERIC = ["episode_index", "frame_index", "index", "action", "observation.state"]


def numeric_table(b, columns, limit):
    with pq.ParquetFile(
        pa.BufferReader(b),
        arrow_extensions_enabled=False,
        pre_buffer=False,
        thrift_string_size_limit=12000000,
        thrift_container_size_limit=200000,
        schema_depth_limit=36,
        page_checksum_verification=True,
    ) as f:
        m = f.metadata
        checked(
            0 < m.num_rows <= limit
            and 0 < m.num_row_groups <= 2048
            and m.num_columns <= 1300
        )
        schema = f.schema_arrow
        checked(len(set(schema.names)) == len(schema.names))
        for name in columns:
            dtype = schema.field(name).type
            if (
                pa.types.is_list(dtype)
                or pa.types.is_fixed_size_list(dtype)
                or pa.types.is_large_list(dtype)
            ):
                dtype = dtype.value_type
            checked(pa.types.is_integer(dtype) or pa.types.is_floating(dtype))
        size = 0
        for i in range(m.num_row_groups):
            g = m.row_group(i)
            for j in range(g.num_columns):
                col = g.column(j)
                checked(not col.file_path and col.total_uncompressed_size >= 0)
                if any(
                    col.path_in_schema == k
                    or col.path_in_schema.startswith(k + ".list.")
                    for k in columns
                ):
                    size += col.total_uncompressed_size
        checked(size <= 32 * MB)
        table = f.read(columns=columns, use_threads=False)
        checked(table.nbytes <= 32 * MB and len(table) == m.num_rows)
        return table.to_pylist()


def vector(v):
    checked(
        isinstance(v, list)
        and v
        and all(type(x) in (int, float) and math.isfinite(x) for x in v)
    )
    return tuple(v)


def stats(t):
    seq = []
    for offset in (0, 3):
        mean, low, high = (vector(t[k]) for k in STATS[offset : offset + 3])
        if offset and not all(len(z) == 6 for z in (mean, low, high)):
            return tuple(seq)
        checked(len(mean) == len(low) == len(high) == 6)
        checked(
            all(
                x <= y and x - 0.001 <= m <= y + 0.001
                for x, y, m in zip(low, high, mean)
            )
        )
        seq.extend(tuple(round(float(x), 1) for x in v) for v in (mean, low, high))
    return tuple(seq)


def file_of(t):
    return "data/chunk-%03d/file-%03d.parquet" % (
        t["data/chunk_index"],
        t["data/file_index"],
    )


def metadata(cache, ls):
    rows = []
    for entry in sorted([e for e in ls if e[0] == "m"], key=lambda e: e[3]):
        rows.extend(numeric_table(payload(cache, entry), BASE + STATS, 2000))
    for t in rows:
        checked(all(type(t[key]) is int and t[key] >= 0 for key in BASE))
        checked(
            t["length"] > 0
            and t["length"] == t["dataset_to_index"] - t["dataset_from_index"]
        )
    return rows


def read_runs(cache, rows, files):
    index = {v[3]: v for v in files if v[0] == "d"}
    groups = defaultdict(list)
    for i, t in enumerate(rows):
        groups[file_of(t)].append((i, t))
    output = {}
    for path, positions in groups.items():
        size = sum(t["length"] for i, t in positions)
        values = numeric_table(payload(cache, index[path]), NUMERIC, size)
        checked(len(values) == size)
        head = 0
        for i, t in positions:
            run = values[head : head + t["length"]]
            seq = []
            for j, r in enumerate(run):
                checked(
                    (r["episode_index"], r["frame_index"], r["index"])
                    == (t["episode_index"], j, t["dataset_from_index"] + j)
                )
                action = vector(r["action"])
                state = vector(r["observation.state"])
                checked(len(action) == len(state) == 6)
                seq.append((action, state))
            output[i] = tuple(seq)
            head += t["length"]
    checked(len(output) == len(rows))
    return [output[i] for i in range(len(rows))]


def conflict(cache, rows, entries, header):
    runs = read_runs(cache, rows, entries)
    first = {}
    last = {}
    values = defaultdict(list)
    for t, run in zip(rows, runs, strict=True):
        i = t["episode_index"]
        first.setdefault(i, len(run))
        last[i] = len(run)
        for offset, u in enumerate(run):
            values[t["dataset_from_index"] + offset].append(u)
    return dict(
        header=header["total_frames"],
        indexRows=len(rows),
        ids=len(first),
        literal=sum(map(len, runs)),
        first=sum(first.values()),
        last=sum(last.values()),
        positions=len(values),
        overlap=sum(len(q) > 1 for q in values.values()),
        different=sum(len(set(q)) > 1 for q in values.values()),
    )


def collision_control():
    # Each point is a six-dimensional action. A permutation preserves
    # per-axis summaries but can describe a different movement.
    seq = tuple((float(i),) * 6 for i in range(4))
    other = tuple(reversed(seq))

    def features(points):
        return tuple((min(c), max(c), sum(c) / len(c)) for c in zip(*points))

    checked(features(seq) == features(other) and seq != other)
    left = Counter([seq, seq, other])
    right = Counter([seq, other, other, other[:2]])
    shared = left & right
    checked(shared.total() == 2 and shared[seq] == 1 and seq[:2] != seq)
    return dict(
        orderCollision=True,
        partialTreatedAsComplete=False,
        multisetIntersection=shared.total(),
    )


def compare(cache):
    listings, headers = inventory(cache)
    report = {"controls": collision_control()}
    eligible = {}
    exclusions = 0
    for k, entries in listings.items():
        head = headers[k]
        rows = metadata(cache, entries)
        if (
            len(rows) != head["total_episodes"]
            or sum(r["length"] for r in rows) != head["total_frames"]
        ):
            exclusions += 1
            if (head["total_episodes"], head["total_frames"]) == (10, 7022):
                report["separateExample"] = conflict(cache, rows, entries, head)
            continue
        rows.sort(key=lambda t: t["episode_index"])
        last = 0
        for i, t in enumerate(rows):
            checked(t["episode_index"] == i and t["dataset_from_index"] == last)
            last = t["dataset_to_index"]
            t["summaries"] = stats(t)
        eligible[k] = rows
    report.update(
        eligible=len(eligible),
        episodes=sum(len(q) for q in eligible.values()),
        countExclusions=exclusions,
    )
    candidates = []
    for name, n in [("length", 0), ("mean", 1), ("extrema", 3), ("alsoState", 6)]:
        hist = {
            k: Counter((t["length"], *t["summaries"][:n]) for t in rows)
            for k, rows in eligible.items()
            if all(len(t["summaries"]) >= n for t in rows)
        }
        hits = {
            key: dict(pairs=0, episodes=0) for key in ("reference", "cross", "query")
        }
        for x, y in combinations(hist, 2):
            matches = (hist[x] & hist[y]).total()
            if not matches:
                continue
            bucket = hits[split(x, y)]
            bucket["pairs"] += 1
            bucket["episodes"] += matches
            if name == "mean":
                candidates.append((x, y, matches))
        report[name] = dict(sources=len(hist), **hits)
    exact = {
        key: Counter(
            pairs=0,
            matched=0,
            actions=0,
            actionsAndState=0,
            frames=0,
            sameAxesAndRate=0,
        )
        for key in ("reference", "cross", "query")
    }
    for x, y, matches in candidates:
        a, b = (read_runs(cache, eligible[k], listings[k]) for k in (x, y))
        # All episodes on both sides were candidates in both observed pairs.
        checked(matches == len(a) == len(b))
        full = Counter(a) & Counter(b)

        def actions(v):
            return Counter(tuple(action for action, state in r) for r in v)

        bucket = exact[split(x, y)]
        bucket["pairs"] += 1
        bucket["matched"] += matches
        bucket["actions"] += (actions(a) & actions(b)).total()
        bucket["actionsAndState"] += full.total()
        bucket["frames"] += sum(len(seq) * v for seq, v in full.items())

        def feature_labels(k):
            h = headers[k]
            return (
                h["fps"],
                *(
                    h["features"][key].get("names")
                    for key in ("action", "observation.state")
                ),
            )

        bucket["sameAxesAndRate"] += int(feature_labels(x) == feature_labels(y))
    report["ordered"] = exact
    return report
