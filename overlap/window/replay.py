"""Check the four examples on reduced numeric tables; add --reader for LeRobot 0.7.1."""

import argparse
import hashlib
import json
import os
import shutil
import tempfile
from importlib.metadata import version
from pathlib import Path

import numpy as np
import pyarrow.parquet as pq

WIDTH = 93
FIELDS = ["observation.state.cartesian", "action.cartesian"]
IDS = [[53067], [53069], [52984], [52978, 52984]]
REV = "71da9dcba338f53889907ac5762a2ebc6c2e55ff"


def digest(x):
    return hashlib.sha256(np.ascontiguousarray(x, dtype="<f4").tobytes()).hexdigest()


def single(x):
    return int(x.reshape(-1)[0].item())


def numeric(tables, spans, ids, extra):
    # The dictionary is built directly from the requested files in physical order.
    lookup = {}
    for file in [47, 86] if extra else [47]:
        t = tables[file]
        u = t.filter(np.isin(t["episode_index"].to_numpy(), ids))
        for row in u.to_pylist():
            row["file"] = file
            lookup[row["index"]] = row
    out = {}
    for key in ids:
        left, right = spans[key]
        for j in range(left, right - WIDTH):
            anchor = lookup[j]
            ep = anchor["episode_index"]
            low, high = spans[ep]
            request = np.arange(j, j + WIDTH)
            actual = np.clip(request, low, high - 1)
            window = [lookup[q] for q in actual]
            y = dict(
                episode=ep,
                frame=anchor["frame_index"],
                task=anchor["task_index"],
                pad=int(np.sum(request != actual)),
            )
            for field in FIELDS:
                y[field] = np.asarray([w[field] for w in window], dtype="<f4")
                assert y[field].shape == (93, 7)
            out[j] = y
    return out


def match(z, y):
    assert z["episode"] == single(y["episode_index"])
    assert z["frame"] == single(y["frame_index"])
    assert z["task"] == single(y["task_index"])
    for k in FIELDS:
        assert int(y[k + "_is_pad"].sum().item()) == z["pad"]
        assert np.array_equal(z[k], y[k].numpy())


def fixture(src, root, extra):
    import pandas as pd

    info = json.loads((src / "meta/info.json").read_bytes())
    assert set(info["features"]) == set(
        FIELDS + ["episode_index", "task_index", "frame_index", "index", "timestamp"]
    )
    info.update(
        robot_type="Franka",
        chunks_size=1000,
        data_files_size_in_mb=100,
        video_files_size_in_mb=500,
        video_path=None,
        splits={"train": "0:95658"},
    )
    shutil.copytree(src / "meta/episodes", root / "meta/episodes")
    (root / "meta/info.json").write_text(json.dumps(info))
    n = info["total_tasks"]
    pd.DataFrame(
        {"task_index": np.arange(n)}, index=[f"T{i}" for i in range(n)]
    ).to_parquet(root / "meta/tasks.parquet")
    (root / "data/chunk-000").mkdir(parents=True)
    for i in [47, 86] if extra else [47]:
        name = f"data/chunk-000/file-{i:03d}.parquet"
        shutil.copyfile(src / name, root / name)


def real(src, ids, extra, expected, reference, spans):
    from lerobot.datasets.lerobot_dataset import LeRobotDataset
    from lerobot.datasets.sampler import EpisodeAwareSampler
    from lerobot.datasets.streaming_dataset import StreamingLeRobotDataset
    from torch.utils.data import DataLoader
    from window_check import inspect_windows
    from dataclasses import asdict

    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        fixture(src, root, extra)
        cfg = dict(
            root=root,
            repo_id="local/numeric",
            token=False,
            episodes=ids,
            delta_timestamps={k: [i / 15 for i in range(WIDTH)] for k in FIELDS},
        )
        ds = LeRobotDataset(**cfg, video_backend="pyav", download_videos=False)
        meta = ds.meta.episodes
        audit = inspect_windows(ds, width=WIDTH)
        sampler = EpisodeAwareSampler(
            meta["dataset_from_index"],
            meta["dataset_to_index"],
            episode_indices_to_use=ds.episodes,
            absolute_to_relative_idx=ds.absolute_to_relative_idx,
            drop_n_first_frames=0,
            drop_n_last_frames=WIDTH,
            shuffle=True,
            seed=1000,
        )
        assert len(sampler) == len(expected)
        seen = set()
        for batch in DataLoader(
            ds, batch_size=8, num_workers=0, sampler=sampler, drop_last=False
        ):
            for i, j in enumerate(batch["index"].reshape(-1).tolist()):
                assert j not in seen
                seen.add(j)
                match(expected[j], {k: v[i] for k, v in batch.items()})
        assert seen == expected.keys()
        for j, z in expected.items():
            match(z, ds[ds.absolute_to_relative_idx[j]])
        result = dict(
            loaded=len(ds), sampler=len(sampler), checked=len(seen), audit=asdict(audit)
        )
        assert audit.possible == len(seen)
        assert audit.review == sum(
            not np.array_equal(expected[j][FIELDS[1]], reference[j][FIELDS[1]])
            for j in seen
        )
        assert audit.after_start_only == (audit.review if len(ids) == 1 else 0)
        assert audit.rows.ok == (not extra)
        if extra:
            reader = StreamingLeRobotDataset(
                **cfg,
                shuffle=False,
                max_num_shards=1,
                prefetch_episodes=1,
                byte_budget_gb=0.5,
                repeat=False,
            )
            first = set()
            streamed = 0
            for y in reader:
                streamed += 1
                key = single(y["episode_index"])
                a, b = spans[key]
                if single(y["frame_index"]) < b - a - WIDTH:
                    j = single(y["index"])
                    assert j not in first
                    match(reference[j], y)
                    first.add(j)
            assert first == reference.keys()
            assert streamed == sum(spans[k][1] - spans[k][0] for k in ids)
            result.update(stream_rows=streamed, stream_matched_after_cut=len(first))
        return result


