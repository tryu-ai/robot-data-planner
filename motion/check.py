# SPDX-License-Identifier: Apache-2.0
"""Check runs of exact zeros in local LeRobot v3.0 scalar state channels.

No network, dataset code, video or modification of input. Use a trusted copy.
Counts go to stdout. An optional local HTML report includes numeric positions.
"""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import re
import sys

import numpy as np
import pyarrow as pa
import pyarrow.parquet as pq

ID = ("episode_index", "frame_index", "index")
VECTOR = ("action", "observation.state")
COLUMNS = [*ID, *VECTOR]
MIB = 1 << 20
BASE = Path(__file__).resolve().parent


class Stop(Exception):
    """Short fixed error code without paths, names or dataset contents."""


def require(ok, reason):
    if not ok:
        raise Stop(reason)


def unique(pairs):
    result = dict(pairs)
    require(len(result) == len(pairs), "header")
    return result


def parse(raw):
    require(2 <= len(raw) <= 262144, "header")
    obj = json.loads(
        raw.decode("utf-8-sig"),
        object_pairs_hook=unique,
        parse_constant=lambda v: require(False, "header"),
    )
    require(
        isinstance(obj, dict)
        and obj.get("codebase_version") == "v3.0"
        and obj.get("storage_format") is None,
        "header",
    )
    fps, episodes, frames = (obj[k] for k in ("fps", "total_episodes", "total_frames"))
    require(
        all(
            type(n) in (float, int) and n > 0 and n <= 20000000 and int(n) == n
            for n in (fps, episodes, frames)
        ),
        "header",
    )
    features = obj["features"]
    require(
        type(features) is dict and len(features) <= 192 and "robot_type" in obj,
        "header",
    )
    require(all(f.get("dtype") != "image" for f in features.values()), "images")
    a, s = (features[k] for k in VECTOR)
    names = a.get("names")
    require(
        isinstance(names, list)
        and 1 <= len(names) <= 64
        and all(isinstance(x, str) and x.strip() for x in names)
        and len(set(names)) == len(names)
        and names == s.get("names"),
        "axes",
    )
    axes = len(names)
    for u in (a, s):
        require(
            u["shape"] == [axes]
            and type(u["shape"][0]) is int
            and u["dtype"] in ("float32", "float64"),
            "axes",
        )
    require(
        fps <= 1000
        and episodes <= 100000
        and frames >= episodes
        and episodes * axes <= 1000000
        and frames * axes <= 400000000,
        "size",
    )
    return dict(fps=int(fps), episodes=int(episodes), frames=int(frames), axes=axes)


def inputs(root):
    """Enumerate a specific two-level data tree. Never recurse into a dataset."""
    info = root / "meta" / "info.json"
    folder = root / "data"
    require(
        all(p.is_dir() and not p.is_symlink() for p in (root, info.parent, folder)),
        "folder",
    )
    require(
        info.is_file() and not info.is_symlink() and info.stat().st_size <= 262144,
        "header",
    )
    header = parse(info.read_bytes())
    files = []
    size = 0
    for chunk in folder.iterdir():
        if chunk.name.startswith("."):
            continue
        require(
            not chunk.is_symlink()
            and chunk.is_dir()
            and re.fullmatch(r"chunk-(\d{3}|[1-9]\d{3,5})", chunk.name, re.ASCII),
            "folder",
        )
        for f in chunk.iterdir():
            if f.name.startswith("."):
                continue
            require(
                not f.is_symlink()
                and f.is_file()
                and re.fullmatch(
                    r"file-(\d{3}|[1-9]\d{3,5})\.parquet", f.name, re.ASCII
                ),
                "folder",
            )
            size += f.stat().st_size
            files.append((int(chunk.name[6:]), int(f.stem[5:]), f))
            require(len(files) <= 8192 and size <= 4096 * MIB, "size")
    require(files, "folder")
    return header, [v[2] for v in sorted(files)]


def matrix(arr, d):
    v = arr.type
    require(
        pa.types.is_fixed_size_list(v)
        or pa.types.is_list(v)
        or pa.types.is_large_list(v),
        "columns",
    )
    require(
        (pa.types.is_float32(v.value_type) or pa.types.is_float64(v.value_type))
        and arr.null_count == 0,
        "columns",
    )
    if pa.types.is_fixed_size_list(v):
        require(v.list_size == d, "axes")
    else:
        require((np.diff(arr.offsets.to_numpy()) == d).all(), "axes")
    flat = arr.flatten()
    require(flat.null_count == 0, "values")
    z = flat.to_numpy(zero_copy_only=False).reshape(len(arr), d)
    require(np.isfinite(z).all(), "values")
    return z


