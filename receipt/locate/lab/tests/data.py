# SPDX-License-Identifier: Apache-2.0
"""Cross-check both exercises with PyArrow, Episode Finder and independent facts."""

import csv
from hashlib import sha256
import importlib.util
from io import BytesIO, StringIO
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import pyarrow.parquet as pq

HERE = Path(__file__).resolve().parents[1]


def source(path):
    spec = importlib.util.spec_from_file_location("part", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


build = source(HERE / "build.py")
generator = source(HERE.parent / "tests/fixtures.py")


def cli(*args):
    stdout = subprocess.check_output(
        ["node", str(HERE.parent / "find.cjs"), *args], text=True
    )
    return list(csv.DictReader(StringIO(stdout)))


def check():
    build.check_source()
    files = build.inputs()
    bundle = build.as_zip(files)
    with ZipFile(BytesIO(bundle)) as archive:
        assert archive.testzip() is None
        assert len(archive.infolist()) == len(files) == 10
        for path, value in files.items():
            assert archive.read(path) == value
    assert (
        sum(
            files["A/" + p] != files["B/" + p]
            for p in build.DATA | {"meta/info.json", build.MANIFEST}
        )
        == 1
    )
    with TemporaryDirectory() as d:
        root = Path(d)
        for name, kind, want in [("A", "swap", [1, 2]), ("B", "clean", [])]:
            fixture = root / name
            generator.generate(fixture, kind)
            for f in fixture.rglob("*"):
                if f.is_file():
                    assert f.read_bytes() == files[f.relative_to(root).as_posix()], (
                        "Use PyArrow 26.0.1 to rebuild fixtures."
                    )
            ix = pq.read_table(fixture / build.MANIFEST).to_pylist()
            assert [r["episode_index"] for r in ix] == list(range(4))
            assert [r["length"] for r in ix] == [5, 3, 3, 5]
            for i, rows in enumerate([[0] * 5 + [1] * 3, [2] * 3 + [3] * 5]):
                data = pq.read_table(
                    fixture / f"data/chunk-000/file-{i:03}.parquet"
                ).to_pylist()
                assert [r["episode_index"] for r in data] == rows
                assert [r["index"] for r in data] == list(range(i * 8, i * 8 + 8))
                assert [r["frame_index"] for r in data] == [
                    j - rows.index(k) for j, k in enumerate(rows)
                ]
                assert sum(r["length"] for r in ix if r["data/file_index"] == i) == len(
                    rows
                )
                assert (
                    sorted(r["episode_index"] for r in ix if r["data/file_index"] == i)
                    == ([[0, 2], [1, 3]] if name == "A" else [[0, 1], [2, 3]])[i]
                )
            checked = cli(str(fixture), "--csv")
            assert (
                len(checked) == 4
                and [
                    int(r["episode_index"])
                    for r in checked
                    if r["status"] == "different"
                ]
                == want
            )
            assert [(int(r["row_start"]), int(r["row_stop"])) for r in checked] == [
                (0, 5),
                (5, 8),
                (0, 3),
                (3, 8),
            ]
        for arg, listed in [("--example", 37), ("--before", 37), ("--after", 211)]:
            rows = cli(arg, "807")
            assert len(rows) == 1
            r = rows[0]
            assert r["listed_file"].endswith(f"file-{listed:03}.parquet")
            assert r["observed_file"].endswith("file-211.parquet")
            assert (
                r["row_start"],
                r["row_stop"],
                r["first_index"],
                r["consecutive"],
            ) == ("626", "769", "153511", "1")
    print(
        "Two eight-row pairs, three revisions and ZIP contents verified.",
        sha256(bundle).hexdigest(),
    )


if __name__ == "__main__":
    check()
