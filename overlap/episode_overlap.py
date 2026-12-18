"""Check exact motion reuse in two LeRobot v3 episode lists. Local, read only.

    python episode_overlap.py --demo
    python episode_overlap.py /data/run
    python episode_overlap.py /data/run --split split.json
    python episode_overlap.py /data/droid --every 5 --droid --json

Without a split, read only episode metadata and file footers. No network, video,
model, dataset modification, or persistent cache. Exit 0: checked, 1: review,
2: invalid or incomplete input. Use on trusted local Parquet files.
"""

from __future__ import annotations

import argparse
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path
import hashlib
import json
import re
import sys
from tempfile import TemporaryDirectory

import numpy as np
import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.parquet as pq

LAYOUT = "data/chunk-{chunk_index:03d}/file-{file_index:03d}.parquet"
META = [
    "episode_index",
    "data/chunk_index",
    "data/file_index",
    "length",
    "dataset_from_index",
    "dataset_to_index",
]
DEFAULT = ("observation.state", "action")
DROID = ("observation.state.joint_position", "action.original")
SEQ = ["episode_index", "frame_index"]
NAME = re.compile(r"chunk-[0-9]{3,}/file-[0-9]{3,}\.parquet")
VERSION = "0.1.0"


class Invalid(ValueError):
    pass


def require(condition, message):
    if not condition:
        raise Invalid(message)


def unique(d):
    obj = {}
    for k, v in d:
        require(k not in obj, "Repeated JSON key")
        obj[k] = v
    return obj


def obj(path):
    try:
        require(path.is_file(), "Missing JSON file")
        return json.loads(
            path.read_text(encoding="utf-8-sig"), object_pairs_hook=unique
        )
    except (UnicodeError, json.JSONDecodeError) as e:
        raise Invalid("Unreadable JSON") from e


def integer(n):
    return type(n) is int and n >= 0


def files(base):
    require(base.is_dir(), "Missing directory")
    # Also reject unexpected two-level Parquets that the substring-based
    # reader could pick up. Count files per path even when in a Hub cache.
    # Path.glob can suppress read errors. A partial result would look clean
    # if a whole extra directory was missing from the scan.
    found = []
    for chunk in sorted(base.iterdir()):
        if chunk.is_symlink() and not chunk.exists():
            raise Invalid("Broken link in dataset directory")
        if not chunk.is_dir():
            continue
        for path in sorted(chunk.iterdir()):
            if path.name.endswith(".parquet"):
                require(path.is_file(), "Broken link or unreadable Parquet file")
                found.append(path.relative_to(base).as_posix())
    require(bool(found), "No local v3 Parquet files")
    require(all(NAME.fullmatch(name) for name in found), "Unexpected Parquet filename")
    return found


def selected(path, names):
    pf = pq.ParquetFile(path)
    cols = pf.schema_arrow.names
    require(
        all(cols.count(k) == 1 for k in names), "Missing or ambiguous selected field"
    )
    return pf


def integers(rb, key):
    values = rb.column(rb.schema.get_field_index(key))
    require(
        values.null_count == 0 and pa.types.is_integer(values.type),
        "Need integer IDs with no missing values",
    )
    return values.to_numpy(zero_copy_only=False)


@dataclass(frozen=True)
class Entry:
    file: str
    n: int
    start: int
    stop: int


def inventory(root):
    info = obj(root / "meta/info.json")
    require(
        isinstance(info, dict)
        and str(info.get("codebase_version", "")).startswith("v3."),
        "Need LeRobot v3",
    )
    require(info.get("data_path", LAYOUT) == LAYOUT, "Unsupported layout")
    ids = {}
    directory = root / "meta/episodes"
    for name in files(directory):
        pf = selected(directory / name, META)
        for rb in pf.iter_batches(columns=META, batch_size=32768):
            for vals in zip(*(integers(rb, key) for key in META)):
                e, c, k, n, a, b = map(int, vals)
                require(
                    min(e, c, k, a) >= 0 and n > 0 and b - a == n,
                    "Invalid episode length or range",
                )
                require(e not in ids, "Duplicate metadata ID")
                ids[e] = Entry(LAYOUT.format(chunk_index=c, file_index=k)[5:], n, a, b)
    require(
        bool(ids)
        and integer(info.get("total_episodes"))
        and len(ids) == info["total_episodes"],
        "Episode total mismatch",
    )
    expected = defaultdict(int)
    pos = 0
    for idx in range(len(ids)):
        require(idx in ids, "Noncontiguous episode IDs")
        row = ids[idx]
        require(row.start == pos, "Overlapping or gapped global ranges")
        pos = row.stop
        expected[row.file] += row.n
    require(
        integer(info.get("total_frames")) and pos == info["total_frames"],
        "Frame total mismatch",
    )
    data = root / "data"
    effective = files(data)
    require(
        set(expected) <= set(effective),
        "A file referenced by the episode table is missing",
    )
    counts = {}
    for name in effective:
        counts[name] = pq.read_metadata(data / name).num_rows
        if name in expected:
            require(
                counts[name] == expected[name],
                "Frame total mismatch in a referenced file",
            )
    extra = sorted(set(effective) - set(expected))
    return (
        ids,
        counts,
        dict(
            episodes=len(ids),
            frames=pos,
            files=len(counts),
            referenced_files=len(expected),
            indexed_paths=["data/" + path for path in sorted(expected)],
            extra_files=extra,
            extra_rows=sum(counts[k] for k in extra),
        ),
    )