def batches(files, d, expected):
    total = 0
    for p in files:
        require(
            not p.is_symlink() and p.is_file() and 12 <= p.stat().st_size <= 256 * MIB,
            "size",
        )
        with pq.ParquetFile(
            p,
            arrow_extensions_enabled=False,
            page_checksum_verification=True,
            thrift_string_size_limit=12000000,
            thrift_container_size_limit=200000,
            schema_depth_limit=36,
        ) as f:
            m = f.metadata
            require(
                0 < m.num_rows <= 5000000
                and 0 < m.num_columns <= 1200
                and 0 < m.num_row_groups <= 2048,
                "size",
            )
            total += m.num_rows
            require(total <= expected, "excess")
            require(
                all(f.schema_arrow.names.count(name) == 1 for name in COLUMNS),
                "columns",
            )
            for r in range(m.num_row_groups):
                g = m.row_group(r)
                require(g.num_rows > 0, "columns")
                budget = 0
                for j in range(g.num_columns):
                    col = g.column(j)
                    require(not col.file_path, "external")
                    require(0 <= col.total_uncompressed_size <= 512 * MIB, "size")
                    budget += col.total_uncompressed_size
                require(budget <= 768 * MIB, "size")
            seen = 0
            for b in f.iter_batches(
                batch_size=32768, columns=COLUMNS, use_threads=False
            ):
                require(b.num_columns == 5 and b.num_rows > 0, "columns")
                seen += b.num_rows
                ids = []
                for key in ID:
                    a = b.column(key)
                    require(
                        a.null_count == 0
                        and (pa.types.is_int32(a.type) or pa.types.is_int64(a.type)),
                        "columns",
                    )
                    ids.append(a.to_numpy())
                yield (
                    *ids,
                    matrix(b.column(VECTOR[0]), d),
                    matrix(b.column(VECTOR[1]), d),
                )
            require(seen == m.num_rows, "short")
    require(total == expected, "short")


def episodes(header, files):
    """Validate physical order across batches, row groups and file boundaries."""
    d = header["axes"]
    current = -1
    pos = offset = 0
    ac, st = [], []
    for ep, fr, ix, a, s in batches(files, d, header["frames"]):
        require(np.array_equal(ix, np.arange(pos, pos + len(ix))), "order")
        pos += len(ix)
        edges = np.flatnonzero(ep[1:] != ep[:-1]) + 1
        i = 0
        for j in [*edges, len(ep)]:
            j = int(j)
            if ep[i] != current:
                require(ep[i] == current + 1 and fr[i] == 0, "order")
                if offset:
                    yield current, np.concatenate(ac), np.concatenate(st)
                current += 1
                require(current < header["episodes"], "excess")
                ac, st = [], []
                offset = 0
            else:
                require(current >= 0, "order")
            require(np.array_equal(fr[i:j], np.arange(offset, offset + j - i)), "order")
            offset += j - i
            require(offset * d <= 10000000, "size")
            # Copy only a trailing fragment, so a long episode spanning many
            # tiny file tails won't retain the other episodes in those batches.
            for group, arr in ((ac, a), (st, s)):
                group.append(arr[i:j].copy() if j == len(ep) and i else arr[i:j])
            i = j
    require(
        pos == header["frames"] and current + 1 == header["episodes"] and offset,
        "short",
    )
    yield current, np.concatenate(ac), np.concatenate(st)


def longest(mask):
    # Compute lengths from gaps between the nonzero positions, including
    # both episode boundaries as sentinels. Pick the earliest on ties.
    edges = np.r_[-1, np.flatnonzero(~mask), len(mask)]
    spans = np.diff(edges) - 1
    which = np.argmax(spans)
    return int(edges[which] + 1), int(spans[which])


