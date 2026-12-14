# SPDX-License-Identifier: Apache-2.0
"""Create invented metadata for testing the reader. No video or data files."""

from pathlib import Path
import json
import argparse

import pyarrow as pa
import pyarrow.parquet as pq

COLUMNS = [
    "episode_index",
    "length",
    "dataset_from_index",
    "dataset_to_index",
    "data/chunk_index",
    "data/file_index",
    "meta/episodes/chunk_index",
    "meta/episodes/file_index",
]


def header():
    return dict(
        codebase_version="v3.0",
        total_episodes=4,
        total_frames=400,
        fps=30,
        robot_type="private-lab-fixture",
        features={
            "action": dict(
                dtype="float32", shape=[2], names=["toy_axis", "toy_second"]
            ),
            **{
                key: dict(dtype="int64", shape=[1], names=None)
                for key in [
                    "index",
                    "episode_index",
                    "frame_index",
                    "timestamp",
                    "task_index",
                ]
            },
        },
    )


def matrix(kind):
    a = [[j, 100, j * 100, (j + 1) * 100, 0, 0, 0, 0] for j in range(4)]
    b = [[2, 110, 80, 190, 0, 1, 0, 1], [3, 120, 190, 310, 0, 1, 0, 1]]
    if kind == "mixed" or kind == "brokenlast":
        return [a, b]
    if kind == "pages":
        return [[[i, 2, 2 * i, 2 * i + 2, 0, 0, 0, 0] for i in range(33)]]
    if kind == "long":
        return [[[0, 10**12, 0, 10**12, 0, 0, 0, 0]]]
    if kind == "many":
        return [[[i, 2, i * 4, i * 4 + 2, 0, 0, 0, 0] for i in range(150)]]
    if kind == "balanced":
        a[2][2:4] = [170, 270]
    if kind == "pointer":
        a[-1][-1] = 2
    if kind == "span":
        a[1][1] = 92
    if kind == "alias":
        a[1][0] = 0
    if kind == "empty":
        a[1][1] = 0
    if kind == "invalid":
        a[0][0] = None
    return [a]


def create(base, kind="mixed", codec="snappy"):
    target = base / "meta"
    folder = target / "episodes/chunk-000"
    folder.mkdir(parents=True, exist_ok=False)
    info = header()
    if kind == "pages":
        info.update(total_frames=66, total_episodes=33)
    if kind == "long":
        info.update(total_frames=10**12, total_episodes=1)
    if kind == "many":
        info.update(total_frames=600, total_episodes=150)
    if kind == "version":
        info["codebase_version"] = "v2.1"
    (target / "info.json").write_text(json.dumps(info), encoding="utf-8")
    # These unrelated files should never be parsed by the audit.
    (target / "tasks.parquet").write_bytes(b"unrelated-fixture-data")
    (target / "stats.json").write_bytes(b"unrelated-fixture-data")
    for i, values in enumerate(matrix(kind)):
        dest = folder / f"file-{i:03d}.parquet"
        columns = {
            name: pa.array(t, type=pa.int64())
            for name, t in zip(COLUMNS, zip(*values, strict=True), strict=True)
        }
        columns["unused"] = [["private-column"]] * len(values)
        if kind == "incomplete":
            del columns["length"]
        if kind == "floating":
            columns["length"] = pa.array([100.0] * len(values))
        if kind == "noself":
            for key in COLUMNS[-2:]:
                del columns[key]
        if kind == "broken" or (kind == "brokenlast" and i == 1):
            dest.write_bytes(b"bad-data" * 32)
            continue
        pq.write_table(pa.table(columns), dest, compression=codec, row_group_size=2)
    return target


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path)
    p.add_argument("--clean", action="store_true")
    p.add_argument("--suite", action="store_true")
    args = p.parse_args()
    if args.suite:
        for name in [
            "clean",
            "pointer",
            "span",
            "mixed",
            "noself",
            "alias",
            "empty",
            "version",
            "incomplete",
            "floating",
            "invalid",
            "broken",
            "brokenlast",
            "pages",
            "long",
            "many",
            "balanced",
        ]:
            create(args.directory / name, name)
        for codec in ["zstd", "none", "gzip"]:
            create(args.directory / codec, "mixed", codec)
        return
    print(
        "Created invented input at",
        create(args.directory, "clean" if args.clean else "mixed"),
    )


if __name__ == "__main__":
    main()
