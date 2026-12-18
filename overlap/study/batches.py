"""Exercise LeRobotDataset and PyTorch DataLoader on a seven-column projection.

Use a fresh local projection created by project.py. Does not ask the Hub for
credentials, videos, task names or any other metadata. Temporary scratch needs
a few GB. Only counts, exact-equality indicators and integer IDs are printed.
"""

# Set the Hub to offline mode before importing the dataset reader.
# ruff: noqa: E402
import argparse
from pathlib import Path
import json
import os
from tempfile import TemporaryDirectory
from importlib.metadata import version
import warnings
import hashlib
import shutil

for key in (
    "HF_HUB_OFFLINE",
    "HF_DATASETS_OFFLINE",
    "HF_HUB_DISABLE_TELEMETRY",
    "HF_HUB_DISABLE_IMPLICIT_TOKEN",
    "HF_DATASETS_DISABLE_PROGRESS_BARS",
):
    os.environ[key] = "1"

import numpy as np
import pyarrow.parquet as pq
import pandas as pd
from torch.utils.data import DataLoader
from lerobot.datasets.lerobot_dataset import LeRobotDataset

TRAIN = [52973, 74294, 95616]
HELD = [i + 41 for i in TRAIN]
A = "observation.state.joint_position"
B = "action.original"
COLUMNS = ("episode_index", "frame_index", A, B, "task_index", "index", "timestamp")


def fixture(source, root, extra):
    small = json.loads((source / "meta/info.json").read_bytes())
    assert small["total_tasks"] == 49630 and small["total_episodes"] == 95658
    assert set(small["features"]) == set(COLUMNS)
    small.update(
        robot_type="Franka",
        chunks_size=1000,
        data_files_size_in_mb=100,
        video_files_size_in_mb=500,
        splits={"train": "0:95658"},
        video_path=None,
    )
    (root / "meta").mkdir(parents=True)
    with (root / "meta/info.json").open("x") as fp:
        json.dump(small, fp)
    # Minimal vocabulary for task_name(). Only the numeric IDs are real.
    n = small["total_tasks"]
    pd.DataFrame(
        {"task_index": np.arange(n)}, index=[f"T{i}" for i in range(n)]
    ).to_parquet(root / "meta/tasks.parquet")
    refs = set()
    for path in sorted((source / "meta/episodes").glob("*/*.parquet")):
        dest = root / path.relative_to(source)
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, dest)
        refs.update(
            pq.read_table(path, columns=["data/file_index"])[
                "data/file_index"
            ].to_pylist()
        )
    assert refs == set(range(86))
    count = 0
    for path in sorted((source / "data").glob("*/*.parquet")):
        if not extra and int(path.stem[5:]) not in refs:
            continue
        dest = root / path.relative_to(source)
        dest.parent.mkdir(parents=True, exist_ok=True)
        # Only linked within temporary read-only inputs. No move or deletion.
        try:
            os.link(path, dest)
        except OSError:
            shutil.copyfile(path, dest)
        count += 1
    assert count == (156 if extra else 86)
    return count


def batches(root, ids, size=64):
    dataset = LeRobotDataset(
        repo_id="local/numeric",
        root=root,
        episodes=ids,
        video_backend="pyav",
        download_videos=False,
        token=False,
    )
    assert dataset.episodes == ids
    loader = DataLoader(
        dataset, batch_size=size, num_workers=0, shuffle=False, drop_last=False
    )
    output = {k: [] for k in COLUMNS}
    parts = 0
    for batch in loader:
        for k in COLUMNS:
            output[k].append(batch[k].detach().cpu().numpy())
        parts += 1
    data = {k: np.concatenate(v) for k, v in output.items()}
    count = len(dataset)
    assert all(len(v) == count for v in data.values())
    assert parts == (count + size - 1) // size
    ep = data["episode_index"].reshape(-1)
    f = data["frame_index"].reshape(-1)
    assert set(ep) == set(ids)
    groups = {i: [] for i in ids}
    cuts = np.r_[np.flatnonzero(f == 0), count]
    assert cuts[0] == 0
    for lo, hi in zip(cuts, cuts[1:]):
        assert np.all(ep[lo:hi] == ep[lo])
        assert np.array_equal(f[lo:hi], np.arange(hi - lo))
        item = {k: v[lo:hi] for k, v in data.items()}
        for k in (A, B):
            assert np.all(np.isfinite(item[k])) and item[k].shape == (hi - lo, 7)
        groups[int(ep[lo])].append(item)
    report = dict(
        rows=count,
        batches=parts,
        ids=ids,
        runs=[[len(s[A]) for s in group] for group in groups.values()],
    )
    return groups, report


def same(a, b, k):
    return (
        a[k].shape == b[k].shape
        and a[k].dtype == b[k].dtype
        and a[k].tobytes() == b[k].tobytes()
    )


def digests(runs):
    return {
        k: hashlib.sha256(b"".join(r[k].tobytes() for r in runs)).digest()
        for k in COLUMNS
    }


def check(source):
    versions = {
        k: version(k)
        for k in ("lerobot", "torch", "datasets", "numpy", "pyarrow", "pandas")
    }
    assert versions["lerobot"] == "0.7.1"
    warnings.filterwarnings(
        "ignore", message="Cannot enable progress bars: environment variable.*"
    )
    arms = []
    previous = {}
    for extra in (False, True):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            n = fixture(source, root, extra)
            train, first = batches(root, TRAIN)
            valid, second = batches(root, HELD)
            known = {**train, **valid}
            if not extra:
                assert all(len(g) == 1 for g in known.values())
                previous = {i: digests(g) for i, g in known.items()}
            else:
                assert all(digests(g[:1]) == previous[i] for i, g in known.items())
            matches = []
            for i, items in train.items():
                for k, item in enumerate(items):
                    for j, g in valid.items():
                        ref = g[0]
                        if same(item, ref, A) and same(item, ref, B):
                            matches.append(
                                dict(
                                    training_id=i,
                                    run=k,
                                    validation_id=j,
                                    frames=len(item[A]),
                                    equal_task_indices=same(item, ref, "task_index"),
                                    equal_timestamps=same(item, ref, "timestamp"),
                                    equal_absolute_indices=same(item, ref, "index"),
                                )
                            )
            arms.append(
                dict(
                    files=n,
                    training=first,
                    validation=second,
                    matching_indexed_validation=matches,
                )
            )
    return dict(
        versions=versions,
        camera=False,
        task_names="placeholders",
        batch_size=64,
        arms=arms,
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("source", type=Path)
    p.add_argument("--save", type=Path)
    a = p.parse_args()
    r = check(a.source.resolve())
    print(json.dumps(r, indent=2))
    if a.save:
        with a.save.open("x") as fp:
            json.dump(r, fp, indent=2)
