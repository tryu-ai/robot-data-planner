"""Rebuild the small offline row map for the pinned LeRobot DROID conversion.

Pass the output of ../study/project.py as SOURCE. Use --fetch-presence to read
the task column of seven episode files, keeping only a yes/no flag per episode.
No camera access. Writes a new result file. Do not run with assertions disabled.
"""

import argparse
import base64
from hashlib import sha256
import json
from pathlib import Path
import sys

import numpy as np
import pyarrow.parquet as pq

REVISION = "71da9dcba338f53889907ac5762a2ebc6c2e55ff"
FLAGS = "fcc6210a2f4bb0d93bacce58e21192218f3d713cc3277aec60d04a738df4a3d5"
N = 95_658
ROWS = 27_630_375
# File 086 begins at the same index as a row in 047. Its new episode 52973
# has the frame numbering of the indexed episode 53014.
EXTRA_FIRST = 52973
EPISODE_SHIFT = 41
ROW_SHIFT = 11724


def digest(blob):
    return sha256(blob).hexdigest()


def presence(p, paths, meta):
    if p is not None:
        raw = p.read_bytes()
    else:
        import httpx

        sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "study"))
        import read_slices as remote

        assert remote.REV == REVISION
        flags = []
        with httpx.Client(follow_redirects=True, timeout=50) as c:
            for path in paths:
                t, _ = remote.projected(c, path, ["episode_index", "tasks"])
                flags.extend(
                    any(v is not None and str(v).strip() for v in (group or []))
                    for group in t["tasks"].to_pylist()
                )
                stop = len(flags)
                assert np.array_equal(
                    t["episode_index"].to_numpy(),
                    meta["episode_index"].to_numpy()[stop - len(t) : stop],
                )
        raw = bytes(flags)
    if digest(raw) != FLAGS or len(raw) != N:
        raise ValueError("unexpected presence flags")
    return np.frombuffer(raw, dtype="u1")


def make(source, mask):
    manifest = json.loads((source / "projection.json").read_bytes())
    if manifest["revision"] != REVISION:
        raise ValueError("wrong revision")
    entries = {f["path"]: f for f in manifest["parts"]}
    meta_paths = sorted(s for s in entries if s.startswith("meta/episodes/"))
    data_paths = sorted(s for s in entries if s.startswith("data/"))
    assert len(meta_paths) == 7 and len(data_paths) == 156
    for k in meta_paths + data_paths:
        assert digest((source / k).read_bytes()) == entries[k]["local_sha256"]
    m = pq.read_table([source / k for k in meta_paths])
    assert not any(col.null_count for col in m.columns)
    assert np.array_equal(m["episode_index"].to_numpy(), np.arange(N))
    assert np.all(m["data/chunk_index"].to_numpy() == 0)
    sizes = m["length"].to_numpy()
    assert min(sizes) > 0 and max(sizes) < 32768
    ends = sizes.cumsum()
    starts = ends - sizes
    assert ends[-1] == ROWS
    assert np.array_equal(m["dataset_from_index"].to_numpy(), starts)
    assert np.array_equal(m["dataset_to_index"].to_numpy(), ends)
    files = m["data/file_index"].to_numpy()
    flags = presence(mask, meta_paths, m)
    keep = (flags == 1) & (sizes >= 102)
    assert int(keep.sum()) == 71506
    first = EXTRA_FIRST + EPISODE_SHIFT
    lo = starts[first] - ROW_SHIFT
    assert lo == 15253563
    cursor = 0
    counts = []
    projection = sha256()
    for i, k in enumerate(data_paths):
        assert k == f"data/chunk-000/file-{i:03d}.parquet"
        t = pq.read_table(source / k, columns=["index", "episode_index", "frame_index"])
        assert not any(col.null_count for col in t.columns)
        if i == 86:
            assert cursor == ROWS
            cursor = int(lo)
        index = t["index"].to_numpy()
        assert np.array_equal(index, np.arange(cursor, cursor + len(t)))
        shift = i >= 86
        lookup = index + (ROW_SHIFT if shift else 0)
        donor = ends.searchsorted(lookup, side="right")
        actual = t["episode_index"].to_numpy()
        frame = t["frame_index"].to_numpy()
        assert np.array_equal(actual, donor - (EPISODE_SHIFT if shift else 0))
        assert np.array_equal(frame, lookup - starts[donor])
        if not shift:
            assert (files[donor] == i).all()
        assert frame[0] == 0 and frame[-1] == sizes[donor[-1]] - 1
        projection.update(
            np.column_stack([index, actual, frame]).astype("<i4").tobytes()
        )
        cursor += len(t)
        counts.append(len(t))
    assert cursor == ROWS - ROW_SHIFT
    # Low 15 bits are length; bit 15 selects the documented preset.
    data = (sizes.astype("<u2") | (keep.astype("<u2") << 15)).astype("<u2").tobytes()
    return dict(
        revision=REVISION,
        episodes=N,
        extra_first=EXTRA_FIRST,
        episode_shift=EPISODE_SHIFT,
        row_shift=ROW_SHIFT,
        indexed_files=86,
        rows_per_file=counts,
        order_sha256=projection.hexdigest(),
        packed_sha256=digest(data),
        packed=base64.b64encode(data).decode("ascii"),
    )


def main():
    if not __debug__:
        raise SystemExit("Run without -O.")
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("source", type=Path)
    p.add_argument("output", type=Path)
    g = p.add_mutually_exclusive_group(required=True)
    g.add_argument("--fetch-presence", action="store_true")
    g.add_argument("--presence", type=Path)
    a = p.parse_args()
    doc = make(a.source, a.presence)
    with a.output.open("x", encoding="ascii") as f:
        f.write(json.dumps(doc, sort_keys=True, separators=(",", ":")) + "\n")
    print(doc["order_sha256"], doc["packed_sha256"])


if __name__ == "__main__":
    main()