def scan(header, files, inspect=None):
    d = header["axes"]
    leads, spans, unchanging = (np.zeros(d, dtype=np.int64) for i in range(3))
    rows = []
    for index, ac, st in episodes(header, files):
        low, high = ac.min(axis=0), ac.max(axis=0)
        bottom, top = st.min(axis=0), st.max(axis=0)
        if inspect is not None:
            inspect(index, ac, st, (low, high, bottom, top))
        hint = ((bottom == 0) | (top == 0)) & ((low > 0) | (high < 0))
        leads += hint
        spans += (bottom <= 0) & (top >= 0)
        unchanging += bottom == top
        zeros = st == 0
        counts = zeros.sum(axis=0)
        for i in np.flatnonzero(counts):
            require(len(rows) < 120000, "size")
            start, n = longest(zeros[:, i])
            cmd = ac[start : start + n, i]
            all_cmd = ac[zeros[:, i], i]
            rows.append(
                [
                    index,
                    int(i),
                    len(ac),
                    int(counts[i]),
                    n,
                    start,
                    int(low[i] != high[i]),
                    int(hint[i]),
                    int(cmd.min() != cmd.max()),
                    int(all_cmd.min() != all_cmd.max()),
                ]
            )
    return dict(
        **header,
        rows=rows,
        leads=leads.tolist(),
        spans=spans.tolist(),
        unchanging=unchanging.tolist(),
    )


def summary(result, example=False):
    h = {k: result[k] for k in ("axes", "episodes", "frames", "fps")}
    levels = {}
    for label, threshold in (
        ("frame", 1),
        ("second", h["fps"]),
        ("ten", 10 * h["fps"]),
        ("whole", None),
    ):
        picked = [
            r
            for r in result["rows"]
            if (r[4] >= threshold if threshold else r[3] == r[2])
        ]
        full = sum(r[2] == r[3] for r in picked)
        hints = sum(r[7] for r in picked)
        levels[label] = dict(
            pairs=h["axes"] * h["episodes"],
            matches=len(picked),
            episodesWithMatch=len({r[0] for r in picked}),
            fullEpisode=full,
            partial=len(picked) - full,
            actionVaries=sum(r[6] for r in picked),
            actionVariesInLongest=sum(r[8] for r in picked),
            longestSamples=max((r[4] for r in picked), default=0),
            zeroSamplesWithinMatches=sum(r[3] for r in picked),
            endpointHints=sum(result["leads"]),
            endpointHits=hints,
            endpointMissed=len(picked) - hints,
            intervalIncludesZero=sum(result["spans"]),
            constantState=sum(result["unchanging"]),
        )
    return dict(
        format="lerobot-zero-runs/1",
        source="example" if example else "input",
        header=h,
        levels=levels,
        scope="One match per episode and channel. Exact zeros at nominal fps. No diagnosis, time alignment, video or training validation.",
    )


def save_html(path, zh, result):
    require(path.suffix.lower() == ".html", "report")
    # The template is shipped alongside this script, never read from the dataset.
    import runpy

    render = runpy.run_path(str(BASE / "build.py"))["render"]

    html = render(zh, embedded=result).encode("utf-8")
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "wb") as f:
        f.write(html)


HELP = {
    "header": "Check meta/info.json, LeRobot v3.0, counts and integer fps.",
    "images": "Inline image inputs are unsupported.",
    "folder": "Select a regular local dataset with a data/chunk-NNN/file-NNN.parquet tree.",
    "axes": "Use 1–64 identical, unique named state and action channels in the same order.",
    "excess": "More frames or episodes than declared. Check for extra data files.",
    "short": "Missing frames or episodes. Check for missing data files.",
    "order": "Check the physical order of index, episode_index and frame_index, starting from zero.",
    "values": "Null, missing or non-finite samples.",
    "size": "Outside the documented size limits.",
    "columns": "Check data types, shapes and required columns.",
    "external": "External Parquet columns are unsupported.",
    "report": "Use a new .html file for the local report.",
}


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("dataset", type=Path)
    ap.add_argument(
        "--report",
        type=Path,
        help="Write a NEW local HTML with numeric episode and frame positions. Keep it confidential.",
    )
    ap.add_argument(
        "--zh", action="store_true", help="Open the HTML report in Chinese."
    )
    args = ap.parse_args()
    try:
        h, files = inputs(args.dataset)
        result = scan(h, files)
        if args.report:
            require(
                not args.report.resolve().is_relative_to(args.dataset.resolve()),
                "report",
            )
            save_html(args.report, args.zh, result)
        print(json.dumps(summary(result), indent=2))
        return 0
    except Stop as e:
        detail = HELP.get(str(e), "Check input.")
    except FileExistsError:
        detail = "Report exists. Choose a fresh file."
    except Exception:
        detail = "Unreadable input, unsupported format or output error."
    print("No result.", detail, file=sys.stderr)
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
