# SPDX-License-Identifier: Apache-2.0
"""Small invented tables to test row identity. Not training data."""

import argparse
from pathlib import Path
import json
import pyarrow as pa
import pyarrow.parquet as pq

SCENARIOS = (
    "swap",
    "clean",
    "part",
    "wrong-order",
    "conflict",
    "repeat",
    "template",
    "absent",
    "bad-part",
    "bad-column",
    "null",
    "extra",
    "negative",
    "other",
    "missing-both",
    "single",
)
COLUMNS = (
    "episode_index",
    "length",
    "dataset_from_index",
    "dataset_to_index",
    "data/chunk_index",
    "data/file_index",
    "meta/episodes/chunk_index",
    "meta/episodes/file_index",
)
OFFSETS = (0, 5, 8, 11, 16)


def generate(root, kind):
    m = root / "meta"
    ix = m / "episodes/chunk-000"
    ix.mkdir(parents=True, exist_ok=False)
    directory = root / "data/chunk-000"
    directory.mkdir(parents=True)
    feature = {
        k: dict(dtype="int64", shape=[1], names=None)
        for k in ("index", "episode_index", "frame_index", "task_index")
    }
    feature["timestamp"] = dict(dtype="float32", shape=[1], names=None)
    feature["action"] = dict(dtype="float32", shape=[2], names=["first", "second"])
    head = dict(
        codebase_version="v3.0",
        fps=10,
        robot_type="example-only",
        total_episodes=4,
        total_frames=16,
        features=feature,
        data_path="custom"
        if kind == "template"
        else "data/chunk-{chunk_index:03d}/file-{file_index:03d}.parquet",
    )
    (m / "info.json").write_text(json.dumps(head, indent=2) + "\n")
    refs = [0, 1, 0, 1] if kind in ("swap", "part") else [0, 0, 1, 1]
    index = [
        dict(
            zip(
                COLUMNS,
                (i, OFFSETS[i + 1] - a, a, OFFSETS[i + 1], 0, refs[i], 0, 0),
                strict=True,
            )
        )
        for i, a in enumerate(OFFSETS[:-1])
    ]
    if kind == "conflict":
        index.append(index[1])
    pq.write_table(pa.Table.from_pylist(index), ix / "file-000.parquet")
    orders = [[0, 1], [2, 3]]
    if kind in ("part", "single"):
        orders = orders[:1]
    if kind == "absent":
        orders[0] = [0]
    if kind == "repeat":
        orders.append([3])
    if kind == "extra":
        orders.append([4])
    windows = []
    for f, order in enumerate(orders):
        p = directory / f"file-{f + (3 if kind == 'missing-both' else 0):03d}.parquet"
        if f == 1 and kind == "bad-part":
            p.write_bytes(b"PAR1" + bytes(100) + b"PAR1")
            continue
        rows = []
        for i in order:
            for j in range(OFFSETS[i + 1] - OFFSETS[i] if i < 4 else 1):
                rows.append(
                    dict(
                        frame_index=j,
                        separator=bytes(((j + k) % 251 for k in range(300))),
                        episode_index=i,
                        action=[float(i), float(j)],
                        index=OFFSETS[i] + j,
                        task_index=0,
                        timestamp=j / 10,
                    )
                )
        if f == 0 and kind == "other":
            rows = rows[:1] + rows[-1:] + rows[1:-1]
        if f == 0 and kind == "wrong-order":
            rows[2]["frame_index"] = 0
        if f == 0 and kind == "null":
            rows[1]["episode_index"] = None
        if f == 0 and kind == "negative":
            rows[1]["index"] = -1
        t = pa.Table.from_pylist(rows)
        if f == 0 and kind == "bad-column":
            t = t.drop(["index"])
        pq.write_table(
            t,
            p,
            compression=("snappy", "zstd", "none")[f % 3],
            row_group_size=3,
            write_statistics=False,
        )
        meta = pq.ParquetFile(p).metadata
        blocked = []
        for g in range(meta.num_row_groups):
            for j in range(meta.num_columns):
                c = meta.row_group(g).column(j)
                if c.path_in_schema not in ("episode_index", "frame_index", "index"):
                    a = (
                        c.dictionary_page_offset
                        if c.has_dictionary_page
                        else c.data_page_offset
                    )
                    blocked.append([a, a + c.total_compressed_size])
        windows.append(blocked)
    return windows


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("new_directory", type=Path)
    parser.add_argument(
        "--exercise",
        action="store_true",
        help="Create just the two files with swapped pointers and their index.",
    )
    args = parser.parse_args()
    root = args.new_directory
    root.mkdir(parents=True, exist_ok=False)
    if args.exercise:
        generate(root, "swap")
    else:
        answer = {k: generate(root / k, k) for k in SCENARIOS}
        (root / "blocked.json").write_text(json.dumps(answer))