def read_split(value, n):
    require(
        isinstance(value, dict), "Use a JSON object with train and validation arrays"
    )
    labels = [k for k in ("validation", "val", "test") if k in value]
    require(
        len(labels) == 1 and set(value) == {"train", labels[0]},
        "Provide train and one of validation, val, test",
    )

    def take(k):
        x = value[k]
        require(
            isinstance(x, list) and x and all(integer(i) and i < n for i in x),
            "Invalid, empty or out-of-range ID list",
        )
        result = set(x)
        require(len(result) == len(x), "Duplicated ID within split")
        return result

    a, b = take("train"), take(labels[0])
    require(a.isdisjoint(b), "The same ID was requested on both sides")
    return a, b


def vector(rb, name):
    c = rb.column(rb.schema.get_field_index(name))
    require(c.null_count == 0, "Missing vector")
    ty = c.type
    if (
        pa.types.is_list(ty)
        or pa.types.is_fixed_size_list(ty)
        or pa.types.is_large_list(ty)
    ):
        lengths = pc.list_value_length(c).to_numpy()
        require(
            lengths[0] > 0 and np.all(lengths == lengths[0]), "Ragged or empty vector"
        )
        c = pc.list_flatten(c)
    require(
        not c.null_count and pa.types.is_floating(c.type),
        "Expected floating-point vectors",
    )
    arr = c.to_numpy(zero_copy_only=False).reshape(len(rb), -1)
    require(np.isfinite(arr).all(), "Nonfinite input")
    # Extend smaller floats exactly. Never round near matches to float32.
    return np.ascontiguousarray(arr, dtype="<f8")


def episodes(path, columns, batch_size):
    names = SEQ + list(columns)
    pf = selected(path, names)
    current = None
    dims = None
    pos = 0
    hasher = None
    for rb in pf.iter_batches(batch_size=batch_size, columns=names, use_threads=False):
        if not len(rb):
            continue
        ep = integers(rb, SEQ[0])
        frame = integers(rb, SEQ[1])
        require(ep.min() >= 0, "Negative episode ID")
        a, b = (vector(rb, key) for key in columns)
        shape = (a.shape[1], b.shape[1])
        require(dims is None or shape == dims, "Vector dimension changed")
        dims = shape
        joined = np.concatenate((a, b), axis=1).astype("<f8", copy=False)
        # Fast path for row groups spanning many episodes. A reset within
        # the same ID is a second run, including a reset at a batch boundary.
        cuts = np.r_[
            0, 1 + np.flatnonzero((ep[1:] != ep[:-1]) | (frame[1:] == 0)), len(ep)
        ]
        for lo, hi in zip(cuts, cuts[1:]):
            e = int(ep[lo])
            if e != current or frame[lo] == 0:
                if current is not None:
                    yield current, pos, dims, hasher.digest()
                current, pos = e, 0
                hasher = hashlib.sha256(f"{dims[0]}x{dims[1]}:".encode("ascii"))
            k = int(hi - lo)
            require(
                np.array_equal(frame[lo:hi], np.arange(pos, pos + k)),
                "Frames missing, reordered or split across files",
            )
            hasher.update(joined[lo:hi].tobytes())
            pos += k
    if current is not None:
        yield current, pos, dims, hasher.digest()


