# SPDX-License-Identifier: Apache-2.0
"""Invented local cases. No user or public inputs."""

import copy
import json
from pathlib import Path
import sys

import pyarrow as pa
import pyarrow.parquet as pq

SRC = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SRC))
import check  # noqa: E402


def base():
    vector = {
        "dtype": "float32",
        "names": ["example-axis-a", "example-axis-b"],
        "shape": [2],
    }
    f = {"action": copy.deepcopy(vector), "observation.state": copy.deepcopy(vector)}
    for name in (*check.ID, "timestamp", "task_index"):
        f[name] = {
            "dtype": "float32" if name == "timestamp" else "int64",
            "shape": [1],
            "names": None,
        }
    return dict(
        features=f,
        robot_type="demo",
        codebase_version="v3.0",
        fps=3,
        total_episodes=3,
        total_frames=15,
    )


def dataset(path, kind="ok"):
    path.mkdir(parents=True, exist_ok=False)
    head = base()
    field = head["features"]["action"]
    if kind == "repeat":
        field["names"] = ["demo", "demo"]
    if kind == "swap":
        field["names"].reverse()
    if kind == "images":
        head["features"]["image"] = {"shape": [2, 2, 3], "dtype": "image"}
    if kind == "short":
        head["total_frames"] += 1
    if kind == "excess":
        head["total_frames"] -= 1
    if kind == "backend":
        head["storage_format"] = "other"
    (path / "meta").mkdir()
    raw = json.dumps(head)
    if kind == "dupe":
        raw = '{"fps":1000,' + raw[1:]
    (path / "meta/info.json").write_text(raw, encoding="utf-8")
    episodes = [[1, 0, 0, 0, 0, 1, 0], [0, 0, 1, 0, 0], [0, 0, 0]]
    rows = []
    for e, states in enumerate(episodes):
        for i, s in enumerate(states):
            row = dict(
                index=len(rows), frame_index=i, episode_index=e, action=[i + 1, 2]
            )
            row["observation.state"] = [s, 1 if i % 2 == 0 else -1]
            rows.append(row)
    if kind == "gap":
        rows[7]["frame_index"] += 1
    if kind == "rewind":
        rows[8]["index"] = 0
    if kind == "nan":
        rows[6]["action"][0] = float("nan")
    if kind == "missing":
        rows[2]["observation.state"][0] = None
    if kind == "narrow":
        rows[10]["observation.state"] = [2]
    if kind == "clean":
        for r in rows:
            r["observation.state"] = [1, -1]
    for k, (a, b) in enumerate([(0, 3), (3, 10), (10, len(rows))]):
        f = path / "data" / "chunk-000" / f"file-{k:03d}.parquet"
        f.parent.mkdir(parents=True, exist_ok=True)
        key = pa.list_(pa.float32(), 2 if k != 2 and kind != "missing" else -1)
        columns = {
            name: pa.array(
                [r[name] for r in rows[a:b]],
                type=pa.int64() if name in check.ID else key,
            )
            for name in rows[0]
        }
        pq.write_table(
            pa.table(columns),
            f,
            compression=["snappy", "zstd", "none"][k],
            row_group_size=2,
        )
    if kind == "corrupt":
        f.write_bytes(b"PAR1" + bytes(13) + b"PAR1")
    return path


def examples(destination):
    answers = {}
    for key in [
        "ok",
        "clean",
        "excess",
        "short",
        "gap",
        "rewind",
        "swap",
        "repeat",
        "nan",
        "missing",
        "dupe",
        "corrupt",
        "images",
        "backend",
        "narrow",
    ]:
        path = dataset(destination / key, key)
        if key not in ("ok", "clean"):
            try:
                check.scan(*check.inputs(path))
            except (check.Stop, pa.ArrowInvalid, OSError):
                continue
            raise AssertionError(key)
        got = check.scan(*check.inputs(path))
        counts = check.summary(got)
        answers[key] = counts
        if key == "ok":
            assert [v["matches"] for v in counts["levels"].values()] == [3, 2, 0, 1]
            assert got["rows"][0] == [0, 0, 7, 5, 4, 1, 1, 1, 1, 1]
            assert got["rows"][1] == [1, 0, 5, 4, 2, 0, 1, 1, 1, 1]
            report = destination / "report.html"
            check.save_html(report, False, got)
            assert "example-axis-a" not in report.read_text(encoding="utf-8")
            try:
                check.save_html(report, False, got)
            except FileExistsError:
                pass
            else:
                raise AssertionError("Report overwritten")
        else:
            assert got["rows"] == []
    (destination / "expected.json").write_text(json.dumps(answers))


if __name__ == "__main__":
    examples(Path(sys.argv[1]))
