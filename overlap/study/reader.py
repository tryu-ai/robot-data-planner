"""Test two numeric DROID episodes in a reduced fixture with LeRobot 0.7.1."""

import argparse
import os
from pathlib import Path
from types import SimpleNamespace
import tempfile
from importlib.metadata import version
import json
import hashlib
import warnings
import shutil


def run(data):
    for k in (
        "HF_HUB_OFFLINE",
        "HF_DATASETS_OFFLINE",
        "HF_HUB_DISABLE_TELEMETRY",
        "HF_HUB_DISABLE_IMPLICIT_TOKEN",
        "HF_DATASETS_DISABLE_PROGRESS_BARS",
    ):
        os.environ[k] = "1"
    import numpy as np
    import pyarrow.compute as pc
    from lerobot.datasets.dataset_reader import DatasetReader
    from lerobot.datasets.io_utils import load_nested_dataset

    versions = {
        k: version(k) for k in ("lerobot", "torch", "datasets", "pyarrow", "numpy")
    }
    if versions["lerobot"] != "0.7.1":
        raise RuntimeError("This replication pins LeRobot 0.7.1")
    warnings.filterwarnings(
        "ignore", message="Cannot enable progress bars: environment variable.*"
    )
    train, test = 52973, 53014
    ab = ["observation.state.joint_position", "action.original"]
    feat = {
        k: dict(dtype="int64", shape=(1,), names=None)
        for k in ["episode_index", "frame_index", "index"]
    }
    feat.update({k: dict(dtype="float32", shape=(7,), names=None) for k in ab})
    meta = SimpleNamespace(
        features=feat, total_episodes=95658, total_frames=887, depth_keys=[]
    )

    def fetch(root, e):
        selected = [e]
        r = DatasetReader(
            meta=meta,
            root=root,
            episodes=selected,
            tolerance_s=1e-4,
            video_backend="pyav",
            delta_timestamps=None,
            image_transforms=None,
        )
        ds = r.load_and_activate()
        direct = load_nested_dataset(root / "data", episodes=selected)
        ix = ds.data.column("index").to_numpy()
        if not np.array_equal(ix, direct.data.column("index").to_numpy()):
            raise ValueError("path mismatch")
        assert len(r) == len(ds) == len(direct) == len(ix)
        eps = ds.data.column("episode_index").to_numpy()
        assert np.all(eps == e)
        frames = ds.data.column("frame_index").to_numpy()
        vectors = [
            pc.list_flatten(ds.data.column(key).combine_chunks())
            .to_numpy()
            .reshape(-1, 7)
            for key in ab
        ]
        edges = list(np.flatnonzero(frames == 0)) + [len(frames)]
        assert edges[0] == 0
        items = []
        for a, b in zip(edges, edges[1:]):
            assert np.array_equal(frames[a:b], np.arange(b - a))
            items.append(
                {
                    "length": int(b - a),
                    "digests": [
                        hashlib.sha256(
                            x[a:b].astype("<f4", copy=False).tobytes()
                        ).hexdigest()
                        for x in vectors
                    ],
                }
            )
        return dict(id=e, rows=len(ix), runs=items)

    out = {
        "versions": versions,
        "source": "two noncontiguous IDs, five numeric columns, reduced metadata adapter, local files",
        "arms": [],
    }
    with tempfile.TemporaryDirectory() as d:
        for n, shards in enumerate([[47], [47, 86]]):
            root = Path(d) / str(n)
            (root / "data/chunk-000").mkdir(parents=True, exist_ok=False)
            for k in shards:
                name = "data/chunk-000/file-%03d.parquet" % k
                shutil.copyfile(data / name, root / name)
            a, b = (fetch(root, e) for e in (train, test))
            out["arms"].append(
                dict(
                    files=shards,
                    train=a,
                    validation=b,
                    overlap=any(row in a["runs"] for row in b["runs"]),
                )
            )
        assert [s["overlap"] for s in out["arms"]] == [False, True]
        assert [s["train"]["rows"] for s in out["arms"]] == [255, 887]
        assert [s["validation"]["rows"] for s in out["arms"]] == [632, 632]
    return out


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("data", type=Path)
    p.add_argument("--save", type=Path)
    args = p.parse_args()
    out = run(args.data.resolve())
    if args.save:
        with args.save.open("x") as f:
            json.dump(out, f, indent=2)
    print(out["versions"])
    for row in out["arms"]:
        print(
            row["files"],
            row["train"]["rows"],
            row["validation"]["rows"],
            row["overlap"],
        )
