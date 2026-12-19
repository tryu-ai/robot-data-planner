"""Get two numerical projections from a pinned public revision. No images or prompts."""

from pathlib import Path
import argparse
import hashlib
import json
import os
import sys

import httpx
import numpy as np
import pyarrow.compute as pc
import pyarrow.parquet as pq

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "study"))
import read_slices as rs  # noqa: E402

REV = "71da9dcba338f53889907ac5762a2ebc6c2e55ff"
IDENTITY = ["index", "episode_index", "frame_index", "timestamp", "task_index"]
FIELDS = ["observation.state.cartesian", "action.cartesian"]


def fetch(directory):
    if rs.REV != REV:
        raise ValueError("wrong revision")
    os.umask(0o077)
    directory.mkdir(exist_ok=False)
    (directory / "meta/episodes/chunk-000").mkdir(parents=True)
    (directory / "data/chunk-000").mkdir(parents=True)
    receipt = {"revision": REV, "parts": []}
    parts = receipt["parts"]
    with httpx.Client(follow_redirects=True, timeout=55) as c:
        data = rs.get(c, rs.BASE + "meta/info.json")
        receipt["info_sha256"] = hashlib.sha256(data).hexdigest()
        info = json.loads(data)
        assert (
            info["total_episodes"] == 95658
            and info["total_frames"] == 27630375
            and info["fps"] == 15
        )
        keep = {
            k: info[k]
            for k in (
                "total_frames",
                "total_episodes",
                "codebase_version",
                "data_path",
                "total_tasks",
                "fps",
            )
        }
        keep["features"] = {k: info["features"][k] for k in IDENTITY + FIELDS}
        (directory / "meta/info.json").write_text(json.dumps(keep, sort_keys=True))
        for j in range(7):
            name = f"meta/episodes/chunk-000/file-{j:03}.parquet"
            t, log = rs.projected(c, name, rs.MCOLS)
            assert not any(col.null_count for col in t.columns)
            pq.write_table(
                t.replace_schema_metadata(None), directory / name, compression="zstd"
            )
            parts.append(log)
        for j in [47, 86]:
            name = f"data/chunk-000/file-{j:03}.parquet"
            t, log = rs.projected(c, name, IDENTITY)
            parts.append(log)
            for field in FIELDS:
                assert keep["features"][field]["dtype"] == "float32" and keep[
                    "features"
                ][field]["shape"] == [7]
                u, rec = rs.projected(c, name, [field])
                assert rec["physical"] == log["physical"] and len(t) == len(u)
                col = u[field].combine_chunks()
                values = pc.list_flatten(col)
                assert not col.null_count and not values.null_count
                assert (
                    np.all(pc.list_value_length(col).to_numpy() == 7)
                    and np.isfinite(values.to_numpy()).all()
                )
                t = t.append_column(field, u[field])
                parts.append(rec)
            assert not any(col.null_count for col in t.columns)
            pq.write_table(
                t.replace_schema_metadata(None), directory / name, compression="zstd"
            )
            print(f"{j:03}: {len(t):,} rows", flush=True)
        receipt["range_bytes"] = sum(v["bytes"] for v in parts)
        with (directory / "ranges.json").open("x") as f:
            json.dump(receipt, f, indent=2, sort_keys=True)
            f.write("\n")
        print(receipt["range_bytes"], "range bytes plus info.json")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O.")
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument(
        "directory", type=Path, help="new directory, outside any existing dataset"
    )
    fetch(p.parse_args().directory)