def check(root, split=None, every=None, columns=DEFAULT, batch_size=32768, examples=3):
    ids, counts, report = inventory(root)
    report.update(version=VERSION, mode="metadata", review=bool(report["extra_files"]))
    if split is None and every is None:
        return report
    require(split is None or every is None, "Specify one split")
    if every is not None:
        require(integer(every) and 2 <= every <= len(ids), "Invalid sampling interval")
        split = {
            "train": [i for i in ids if i % every],
            "validation": list(range(0, len(ids), every)),
        }
    training, valid = read_split(split, len(ids))
    require(
        len(columns) == 2
        and all(
            isinstance(s, str) and s and s.isprintable() and s not in SEQ
            for s in columns
        )
        and len(set(columns)) == 2,
        "Select two different numeric fields",
    )
    require(integer(batch_size) and batch_size and integer(examples), "Invalid size")
    extra = set(report["extra_files"])
    index_train, extra_train, held = {}, {}, {}
    side = defaultdict(list)
    seen = set()
    dims = None
    added_runs = 0
    unrelated = 0
    for file, rows in counts.items():
        count = 0
        for e, n, shape, digest in episodes(root / "data" / file, columns, batch_size):
            require(
                dims is None or dims == shape, "Vector dimension differs across files"
            )
            dims = shape
            count += n
            if file in extra:
                added_runs += 1
                if e in training:
                    extra_train.setdefault(digest, (e, file))
                elif e in valid:
                    side[e].append((digest, file, n))
                else:
                    unrelated += 1
            else:
                require(
                    e in ids
                    and e not in seen
                    and ids[e].file == file
                    and ids[e].n == n,
                    "Referenced file does not match the episode table",
                )
                seen.add(e)
                if e in training:
                    index_train.setdefault(digest, (e, file))
                if e in valid:
                    held[e] = digest
        require(count == rows, "File changed during read")
    require(seen == ids.keys() and held.keys() == valid, "Incomplete episode scan")
    old = []
    new = []
    for e in sorted(held):
        signature = held[e]
        if signature in index_train:
            i, file = index_train[signature]
            dest = old
        elif signature in extra_train:
            i, file = extra_train[signature]
            dest = new
        else:
            continue
        dest.append(
            dict(
                validation_id=e,
                training_id=i,
                training_file=file,
                validation_file=ids[e].file,
                frames=ids[e].n,
            )
        )
    # The main denominator is stable: only indexed validation episodes.
    # A separate count catches copies added by a validation directory scan.
    other = []
    for v in sorted(side):
        for key, name, n in side[v]:
            pair = index_train.get(key) or extra_train.get(key)
            if pair:
                i, file = pair
                other.append(
                    dict(
                        validation_id=v,
                        training_id=i,
                        training_file=file,
                        validation_file=name,
                        frames=n,
                    )
                )
                break
    report.update(
        mode="simulation" if every else "split",
        columns=list(columns),
        dimensions=list(dims),
        train_ids=len(training),
        validation_ids=len(valid),
        every=every,
        extra_runs=added_runs,
        extra_validation_ids=len(side),
        extra_validation_ids_matching_train=len(other),
        validation_ids_matching_either_way=len(
            {r["validation_id"] for r in old + new + other}
        ),
        examples_extra_validation=other[:examples],
        extra_runs_outside_split=unrelated,
        already_in_train=len(old),
        additional_if_globbed=len(new),
        combined=len(old) + len(new),
        examples_indexed=old[:examples],
        examples_additional=new[:examples],
        review=bool(old or extra),
    )
    return report


def demo(root):
    meta = root / "meta/episodes/chunk-000"
    area = root / "data/chunk-000"
    meta.mkdir(parents=True)
    area.mkdir(parents=True)
    info = {
        "total_episodes": 2,
        "total_frames": 5,
        "codebase_version": "v3.0",
        "data_path": LAYOUT,
    }
    (root / "meta/info.json").write_text(json.dumps(info), encoding="utf-8")
    pq.write_table(
        pa.table(dict(zip(META, [[0, 1], [0, 0], [0, 0], [2, 3], [0, 2], [2, 5]]))),
        meta / "file-000.parquet",
    )

    def sample(name, ids, frames, states, kind):
        cols = dict(episode_index=ids, frame_index=frames)
        for k, column in enumerate(DEFAULT):
            cols[column] = pa.array(
                [[s + k, s * 2 - k] for s in states], type=pa.list_(kind)
            )
        pq.write_table(pa.table(cols), area / name, row_group_size=2)

    sample(
        "file-000.parquet",
        [0, 0, 1, 1, 1],
        [0, 1, 0, 1, 2],
        [8, 7, 3, 4, 5],
        pa.float32(),
    )
    sample("file-001.parquet", [0] * 3, [0, 1, 2], [3, 4, 5], pa.float64())
    return {"train": [0], "validation": [1]}