def compare(src, reader):
    index = pq.read_table(src / "meta/episodes")
    assert len(index) == 95658
    spans = {
        r["episode_index"]: (r["dataset_from_index"], r["dataset_to_index"])
        for r in index.to_pylist()
    }
    tables = {
        k: pq.read_table(src / f"data/chunk-000/file-{k:03}.parquet") for k in [47, 86]
    }
    assert [len(t) for t in tables.values()] == [318288, 183652]
    reports = []
    for ids in IDS:
        a = numeric(tables, spans, ids, False)
        b = numeric(tables, spans, ids, True)
        assert a.keys() == b.keys()
        moved = sum(
            (u["episode"], u["frame"], u["task"])
            != (b[j]["episode"], b[j]["frame"], b[j]["task"])
            for j, u in a.items()
        )
        result = dict(
            ids=ids,
            starts=len(a),
            changed_anchor_labels=moved,
            any_padding=sum(t["pad"] > 0 for t in b.values()),
            full_padding=sum(t["pad"] == WIDTH for t in b.values()),
        )
        for tag, field in zip(["state", "action"], FIELDS, strict=True):
            diffs = []
            for j, v in a.items():
                assert v["pad"] == 0
                different = np.flatnonzero(np.any(v[field] != b[j][field], axis=1))
                if len(different):
                    diffs.append((j, different))
            report = {
                "windows": len(diffs),
                "changed_steps_in_window_order": [len(d) for _, d in diffs],
            }
            if diffs:
                j, steps = diffs[0]
                report["first"] = dict(
                    global_start=j,
                    start_frame=a[j]["frame"],
                    episode=a[j]["episode"],
                    step=int(steps[0] + 1),
                    original_sha256=digest(a[j][field]),
                    loaded_sha256=digest(b[j][field]),
                )
            result[tag] = report
        if len(ids) == 1:
            e = ids[0]
            p = tables[47]
            q = tables[86]
            donor = p.filter(p["episode_index"].to_numpy() == e + 41)
            actual = q.filter(q["episode_index"].to_numpy() == e)
            assert len(donor) == len(actual) > 0
            assert np.array_equal(
                donor["index"].to_numpy(), actual["index"].to_numpy() + 11724
            )
            for k in FIELDS:
                assert np.array_equal(
                    np.asarray(donor[k].to_pylist()), np.asarray(actual[k].to_pylist())
                )
            result["matches_indexed_cartesian_values_of"] = e + 41
        if reader:
            result["indexed"] = real(src, ids, False, a, a, spans)
            result["both"] = real(src, ids, True, b, a, spans)
        reports.append(result)
    assert [v["starts"] for v in reports] == [33, 28, 55, 174]
    assert [v["action"]["windows"] for v in reports] == [33, 17, 0, 55]
    assert [v["state"]["windows"] for v in reports] == [33, 17, 0, 55]
    assert [v["any_padding"] for v in reports] == [0, 0, 0, 55]
    assert [v["changed_anchor_labels"] for v in reports] == [0, 0, 0, 55]
    return reports


def main(args):
    if not __debug__:
        raise SystemExit("Run without -O.")
    packages = ["numpy", "pyarrow"]
    if args.reader:
        for key in (
            "HF_HUB_OFFLINE",
            "HF_DATASETS_OFFLINE",
            "HF_HUB_DISABLE_TELEMETRY",
            "HF_HUB_DISABLE_IMPLICIT_TOKEN",
            "HF_DATASETS_DISABLE_PROGRESS_BARS",
        ):
            os.environ[key] = "1"
        assert version("lerobot") == "0.7.1"
        packages += ["datasets", "torch", "lerobot", "huggingface_hub", "pandas"]
    with tempfile.TemporaryDirectory() as home:
        os.environ["HF_HOME"] = home
        entries = compare(args.source, args.reader)
        print(
            json.dumps(
                dict(
                    revision=REV,
                    window=WIDTH,
                    reader_test=args.reader,
                    versions={k: version(k) for k in packages},
                    cases=entries,
                ),
                indent=2,
                sort_keys=True,
            )
        )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("source", type=Path, help="output directory of fetch_example.py")
    p.add_argument(
        "--reader",
        action="store_true",
        help="also compare real samples and streaming locally",
    )
    main(p.parse_args())
