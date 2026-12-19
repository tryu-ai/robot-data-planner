"""Compare row keys across four snapshots. No comparison of payloads.

Use the numeric projection produced by ../study/project.py. Reads ~230 MB
of byte ranges from a second revision, plus file listings. No saved text.
"""

from pathlib import Path
import sys
import json
from concurrent.futures import ThreadPoolExecutor
import argparse

import httpx
import pyarrow.parquet as pq
import pyarrow as pa
from pack_rows import FLAGS, N, REVISION, digest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "study"))
import read_slices as rs  # noqa: E402

OLD = "0eabc778f959c54b8c5aa3626cc1128d2d2e54d4"
OTHER = "bd92a2c4d6c85f9e16bd7c1f9729f5496d8be672"
SECOND = "106a89799d1a209fc8c4e1e11a84aaf9a230bdee"
KEYS = ["index", "episode_index", "frame_index", "task_index"]


def files(client, rev):
    tree = {}
    for folder, n in [("data/chunk-000", 156), ("meta/episodes/chunk-000", 7)]:
        url = f"https://huggingface.co/api/datasets/{rs.SLUG}/tree/{rev}/{folder}"
        entries = json.loads(rs.get(client, url))
        assert len(entries) == n
        for entry in entries:
            tree[entry["path"]] = (entry["lfs"]["oid"], entry["size"])
    assert len(tree) == 163
    return tree


def compare(source, client):
    record = json.loads((source / "projection.json").read_bytes())
    assert record["revision"] == rs.REV == REVISION
    projections = {p["path"]: p for p in record["parts"]}
    before, after = files(client, OLD), files(client, REVISION)
    assert before == files(client, OTHER)
    assert after == files(client, SECOND)
    assert before.keys() == after.keys() == projections.keys()
    assert all(before[p][0] != after[p][0] for p in before)

    def check(path):
        meta = path.startswith("meta/")
        keys = rs.MCOLS if meta else KEYS
        source_path = source / path
        assert digest(source_path.read_bytes()) == projections[path]["local_sha256"]
        assert projections[path]["physical"] == after[path][1]
        new = pq.read_table(source_path, columns=keys)
        old, rec = rs.projected(client, path, keys + ["tasks"] if meta else keys)
        assert rec["physical"] == before[path][1]
        assert len(new) == len(old)
        for name in keys:
            assert pa.types.is_integer(new[name].type) and not new[name].null_count
            assert new[name].equals(old[name]), (path, name)
        mask = b""
        if meta:
            mask = bytes(
                any(v is not None and str(v).strip() for v in (line or []))
                for line in old["tasks"].to_pylist()
            )
        return len(old), rec["bytes"], mask

    base = rs.BASE
    try:
        rs.BASE = base.replace(REVISION, OLD)
        assert OLD in rs.BASE
        with ThreadPoolExecutor(3) as pool:
            rows = list(pool.map(check, sorted(before)))
    finally:
        rs.BASE = base
    mask = b"".join(row[2] for row in rows)
    assert len(mask) == N and digest(mask) == FLAGS
    total = sum(n for n, _, bits in rows if not bits)
    assert total == 39_995_463
    return dict(
        identical_lfs_pairs=[[OLD, OTHER], [REVISION, SECOND]],
        paths=len(before),
        changed_lfs_between_pairs=len(before),
        frame_keys=KEYS,
        episode_keys=rs.MCOLS,
        physical_frame_rows=total,
        episodes=N,
        nonempty_tasks=sum(mask),
        task_presence_sha256=FLAGS,
        projected_bytes_older=sum(b for _, b, _ in rows),
    )


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O.")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    with httpx.Client(timeout=55, follow_redirects=True) as client:
        print(
            json.dumps(
                compare(parser.parse_args().source, client), indent=2, sort_keys=True
            )
        )