def render(r, zh):
    def t(en, cn):
        return cn if zh else en

    f, g, rn = r["files"], r["referenced_files"], r["extra_rows"]
    result = [
        t(
            f"{g}/{f} files in the episode index. {rn:,} rows outside it.",
            f"索引指向 {f} 份表中的 {g} 份。其余文件共 {rn:,} 行。",
        )
    ]
    for name in r["extra_files"][:3]:
        result.append("  + data/" + name)
    if r["mode"] == "metadata":
        result.append(
            t(
                "Metadata and row totals only. Add --split to compare motion.",
                "这里只查索引和行数。加 --split 可比较动作。",
            )
        )
    else:
        a, b, n = r["already_in_train"], r["additional_if_globbed"], r["validation_ids"]
        if r["mode"] == "simulation":
            result.append(
                t(
                    f"Illustrative split, IDs divisible by {r['every']} held out.",
                    f"示例切分。留出编号能被 {r['every']} 整除的片段。",
                )
            )
        result.append(
            t(
                f"Indexed validation episodes: {n:,}. Exact matches in indexed training files: {a:,}.",
                f"验证侧 {n:,} 段。只读索引列出的文件，其中 {a:,} 段在训练侧有完全相同的向量序列。",
            )
        )
        result.append(
            t(
                f"Additional matches if training reads all files: {b:,}. Total: {a + b:,}.",
                f"读取整个目录会新增 {b:,} 段匹配，合计 {a + b:,} 段。",
            )
        )
        for row in r["examples_additional"] + r["examples_indexed"]:
            i, e, d = row["training_id"], row["validation_id"], row["frames"]
            result.append(
                t(
                    f"  train {i} ({row['training_file']}) = validation {e} ({row['validation_file']}), {d} frames",
                    f"  训练 {i}（{row['training_file']}）和验证 {e}（{row['validation_file']}），共 {d} 帧",
                )
            )
        if r["extra_validation_ids"]:
            hits = r["extra_validation_ids_matching_train"]
            uni = r["validation_ids_matching_either_way"]
            result.append(
                t(
                    f"Also reading extra validation rows matches {hits:,} IDs. Across both tests, {uni:,} distinct validation IDs match.",
                    f"额外文件中属于验证侧的记录另有 {hits:,} 个编号匹配训练侧。两项去重后涉及 {uni:,} 个验证编号。",
                )
            )
            for row in r["examples_extra_validation"]:
                ids = f"{row['training_id']} ({row['training_file']}) = {row['validation_id']} ({row['validation_file']})"
                result.append(
                    t("  train = extra validation   ", "  训练侧与额外验证记录  ") + ids
                )
        result.append(
            t("Compared only ", "逐帧比较的两列为 ") + ", ".join(r["columns"])
        )
    if f != g:
        result.append(
            t(
                "Compare the reader's file list with the episode index before using this split. Keep the original files.",
                "先对照读取器的文件清单和轨迹索引，保留原件。",
            )
        )
    if r.get("already_in_train"):
        result.append(
            t(
                "Review the matching IDs and keep copies on one side of the split.",
                "核对匹配片段的来源，将确认重复的片段划到同一侧。",
            )
        )
    return "\n".join(result)


def main(argv=None):
    p = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    p.add_argument("root", nargs="?", type=Path, help="Local complete v3.0 directory")
    task = p.add_mutually_exclusive_group()
    task.add_argument(
        "--split",
        type=Path,
        help="JSON file with train and validation arrays of episode IDs",
    )
    task.add_argument(
        "--every", type=int, help="Illustration only. Hold out IDs divisible by N"
    )
    task.add_argument(
        "--demo", action="store_true", help="Use an eight-row temporary example"
    )
    fields = p.add_mutually_exclusive_group()
    fields.add_argument("--columns", nargs=2, metavar=("STATE", "ACTION"))
    fields.add_argument(
        "--droid",
        action="store_true",
        help="Compare joint positions and original actions",
    )
    p.add_argument(
        "--examples",
        type=int,
        default=3,
        help="Maximum example IDs per group, 0 to omit",
    )
    p.add_argument("--lang", choices=["zh", "en"], default="en")
    p.add_argument("--json", action="store_true", help="JSON on stdout")
    args = p.parse_args(argv)
    if args.demo:
        if args.root or args.columns or args.droid:
            p.error("Run --demo alone")
    elif not args.root:
        p.error("Provide a dataset root or use --demo")
    if (args.droid or args.columns) and args.every is None and args.split is None:
        p.error("Columns require a split")
    if args.examples < 0:
        p.error("Choose a nonnegative number of examples")
    try:
        if args.demo:
            with TemporaryDirectory() as temp:
                root = Path(temp)
                result = check(root, demo(root), examples=args.examples)
                result["demo"] = True
        else:
            chosen = DROID if args.droid else tuple(args.columns or DEFAULT)
            split = obj(args.split) if args.split else None
            if args.split is not None and split is None:
                raise Invalid("Empty split")
            result = check(args.root, split, args.every, chosen, examples=args.examples)
    except (OSError, ValueError, TypeError, OverflowError, pa.ArrowException) as e:
        # Keep the local path and data values out of shareable diagnostics.
        reason = str(e) if isinstance(e, Invalid) else type(e).__name__
        print(
            ("无法完整核对。 " if args.lang == "zh" else "Incomplete check. ") + reason,
            file=sys.stderr,
        )
        return 2
    print(
        json.dumps(result, indent=2) if args.json else render(result, args.lang == "zh")
    )
    return int(result["review"] and not args.demo)


if __name__ == "__main__":
    sys.exit(main())
