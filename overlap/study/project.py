"""Optional validation pass for the CLI. Download seven numeric columns, six
metadata fields and a reduced schema to a NEW scratch directory. No media.
"""

import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import re
import httpx
import pyarrow.parquet as pq
from read_slices import MCOLS, BASE, REV, SLUG, get, projected, dump
from confirm import COLS

NUMERIC = COLS + ["index", "task_index", "timestamp"]


def save(client, dest, file):
    meta = file.startswith("meta/")
    keys = MCOLS if meta else NUMERIC
    table, desc = projected(client, file, keys)
    if set(table.column_names) != set(keys) or any(table[k].null_count for k in keys):
        raise ValueError("Incomplete numeric projection")
    out = dest / file
    out.parent.mkdir(exist_ok=True, parents=True)
    # Drop any schema metadata that describes unused fields.
    with out.open("xb") as f:
        pq.write_table(
            table.replace_schema_metadata(None),
            f,
            compression="zstd",
            row_group_size=65536,
        )
    return {**desc, "local_sha256": hashlib.sha256(out.read_bytes()).hexdigest()}


def fetch(dest, pilot):
    with httpx.Client(timeout=55, follow_redirects=True) as client:
        js = json.loads(
            get(
                client,
                "https://huggingface.co/api/datasets/" + SLUG + "/revision/" + REV,
            )
        )
        if js.get("sha") != REV:
            raise RuntimeError("Unexpected revision")
        files = sorted(
            r["rfilename"]
            for r in js["siblings"]
            if re.fullmatch(
                r"(?:data|meta/episodes)/chunk-000/file-[0-9]{3}\.parquet",
                r["rfilename"],
            )
        )
        if Counter(f.split("/")[0] for f in files) != {"data": 156, "meta": 7}:
            raise ValueError("Unexpected shard list")
        info = json.loads(get(client, BASE + "meta/info.json"))
        if info["total_frames"] != 27630375 or info["total_episodes"] != 95658:
            raise ValueError("Unexpected counts")
        (dest / "meta").mkdir()
        small = {
            k: info[k]
            for k in [
                "total_frames",
                "total_episodes",
                "codebase_version",
                "data_path",
                "total_tasks",
                "fps",
            ]
        }
        small["features"] = {k: info["features"][k] for k in NUMERIC}
        dump(dest / "meta/info.json", small)
        if pilot:
            files = [files[i] for i in (47, 86, 155, 156)]
        rows = []
        with ThreadPoolExecutor(3) as pool:
            for n, r in enumerate(pool.map(lambda f: save(client, dest, f), files), 1):
                if n % 10 == 0:
                    print(n, flush=True)
                rows.append(r)
        print(len(rows), sum(r["bytes"] for r in rows), "bytes")
        dump(dest / "projection.json", dict(revision=REV, parts=rows))


if __name__ == "__main__":
    os.umask(0o077)
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("dest", type=Path)
    p.add_argument("--pilot", action="store_true")
    a = p.parse_args()
    a.dest.mkdir(exist_ok=False)
    fetch(a.dest, a.pilot)
